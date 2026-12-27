import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import WebSocket from 'ws';
import { resetGroqLimiterForTests, setGroqFetchForTests } from '../src/ai/groqClient.js';
import { clearAskCacheForTests } from '../src/ai/askMatch.service.js';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { resetEnvCacheForTests } from '../src/config/env.js';
import { Ball } from '../src/models/Ball.js';
import { ChatMessage } from '../src/models/ChatMessage.js';
import { Commentary } from '../src/models/Commentary.js';
import { Match } from '../src/models/Match.js';
import { Prediction } from '../src/models/Prediction.js';
import { User } from '../src/models/User.js';
import { resetChatRateLimitsForTests } from '../src/services/chat.service.js';
import { settlePredictionsForOver } from '../src/services/prediction.service.js';
import {
  DEMO_MATCH_SLUG,
  ensureDemoMatch,
  stopAllSimulators,
} from '../src/services/simulator.service.js';
import { attachWebSocketServer, closeWebSocketServer } from '../src/ws/wsServer.js';

const TEST_JWT_SECRET = 'test-jwt-secret-must-be-at-least-32-chars-long!!';

let mongoServer: MongoMemoryServer;
let httpServer: http.Server;
let baseUrl: string;
let wsBaseUrl: string;
let adminToken: string;
let fan1Token: string;
let fan2Token: string;
let fan3Token: string;

interface WsMessage {
  type: string;
  seq?: number;
  replay?: boolean;
  matchSlug?: string;
  replayedCount?: number;
  lastSeq?: number;
  text?: string;
  source?: string;
  code?: string;
  message?: { text?: string; id?: string };
}

function connectWs(path: string): Promise<{ ws: WebSocket; messages: WsMessage[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}${path}`);
    const messages: WsMessage[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()) as WsMessage);
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

function waitForMessage(
  messages: WsMessage[],
  predicate: (m: WsMessage) => boolean,
  timeoutMs = 5000,
): Promise<WsMessage> {
  const existing = messages.find(predicate);
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const hit = messages.find(predicate);
      if (hit) {
        clearInterval(timer);
        resolve(hit);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for WS message. Got: ${JSON.stringify(messages.map((m) => `${m.type}:${m.seq ?? ''}`))}`));
      }
    }, 15);
  });
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.BCRYPT_ROUNDS = '4';
  process.env.CORS_ORIGINS = 'http://localhost:3000';
  process.env.RATE_LIMIT_MAX = '5000';
  process.env.AUTH_RATE_LIMIT_MAX = '500';
  process.env.SIMULATOR_AUTO_START = 'false';
  delete process.env.GROQ_API_KEY;
  resetEnvCacheForTests();

  await connectDatabase(process.env.MONGODB_URI);
  const app = createApp();
  httpServer = http.createServer(app);
  attachWebSocketServer(httpServer);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = httpServer.address();
  if (!addr || typeof addr === 'string') throw new Error('Bad server address');
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

beforeEach(async () => {
  stopAllSimulators();
  resetChatRateLimitsForTests();
  resetGroqLimiterForTests();
  clearAskCacheForTests();
  setGroqFetchForTests(null);
  delete process.env.GROQ_API_KEY;
  resetEnvCacheForTests();

  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Prediction.deleteMany({}),
    ChatMessage.deleteMany({}),
    Commentary.deleteMany({}),
  ]);

  await ensureDemoMatch();
  const hash = await bcrypt.hash('Password123!', 4);
  await User.create({
    name: 'Admin Tester',
    email: 'admin@test.com',
    passwordHash: hash,
    role: 'admin',
    badge: 'Admin',
  });
  adminToken = (
    await request(baseUrl).post('/api/auth/login').send({
      email: 'admin@test.com',
      password: 'Password123!',
    })
  ).body.token;

  fan1Token = (
    await request(baseUrl).post('/api/auth/signup').send({
      name: 'Fan One',
      email: 'fan1@test.com',
      password: 'Password123!',
    })
  ).body.token;

  fan2Token = (
    await request(baseUrl).post('/api/auth/signup').send({
      name: 'Fan Two',
      email: 'fan2@test.com',
      password: 'Password123!',
    })
  ).body.token;

  fan3Token = (
    await request(baseUrl).post('/api/auth/signup').send({
      name: 'Fan Three',
      email: 'fan3@test.com',
      password: 'Password123!',
    })
  ).body.token;
});

after(async () => {
  stopAllSimulators();
  setGroqFetchForTests(null);
  await closeWebSocketServer();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await disconnectDatabase();
  await mongoServer.stop();
});

describe('Phase 4: Scoring Edge Cases, Sequence Numbers & Admin Simulator RBAC', () => {
  it('blocks fan users and unauthenticated requests from POST /api/matches/:id/simulate', async () => {
    const noAuth = await request(baseUrl).post('/api/matches/demo/simulate').send({ action: 'step' });
    assert.equal(noAuth.status, 401);

    const fanAttempt = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ action: 'step' });
    assert.equal(fanAttempt.status, 403);
    assert.equal(fanAttempt.body.error.code, 'FORBIDDEN');
  });

  it('handles dot, single, double, four, six, wide, no-ball, bye, leg-bye, wicket, and over transition accurately', async () => {
    const sendBall = (payload: Record<string, unknown>) =>
      request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', batter: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', ...payload });

    // 1. Dot ball -> legal 1, score 0
    let r = await sendBall({ runs: 0 });
    assert.equal(r.status, 201);
    assert.equal(r.body.delivery.seq, 1);
    assert.equal(r.body.match.innings1.legalBalls, 1);
    assert.equal(r.body.match.innings1.score, 0);

    // 2. Single -> legal 2, score 1
    r = await sendBall({ runs: 1 });
    assert.equal(r.body.delivery.seq, 2);
    assert.equal(r.body.match.innings1.legalBalls, 2);
    assert.equal(r.body.match.innings1.score, 1);

    // 3. Wide -> ILLEGAL (legal stays 2!), score +1 = 2, extras.wides = 1
    r = await sendBall({ extrasType: 'wide', extrasRuns: 1 });
    assert.equal(r.body.delivery.seq, 3);
    assert.equal(r.body.delivery.isLegalDelivery, false);
    assert.equal(r.body.match.innings1.legalBalls, 2);
    assert.equal(r.body.match.innings1.score, 2);
    assert.equal(r.body.match.innings1.extras.wides, 1);

    // 4. No-ball + 2 bat runs -> ILLEGAL (legal stays 2!), score +3 = 5, extras.noBalls = 1
    r = await sendBall({ extrasType: 'no_ball', extrasRuns: 1, runs: 2 });
    assert.equal(r.body.delivery.seq, 4);
    assert.equal(r.body.delivery.isLegalDelivery, false);
    assert.equal(r.body.match.innings1.legalBalls, 2);
    assert.equal(r.body.match.innings1.score, 5);
    assert.equal(r.body.match.innings1.extras.noBalls, 1);

    // 5. Boundary 4 -> legal 3, score 9
    r = await sendBall({ runs: 4 });
    assert.equal(r.body.delivery.seq, 5);
    assert.equal(r.body.match.innings1.legalBalls, 3);
    assert.equal(r.body.match.innings1.score, 9);

    // 6. Bye (1) -> legal 4, score 10, bowler does NOT concede bye
    r = await sendBall({ extrasType: 'bye', extrasRuns: 1 });
    assert.equal(r.body.delivery.seq, 6);
    assert.equal(r.body.match.innings1.legalBalls, 4);
    assert.equal(r.body.match.innings1.score, 10);
    assert.equal(r.body.match.innings1.extras.byes, 1);

    // 7. Leg-bye (2) -> legal 5, score 12, bowler does NOT concede leg-bye
    r = await sendBall({ extrasType: 'leg_bye', extrasRuns: 2 });
    assert.equal(r.body.delivery.seq, 7);
    assert.equal(r.body.match.innings1.legalBalls, 5);
    assert.equal(r.body.match.innings1.score, 12);
    assert.equal(r.body.match.innings1.extras.legByes, 2);

    // 8. Wicket -> legal 6 (OVER 1 COMPLETE!), wickets = 1, overHistory updated
    r = await sendBall({ runs: 0, isWicket: true, wicketType: 'bowled', nextBatter: 'Kohli' });
    assert.equal(r.body.delivery.seq, 8);
    assert.equal(r.body.overCompleted, true);
    assert.equal(r.body.match.innings1.legalBalls, 6);
    assert.equal(r.body.match.innings1.overs, 1);
    assert.equal(r.body.match.innings1.wickets, 1);
    assert.equal(r.body.match.innings1.score, 12);
    assert.equal(r.body.match.innings1.runRate, 12);
    assert.equal(r.body.match.innings1.overHistory.length, 1);
    assert.equal(r.body.match.innings1.overHistory[0].runs, 12);
    assert.equal(r.body.match.innings1.overHistory[0].wickets, 1);

    // Verify bowler runs conceded = bat runs (1+2+4=7) + wides(1) + noBalls(1) = 9 (NOT byes/leg-byes!)
    const starc = r.body.match.innings1.bowlers.find((b: { name: string }) => b.name === 'Starc');
    assert.equal(starc.runsConceded, 9);
    assert.equal(starc.wickets, 1);
    assert.equal(starc.overs, 1);

    // Verify idempotency key prevents duplicate ball
    const idem1 = await sendBall({ runs: 6, idempotencyKey: 'unique-six-001' });
    assert.equal(idem1.status, 201);
    assert.equal(idem1.body.delivery.seq, 9);

    const idem2 = await sendBall({ runs: 6, idempotencyKey: 'unique-six-001' });
    assert.equal(idem2.status, 200);
    assert.equal(idem2.body.deduplicated, true);
    assert.equal(idem2.body.delivery.seq, 9);
    assert.equal(await Ball.countDocuments({ matchSlug: DEMO_MATCH_SLUG }), 9);
  });

  it('starts/stops simulator safely without duplicate timers and preserves monotonic seq on reset', async () => {
    const start1 = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', intervalMs: 500 });
    assert.equal(start1.status, 200);
    assert.equal(start1.body.running, true);
    assert.equal(start1.body.alreadyRunning, false);

    const start2 = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', intervalMs: 500 });
    assert.equal(start2.body.alreadyRunning, true);

    await new Promise((r) => setTimeout(r, 1300));
    const stopRes = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'stop' });
    assert.equal(stopRes.body.running, false);

    const beforeReset = await request(baseUrl).get('/api/matches/demo/balls?since=0');
    assert.ok(beforeReset.body.balls.length >= 2, 'Simulator must emit deliveries automatically');
    const prevLastSeq = beforeReset.body.latestSeq;

    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'reset' });

    const afterResetStep = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });
    assert.equal(afterResetStep.body.delivery.seq, prevLastSeq + 1);
  });
});

describe('Phase 5: WebSocket Broadcast, Room Isolation, Reconnect Replay & 50-Client Load Test', () => {
  it('replays missed balls in ascending order before live events and keeps rooms isolated', async () => {
    // Create a second match for room isolation check
    await Match.create({
      slug: 'other-match',
      title: 'Other Match',
      format: 'T20',
      maxOversPerInnings: 20,
      status: 'live',
      series: 'Isolation Test',
      venue: 'Test Venue',
      team1: { name: 'A', shortName: 'A', flag: '🏳️', color: '#111' },
      team2: { name: 'B', shortName: 'B', flag: '🏴', color: '#222' },
      toss: 'A',
      currentInnings: 1,
      lastSeq: 0,
      innings1: { teamName: 'A', score: 0, wickets: 0, legalBalls: 0, runRate: 0 },
      innings2: { teamName: 'B', score: 0, wickets: 0, legalBalls: 0, runRate: 0 },
      winProbability: { team1: 50, team2: 50 },
      summary: 'Test',
    });

    const c1 = await connectWs('/ws?matchId=demo&since=0');
    const c2 = await connectWs('/ws?matchId=demo&since=0');
    const other = await connectWs('/ws?matchId=other-match&since=0');

    await waitForMessage(c1.messages, (m) => m.type === 'replay_complete');
    await waitForMessage(c2.messages, (m) => m.type === 'replay_complete');
    await waitForMessage(other.messages, (m) => m.type === 'replay_complete');

    // Emit seq 1
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 1 });

    await waitForMessage(c1.messages, (m) => m.type === 'ball' && m.seq === 1);
    await waitForMessage(c2.messages, (m) => m.type === 'ball' && m.seq === 1);

    // Disconnect c2, emit seq 2, 3, 4
    c2.ws.close();
    for (const runs of [2, 4, 6]) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs });
    }
    await waitForMessage(c1.messages, (m) => m.type === 'ball' && m.seq === 4);

    // Verify other-match received ZERO demo balls
    assert.equal(other.messages.filter((m) => m.type === 'ball').length, 0);

    // Verify REST replay endpoint
    const restReplay = await request(baseUrl).get('/api/matches/demo/balls?since=1');
    assert.equal(restReplay.status, 200);
    assert.deepEqual(
      restReplay.body.balls.map((b: { seq: number }) => b.seq),
      [2, 3, 4],
    );

    // Reconnect c2 with since=1 -> must receive 2, 3, 4 in order before replay_complete
    const c2Re = await connectWs('/ws?matchId=demo&since=1');
    await waitForMessage(c2Re.messages, (m) => m.type === 'replay_complete');
    const replayedBalls = c2Re.messages.filter((m) => m.type === 'ball');
    assert.deepEqual(
      replayedBalls.map((m) => m.seq),
      [2, 3, 4],
    );
    assert.ok(replayedBalls.every((m) => m.replay === true));

    // Live seq 5 arrives after replay_complete without duplication
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 0 });
    await waitForMessage(c2Re.messages, (m) => m.type === 'ball' && m.seq === 5);

    const allSeqs = c2Re.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(allSeqs, [2, 3, 4, 5]);

    // Invalid matchId closes with error
    const bad = await connectWs('/ws?matchId=does-not-exist&since=0');
    const errMsg = await waitForMessage(bad.messages, (m) => m.type === 'error');
    assert.equal(errMsg.code, 'MATCH_NOT_FOUND');

    c1.ws.close();
    c2Re.ws.close();
    other.ws.close();
    bad.ws.close();
  });

  it('delivers persisted ball to 50 concurrent WebSocket clients and records actual latency', async () => {
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWs('/ws?matchId=demo&since=0')),
    );
    await Promise.all(
      clients.map((c) => waitForMessage(c.messages, (m) => m.type === 'replay_complete')),
    );

    const receivedAt: number[] = [];
    const t0 = performance.now();
    const waitPromises = clients.map((c) =>
      waitForMessage(c.messages, (m) => m.type === 'ball' && m.seq === 1).then(() => {
        receivedAt.push(performance.now() - t0);
      }),
    );

    const res = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });
    assert.equal(res.status, 201);

    await Promise.all(waitPromises);
    receivedAt.sort((a, b) => a - b);
    const min = receivedAt[0];
    const p50 = receivedAt[Math.floor(receivedAt.length * 0.5)];
    const p95 = receivedAt[Math.floor(receivedAt.length * 0.95)];
    const max = receivedAt[receivedAt.length - 1];
    console.log(
      `[50-CLIENT LOAD TEST] delivered=50/50 | min=${min.toFixed(1)}ms | p50=${p50.toFixed(1)}ms | p95=${p95.toFixed(1)}ms | max=${max.toFixed(1)}ms`,
    );
    assert.equal(receivedAt.length, 50);
    assert.ok(max < 1000, `Expected max latency < 1000ms, got ${max.toFixed(1)}ms`);

    for (const c of clients) c.ws.close();
  });
});

describe('Phase 6: Predictions, Leaderboard & Fan Chat', () => {
  it('enforces one prediction per over, locks on over start, scores exact 10 / adjacent 3 / other 0, and prevents double-scoring', async () => {
    // Submit predictions for Over #1 (open before first ball)
    const p1 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' }); // exact (will score 8 runs)
    assert.equal(p1.status, 201);

    const dup = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'DUPLICATE_PREDICTION');

    const p2 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' }); // adjacent -> 3 pts
    assert.equal(p2.status, 201);

    const p3 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan3Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' }); // adjacent to 6-10 -> 3 pts (let's score 12 instead so fan3 exact 10, fan1 adj 3, fan2 0!)
    assert.equal(p3.status, 201);

    // Bowl first legal ball (4 runs) -> Over #1 is now LOCKED
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });

    const lockedAttempt = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    assert.equal(lockedAttempt.status, 409);
    assert.equal(lockedAttempt.body.error.code, 'OVER_LOCKED');

    // Finish Over #1 with 5 more legal balls totaling 12 runs (4 + 4 + 2 + 1 + 1 + 0 = 12 -> bucket '11+')
    for (const runs of [4, 2, 1, 1, 0]) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs });
    }

    // Wait briefly for async settlement
    await new Promise((r) => setTimeout(r, 150));

    // Invoke settlement again to verify duplicate settlement does NOT double-credit
    const matchDoc = await Match.findOne({ slug: DEMO_MATCH_SLUG }).lean();
    assert.ok(matchDoc);
    const secondSettle = await settlePredictionsForOver(matchDoc._id, DEMO_MATCH_SLUG, 1, 1);
    assert.equal(secondSettle.settledCount, 0);

    const lb = await request(baseUrl).get('/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.equal(lb.body.leaderboard.length, 3);
    assert.equal(lb.body.leaderboard[0].name, 'Fan Three');
    assert.equal(lb.body.leaderboard[0].points, 10);
    assert.equal(lb.body.leaderboard[1].name, 'Fan One');
    assert.equal(lb.body.leaderboard[1].points, 3);
    assert.equal(lb.body.leaderboard[2].name, 'Fan Two');
    assert.equal(lb.body.leaderboard[2].points, 0);
  });

  it('enforces chat rate limit (5 msgs / 10s), blocks abusive content with HTTP 422, and prevents banned/muted users', async () => {
    // 5 allowed messages
    for (let i = 1; i <= 5; i++) {
      const ok = await request(baseUrl)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ text: `Great match message ${i}` });
      assert.equal(ok.status, 201);
    }

    // 6th message within 10s -> HTTP 429
    const limited = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'Too fast!' });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'CHAT_RATE_LIMITED');

    // Abusive message from fan2 -> HTTP 422 and NOT visible in chat history
    const ws = await connectWs('/ws?matchId=demo&since=0');
    await waitForMessage(ws.messages, (m) => m.type === 'replay_complete');

    const blocked = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ text: 'you are an asshole idiot' });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.error.code, 'CONTENT_BLOCKED');

    const history = await request(baseUrl).get('/api/matches/demo/chat');
    assert.equal(history.body.messages.length, 5);
    assert.equal(ws.messages.filter((m) => m.type === 'chat').length, 0);

    // Mute fan3 via admin -> 403 USER_MUTED
    const fan3 = await User.findOne({ email: 'fan3@test.com' }).lean();
    assert.ok(fan3);
    const muteRes = await request(baseUrl)
      .patch(`/api/admin/users/${fan3._id}/moderation`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ mutedMinutes: 10 });
    assert.equal(muteRes.status, 200);

    const mutedSend = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan3Token}`)
      .send({ text: 'Hello everyone' });
    assert.equal(mutedSend.status, 403);
    assert.equal(mutedSend.body.error.code, 'USER_MUTED');

    ws.ws.close();
  });
});

describe('Phase 7: Groq Commentary, Grounded Ask the Match & Safe Moderation Fallbacks', () => {
  it('generates async fallback commentary when Groq is unconfigured without blocking scoring', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 6 });
    assert.equal(res.status, 201);
    assert.ok(res.body.delivery.commentary.length > 0);
    assert.equal(res.body.delivery.commentarySource, 'template');

    await new Promise((r) => setTimeout(r, 100));
    const comm = await Commentary.findOne({ seq: 1 }).lean();
    assert.ok(comm);
    assert.equal(comm.status, 'fallback');
  });

  it('uses mocked Groq for async commentary and handles Groq errors/malformed moderation safely', async () => {
    process.env.GROQ_API_KEY = 'stub-groq-key-for-unit-test';
    resetEnvCacheForTests();

    const ws = await connectWs('/ws?matchId=demo&since=0');
    await waitForMessage(ws.messages, (m) => m.type === 'replay_complete');

    setGroqFetchForTests(async (_url, init) => {
      const parsed = JSON.parse(String(init.body)) as { response_format?: { type: string } };
      if (parsed.response_format?.type === 'json_object') {
        return new Response(
          JSON.stringify({ model: 'openai/gpt-oss-20b', choices: [{ message: { content: 'NOT VALID JSON {{{' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          model: 'openai/gpt-oss-20b',
          choices: [{ message: { content: 'Rohit hammers a towering six deep over mid-wicket!' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const step = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 6 });
    assert.equal(step.status, 201);

    const commMsg = await waitForMessage(ws.messages, (m) => m.type === 'commentary' && m.seq === 1);
    assert.equal(commMsg.source, 'groq');
    assert.equal(commMsg.text, 'Rohit hammers a towering six deep over mid-wicket!');

    // Malformed moderation JSON fails safely (falls back to local filter; friendly message allowed)
    const chatRes = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'Awesome six by Rohit!' });
    assert.equal(chatRes.status, 201);

    // Structured Groq moderation block returns 422
    setGroqFetchForTests(async () =>
      new Response(
        JSON.stringify({
          model: 'openai/gpt-oss-20b',
          choices: [{
            message: {
              content: JSON.stringify({ allowed: false, category: 'harassment', reason: 'Targeted insult detected.' }),
            },
          }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const blockedByAi = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'You are really terrible and should leave.' });
    assert.equal(blockedByAi.status, 422);
    assert.equal(blockedByAi.body.error.code, 'CONTENT_BLOCKED');

    ws.ws.close();
  });

  it('refuses unsupported questions in Ask the Match and handles Groq outage gracefully', async () => {
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });

    // Unsupported question (ball speed / weather) -> explicit refusal
    const weather = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current weather temperature and ball speed km/h?' });
    assert.equal(weather.status, 200);
    assert.equal(weather.body.refused, true);
    assert.match(weather.body.answer, /cannot verify/i);

    // Groq outage -> falls back to grounded DB stats instead of 500
    process.env.GROQ_API_KEY = 'stub-groq-key-for-unit-test';
    resetEnvCacheForTests();
    setGroqFetchForTests(async () =>
      new Response(JSON.stringify({ error: { message: 'Service Unavailable' } }), { status: 503 }),
    );

    const scoreQ = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score and run rate?' });
    assert.equal(scoreQ.status, 200);
    assert.equal(scoreQ.body.source, 'fallback');
    assert.equal(scoreQ.body.grounded, true);
    assert.match(scoreQ.body.answer, /4\/0/);
  });
});
