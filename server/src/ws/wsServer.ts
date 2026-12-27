import type http from 'node:http';
import type { IncomingMessage } from 'node:http';
import { URL } from 'node:url';
import mongoose from 'mongoose';
import { WebSocket, WebSocketServer } from 'ws';
import { Ball, type BallDTO, type IBall, toBallDTO } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { logger } from '../utils/logger.js';

export interface BallBroadcastPayload {
  type: 'ball';
  seq: number;
  replay: boolean;
  matchId: string;
  matchSlug: string;
  delivery: BallDTO;
  match?: Record<string, unknown>;
}

export type CommentaryEventPayload = {
  type: 'commentary';
  matchId: string;
  matchSlug: string;
  seq: number;
  text: string;
  source: 'groq' | 'gemini' | 'template';
};

export type ServerWsEvent =
  | BallBroadcastPayload
  | CommentaryEventPayload
  | { type: 'innings_summary'; matchId: string; matchSlug: string; innings: 1 | 2; highlights: string[]; source: 'groq' | 'fallback' }
  | { type: 'chat'; matchId: string; matchSlug: string; message: Record<string, unknown> }
  | { type: 'chat_deleted'; matchId: string; matchSlug: string; messageId: string }
  | { type: 'prediction_settled'; matchId: string; matchSlug: string; innings: number; over: number; actualRuns: number; actualBucket: string; settledCount: number }
  | { type: 'presence'; matchId: string; matchSlug: string; count: number }
  | { type: 'match_reset'; matchId: string; matchSlug: string; demoCycle: number; match: Record<string, unknown> };

const WS_REPLAY_BATCH_SIZE = 250;
const WS_MAX_LIVE_BUFFER = 1000;
const WS_BACKPRESSURE_HIGH_WATER = 1_048_576;

type ReplayBatchHook = (info: {
  matchSlug: string;
  batchIndex: number;
  batchSize: number;
  lastSeqInBatch: number;
}) => void | Promise<void>;

let replayBatchHookForTests: ReplayBatchHook | null = null;

export function setReplayBatchHookForTests(hook: ReplayBatchHook | null): void {
  replayBatchHookForTests = hook;
}

interface ClientState {
  socket: WebSocket;
  matchId: string;
  matchSlug: string;
  isAlive: boolean;
  replaying: boolean;
  highestSeqSent: number;
  liveBuffer: BallBroadcastPayload[];
  liveBufferOverflowed: boolean;
  commentaryBuffer: CommentaryEventPayload[];
}

interface MatchRoom {
  matchId: string;
  matchSlug: string;
  clients: Set<ClientState>;
}

const rooms = new Map<string, MatchRoom>();
let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getOrCreateRoom(matchId: string, matchSlug: string): MatchRoom {
  let room = rooms.get(matchId);
  if (!room) {
    room = { matchId, matchSlug, clients: new Set() };
    rooms.set(matchId, room);
  }
  return room;
}

function broadcastPresence(room: MatchRoom): void {
  const count = room.clients.size;
  const msg = {
    type: 'presence',
    matchId: room.matchId,
    matchSlug: room.matchSlug,
    count,
  };
  for (const client of room.clients) {
    safeSend(client.socket, msg);
  }
}

export function broadcastBall(
  matchId: string,
  matchSlug: string,
  delivery: BallDTO,
  matchSnapshot?: Record<string, unknown>,
): void {
  const room = rooms.get(matchId);
  if (!room || room.clients.size === 0) return;

  const event: BallBroadcastPayload = {
    type: 'ball',
    seq: delivery.seq,
    replay: false,
    matchId,
    matchSlug,
    delivery,
    ...(matchSnapshot ? { match: matchSnapshot } : {}),
  };

  for (const client of room.clients) {
    if (client.replaying) {
      // Hold live events until full paginated MongoDB replay completes to preserve strict seq order.
      if (client.liveBuffer.length >= WS_MAX_LIVE_BUFFER) {
        client.liveBufferOverflowed = true;
        logger.warn('WebSocket liveBuffer cap reached during replay; catch-up DB pass scheduled', {
          matchId,
          matchSlug,
          bufferedSeq: event.seq,
        });
        continue;
      }
      client.liveBuffer.push(event);
      continue;
    }
    if (event.seq <= client.highestSeqSent) {
      continue;
    }
    client.highestSeqSent = event.seq;
    safeSend(client.socket, event);
  }
}

export function broadcastRoomEvent(matchId: string, event: ServerWsEvent): void {
  const room = rooms.get(matchId);
  if (!room || room.clients.size === 0) return;
  for (const client of room.clients) {
    if (client.replaying && event.type === 'commentary') {
      // Buffer live commentary updates until replay finishes so commentary never precedes its ball frame.
      if (client.commentaryBuffer.length < WS_MAX_LIVE_BUFFER) {
        client.commentaryBuffer.push(event);
      }
      continue;
    }
    safeSend(client.socket, event);
  }
}

export function getRoomClientCount(matchId: string): number {
  return rooms.get(matchId)?.clients.size ?? 0;
}

async function resolveMatchForWs(idOrSlug: string) {
  const trimmed = idOrSlug.trim();
  if (!trimmed) return null;
  if (mongoose.isValidObjectId(trimmed)) {
    const byId = await Match.findById(trimmed).select('_id slug lastSeq').lean();
    if (byId) return byId;
  }
  return Match.findOne({ slug: trimmed }).select('_id slug lastSeq').lean();
}

async function handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  const baseUrl = `http://${req.headers.host || 'localhost'}`;
  const url = new URL(req.url || '/ws', baseUrl);
  const rawMatchId = url.searchParams.get('matchId') || '';
  const rawSince = url.searchParams.get('since') ?? '0';

  if (!rawMatchId.trim()) {
    safeSend(ws, { type: 'error', code: 'INVALID_MATCH_ID', message: 'Query parameter matchId is required' });
    ws.close(4400, 'matchId required');
    return;
  }

  const since = Number(rawSince);
  if (!Number.isInteger(since) || since < 0) {
    safeSend(ws, { type: 'error', code: 'INVALID_SINCE', message: 'Query parameter since must be a non-negative integer' });
    ws.close(4400, 'invalid since');
    return;
  }

  let match;
  try {
    match = await resolveMatchForWs(rawMatchId);
  } catch {
    safeSend(ws, { type: 'error', code: 'MATCH_LOOKUP_FAILED', message: 'Unable to load match' });
    ws.close(1011, 'lookup failed');
    return;
  }

  if (!match) {
    safeSend(ws, { type: 'error', code: 'MATCH_NOT_FOUND', message: `Match not found: ${rawMatchId}` });
    ws.close(4404, 'match not found');
    return;
  }

  const matchId = match._id.toString();
  const matchSlug = match.slug;
  const room = getOrCreateRoom(matchId, matchSlug);

  // Register in replaying mode BEFORE querying MongoDB so any live ball broadcast
  // occurring during the DB read is buffered and delivered in strict seq order.
  const state: ClientState = {
    socket: ws,
    matchId,
    matchSlug,
    isAlive: true,
    replaying: true,
    highestSeqSent: since,
    liveBuffer: [],
    liveBufferOverflowed: false,
    commentaryBuffer: [],
  };
  room.clients.add(state);

  const removeClient = () => {
    if (!room.clients.delete(state)) return;
    if (room.clients.size === 0) {
      rooms.delete(matchId);
    } else {
      broadcastPresence(room);
    }
  };

  ws.on('pong', () => {
    state.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const parsed = JSON.parse(raw.toString()) as { type?: string; ts?: number };
      if (parsed.type === 'ping') {
        safeSend(ws, { type: 'pong', ts: parsed.ts ?? Date.now() });
      }
    } catch {
      safeSend(ws, { type: 'error', code: 'INVALID_MESSAGE', message: 'Invalid JSON frame' });
    }
  });

  ws.on('close', removeClient);

  ws.on('error', () => {
    removeClient();
  });

  safeSend(ws, {
    type: 'connected',
    matchId,
    matchSlug,
    since,
    latestSeq: match.lastSeq,
    serverTime: new Date().toISOString(),
  });
  broadcastPresence(room);

  try {
    // Complete paginated, memory-efficient .lean() replay:
    // Fetches ALL missed deliveries in ascending batches of WS_REPLAY_BATCH_SIZE (250)
    // while keeping state.replaying = true so live balls & commentary are buffered in order.
    let cursorSeq = since;
    let replayedCount = 0;
    let batches = 0;

    while (true) {
      if (ws.readyState !== WebSocket.OPEN || !room.clients.has(state)) {
        removeClient();
        return;
      }

      const batch = (await Ball.find({
        matchId: match._id,
        seq: { $gt: cursorSeq },
      })
        .sort({ seq: 1 })
        .limit(WS_REPLAY_BATCH_SIZE)
        .lean()
        .exec()) as unknown as IBall[];

      if (ws.readyState !== WebSocket.OPEN || !room.clients.has(state)) {
        removeClient();
        return;
      }

      if (batch.length === 0) {
        break;
      }

      batches += 1;
      for (const doc of batch) {
        const delivery = toBallDTO(doc);
        if (delivery.seq <= state.highestSeqSent) continue;
        state.highestSeqSent = delivery.seq;
        cursorSeq = delivery.seq;
        replayedCount += 1;
        safeSend(ws, {
          type: 'ball',
          seq: delivery.seq,
          replay: true,
          matchId,
          matchSlug,
          delivery,
        });
      }

      // Yield briefly on slow clients so large replays do not pile up in socket memory.
      if (ws.bufferedAmount > WS_BACKPRESSURE_HIGH_WATER) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }

      if (replayBatchHookForTests) {
        await replayBatchHookForTests({
          matchSlug,
          batchIndex: batches,
          batchSize: batch.length,
          lastSeqInBatch: cursorSeq,
        });
      }

      if (batch.length < WS_REPLAY_BATCH_SIZE) {
        if (state.liveBufferOverflowed) {
          // Live buffer overflowed during a slow replay; perform another DB catch-up pass from cursorSeq.
          state.liveBufferOverflowed = false;
          state.liveBuffer = [];
          continue;
        }
        break;
      }
    }

    if (ws.readyState !== WebSocket.OPEN || !room.clients.has(state)) {
      removeClient();
      return;
    }

    // Flush live ball events buffered during replay in one synchronous tick so no live frame slips in out of order.
    state.liveBuffer.sort((a, b) => a.seq - b.seq);
    for (const buffered of state.liveBuffer) {
      if (buffered.seq <= state.highestSeqSent) continue;
      state.highestSeqSent = buffered.seq;
      safeSend(ws, buffered);
    }
    state.liveBuffer = [];

    // Flush buffered commentary updates strictly AFTER their corresponding ball frames.
    state.commentaryBuffer.sort((a, b) => a.seq - b.seq);
    for (const bufferedComm of state.commentaryBuffer) {
      if (bufferedComm.seq <= state.highestSeqSent) {
        safeSend(ws, bufferedComm);
      }
    }
    state.commentaryBuffer = [];
    state.replaying = false;

    safeSend(ws, {
      type: 'replay_complete',
      matchId,
      matchSlug,
      replayedCount,
      batches,
      lastSeq: state.highestSeqSent,
    });
  } catch (err) {
    state.liveBuffer = [];
    state.liveBufferOverflowed = false;
    state.commentaryBuffer = [];
    state.replaying = false;
    logger.error('WebSocket replay failed', {
      matchId,
      since,
      error: err instanceof Error ? err.message : String(err),
    });
    safeSend(ws, { type: 'error', code: 'REPLAY_FAILED', message: 'Failed to replay missed deliveries' });
    removeClient();
  }
}

export function attachWebSocketServer(server: http.Server): WebSocketServer {
  if (wss) return wss;

  wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const baseUrl = `http://${req.headers.host || 'localhost'}`;
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', baseUrl).pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss!.handleUpgrade(req, socket, head, (ws) => {
      void handleConnection(ws, req);
    });
  });

  heartbeatTimer = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room.clients) {
        if (!client.isAlive) {
          client.socket.terminate();
          room.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        client.socket.ping();
      }
      if (room.clients.size === 0) {
        rooms.delete(room.matchId);
      }
    }
  }, 25000);
  heartbeatTimer.unref();

  logger.info('Native WebSocket server attached at /ws');
  return wss;
}

export async function closeWebSocketServer(): Promise<void> {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (!wss) return;
  for (const room of rooms.values()) {
    for (const client of room.clients) {
      client.socket.close(1001, 'Server shutting down');
    }
  }
  rooms.clear();
  await new Promise<void>((resolve) => {
    wss!.close(() => resolve());
  });
  wss = null;
}
