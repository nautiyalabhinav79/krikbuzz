import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { Ball, type IBall } from '../models/Ball.js';
import { Commentary } from '../models/Commentary.js';
import { logger } from '../utils/logger.js';
import { broadcastRoomEvent } from '../ws/wsServer.js';
import { generateWithGroq, isGroqConfigured } from './groqClient.js';

export interface CommentaryContext {
  matchTitle: string;
  battingTeam: string;
  bowlingTeam: string;
  score: number;
  wickets: number;
  oversDisplay: string;
  target?: number;
  requiredRunRate?: number;
  previousScore?: number;
  previousBatterRuns?: number;
  newBatterRuns?: number;
  inningsCompleted?: boolean;
  matchCompleted?: boolean;
  overCompleted?: boolean;
}

const BATTER_MILESTONES = [50, 100, 150];
const TEAM_MILESTONES = [50, 100, 150, 200, 250, 300, 350];

const batchResponseSchema = z.object({
  lines: z
    .array(
      z.object({
        seq: z.number().int().positive(),
        text: z.string().trim().min(5).max(220),
      }),
    )
    .min(1),
});

interface BatchItem {
  ball: IBall;
  context: CommentaryContext;
}

interface MatchBatchState {
  items: BatchItem[];
  timer: NodeJS.Timeout | null;
  flushing: boolean;
}

const matchBatches = new Map<string, MatchBatchState>();
// Bounded duplicate guard keyed by ball ObjectId string so the same ball is never generated twice.
const claimedBallIds = new Set<string>();
const MAX_CLAIMED_CACHE = 1500;

function claimBall(ballId: string): boolean {
  if (claimedBallIds.has(ballId)) return false;
  if (claimedBallIds.size >= MAX_CLAIMED_CACHE) {
    const oldest = claimedBallIds.values().next().value;
    if (oldest) claimedBallIds.delete(oldest);
  }
  claimedBallIds.add(ballId);
  return true;
}

function getBatchConfig(): { batchSize: number; flushMs: number } {
  try {
    const env = getEnv();
    return {
      batchSize: env.GROQ_COMMENTARY_BATCH_SIZE,
      flushMs: env.GROQ_COMMENTARY_BATCH_FLUSH_MS,
    };
  } catch {
    return { batchSize: 4, flushMs: 10_000 };
  }
}

function sanitizeLine(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  return cleaned.length > 220 ? `${cleaned.slice(0, 217).trim()}...` : cleaned;
}

/**
 * Classifies delivery priority for Groq AI commentary:
 * - High-priority events (wickets, boundaries, milestones, innings/match end) fire immediately.
 * - Ordinary deliveries are micro-batched so 100% of balls receive grounded AI commentary
 *   while staying well inside the global RPM budget.
 */
export function evaluateCommentaryTrigger(
  ball: Pick<IBall, 'seq' | 'isSix' | 'isBoundary' | 'wicket'>,
  context: CommentaryContext,
  intervalBalls?: number,
): { shouldCallAi: boolean; priority: 'high' | 'batch'; reason: string } {
  if (ball.wicket.isWicket) {
    return { shouldCallAi: true, priority: 'high', reason: 'wicket' };
  }
  if (ball.isSix) {
    return { shouldCallAi: true, priority: 'high', reason: 'six' };
  }
  if (ball.isBoundary) {
    return { shouldCallAi: true, priority: 'high', reason: 'boundary_four' };
  }
  if (context.matchCompleted) {
    return { shouldCallAi: true, priority: 'high', reason: 'match_complete' };
  }
  if (context.inningsCompleted) {
    return { shouldCallAi: true, priority: 'high', reason: 'innings_complete' };
  }

  if (
    context.previousBatterRuns !== undefined &&
    context.newBatterRuns !== undefined
  ) {
    for (const milestone of BATTER_MILESTONES) {
      if (context.previousBatterRuns < milestone && context.newBatterRuns >= milestone) {
        return { shouldCallAi: true, priority: 'high', reason: `batter_milestone_${milestone}` };
      }
    }
  }

  if (context.previousScore !== undefined) {
    for (const milestone of TEAM_MILESTONES) {
      if (context.previousScore < milestone && context.score >= milestone) {
        return { shouldCallAi: true, priority: 'high', reason: `team_milestone_${milestone}` };
      }
    }
  }

  const effectiveInterval = intervalBalls ?? (() => {
    try {
      return getEnv().GROQ_COMMENTARY_INTERVAL_BALLS;
    } catch {
      return 12;
    }
  })();

  if (effectiveInterval > 0 && ball.seq % effectiveInterval === 0) {
    return { shouldCallAi: true, priority: 'high', reason: `interval_${effectiveInterval}` };
  }

  return { shouldCallAi: false, priority: 'batch', reason: 'ordinary_delivery' };
}

async function persistAiCommentaryLine(
  ball: IBall,
  text: string,
  model: string,
): Promise<boolean> {
  const oneLine = sanitizeLine(text);
  if (!oneLine) return false;

  // Guard against overwriting an already-completed Groq commentary line on duplicate triggers.
  const ballUpdate = await Ball.findOneAndUpdate(
    { _id: ball._id, commentarySource: { $ne: 'groq' } },
    {
      $set: {
        commentary: oneLine,
        commentarySource: 'groq',
      },
    },
    { returnDocument: 'after' },
  ).exec();

  if (!ballUpdate) {
    return false;
  }

  await Commentary.findOneAndUpdate(
    { ballId: ball._id },
    {
      $set: {
        text: oneLine,
        source: 'groq',
        modelName: model,
        status: 'completed',
        generatedAt: new Date(),
      },
      $unset: { errorMessage: '' },
    },
    { upsert: true },
  ).catch(() => {});

  broadcastRoomEvent(ball.matchId.toString(), {
    type: 'commentary',
    matchId: ball.matchId.toString(),
    matchSlug: ball.matchSlug,
    seq: ball.seq,
    text: oneLine,
    source: 'groq',
  });

  return true;
}

async function markFallbackCommentary(ball: IBall, reason: string): Promise<void> {
  await Commentary.findOneAndUpdate(
    { ballId: ball._id, source: { $ne: 'groq' } },
    {
      $set: {
        text: ball.commentary,
        source: 'template',
        status: 'fallback',
        errorMessage: reason.slice(0, 240),
      },
    },
    { upsert: true },
  ).catch(() => {});
}

async function generateSingleHighPriorityCommentary(
  ball: IBall,
  context: CommentaryContext,
  reason: string,
): Promise<void> {
  if (!isGroqConfigured()) {
    logger.info('AI commentary fallback (GROQ_API_KEY not configured)', {
      event: 'groq_commentary_skipped',
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      reason: 'not_configured',
    });
    await markFallbackCommentary(ball, 'GROQ_API_KEY not configured');
    return;
  }

  await Commentary.findOneAndUpdate(
    { ballId: ball._id, source: { $ne: 'groq' } },
    {
      $set: { status: 'processing' },
      $inc: { attempts: 1 },
    },
    { upsert: true },
  ).catch(() => {});

  const extrasText =
    ball.extras.type === 'none' ? 'none' : `${ball.extras.type} (+${ball.extras.runs})`;
  const wicketText = ball.wicket.isWicket
    ? `WICKET (${ball.wicket.type || 'out'})`
    : 'no wicket';
  const chaseInfo =
    context.target !== undefined
      ? `Target ${context.target}, RRR ${context.requiredRunRate ?? 'n/a'}.`
      : '';

  const prompt = [
    `Match: ${context.matchTitle}. ${context.battingTeam} vs ${context.bowlingTeam}.`,
    `Score after delivery: ${context.score}/${context.wickets} (${context.oversDisplay} ov). ${chaseInfo}`,
    `Delivery ${ball.over}.${ball.ball}: ${ball.bowler} to ${ball.batter}.`,
    `Bat runs: ${ball.runs}, Extras: ${extrasText}, Total runs on ball: ${ball.totalRuns}, ${wicketText}.`,
    `Event: ${reason}.`,
    'Write EXACTLY one punchy, natural cricket broadcast commentary line (max 24 words).',
    'Never invent runs, wickets, players, or stats not listed above. No quotes, no markdown.',
  ].join('\n');

  try {
    const result = await generateWithGroq({
      systemInstruction:
        'You are a concise live cricket commentator. Output exactly one plain-text sentence grounded strictly in the delivery provided.',
      prompt,
      temperature: 0.4,
      maxTokens: 70,
      maxRetries: 1,
      purpose: 'commentary',
      dedupKey: `commentary:${ball._id.toString()}`,
    });

    const saved = await persistAiCommentaryLine(ball, result.text, result.model);
    if (!saved) {
      logger.info('Skipped duplicate commentary update', {
        event: 'groq_commentary_dedup',
        matchSlug: ball.matchSlug,
        seq: ball.seq,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn('Falling back to template commentary', {
      event: 'groq_commentary_fallback',
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      trigger: reason,
      error: msg.slice(0, 240),
    });
    await markFallbackCommentary(ball, msg);
  }
}

async function flushMatchBatch(matchKey: string): Promise<void> {
  const state = matchBatches.get(matchKey);
  if (!state || state.flushing || state.items.length === 0) return;

  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }

  state.flushing = true;
  const { batchSize } = getBatchConfig();
  const batch = state.items.splice(0, batchSize);

  try {
    if (!isGroqConfigured()) {
      await Promise.all(
        batch.map((item) => markFallbackCommentary(item.ball, 'GROQ_API_KEY not configured')),
      );
      return;
    }

    await Promise.all(
      batch.map((item) =>
        Commentary.findOneAndUpdate(
          { ballId: item.ball._id, source: { $ne: 'groq' } },
          { $set: { status: 'processing' }, $inc: { attempts: 1 } },
          { upsert: true },
        ).catch(() => {}),
      ),
    );

    const payload = batch.map(({ ball, context }) => ({
      seq: ball.seq,
      overBall: `${ball.over}.${ball.ball}`,
      bowler: ball.bowler,
      batter: ball.batter,
      batRuns: ball.runs,
      extras:
        ball.extras.type === 'none' ? 'none' : `${ball.extras.type} (+${ball.extras.runs})`,
      totalRuns: ball.totalRuns,
      wicket: ball.wicket.isWicket ? ball.wicket.type || 'out' : 'no',
      scoreAfter: `${context.score}/${context.wickets} (${context.oversDisplay} ov)`,
    }));

    const seqsKey = batch.map((b) => b.ball.seq).join(',');
    const firstCtx = batch[0].context;

    const result = await generateWithGroq({
      systemInstruction:
        'You are a concise live cricket commentator. Generate EXACTLY one short, natural plain-text broadcast line (max 20 words) per delivery in the JSON array. Ground every line strictly in the provided delivery data. Never invent runs, wickets, players, speeds, or stats. Return JSON ONLY: {"lines":[{"seq":number,"text":"..."}]}.',
      prompt: [
        `Match: ${firstCtx.matchTitle} (${firstCtx.battingTeam} vs ${firstCtx.bowlingTeam}).`,
        `Deliveries JSON: ${JSON.stringify(payload)}`,
      ].join('\n'),
      jsonMode: true,
      temperature: 0.35,
      maxTokens: Math.min(480, 75 * batch.length),
      maxRetries: 0,
      purpose: 'commentary',
      dedupKey: `commentary_batch:${matchKey}:${seqsKey}`,
    });

    const parsedJson: unknown = JSON.parse(result.text);
    const validated = batchResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('Malformed batch commentary JSON from Groq');
    }

    const lineBySeq = new Map<number, string>();
    for (const line of validated.data.lines) {
      lineBySeq.set(line.seq, line.text);
    }

    await Promise.all(
      batch.map(async ({ ball }) => {
        const aiText = lineBySeq.get(ball.seq);
        if (aiText) {
          await persistAiCommentaryLine(ball, aiText, result.model);
        } else {
          await markFallbackCommentary(ball, 'Batch response omitted delivery seq');
        }
      }),
    );

    logger.info('Groq micro-batch commentary completed', {
      event: 'groq_commentary_batch_success',
      matchSlug: batch[0].ball.matchSlug,
      batchSize: batch.length,
      upgradedCount: batch.filter((b) => lineBySeq.has(b.ball.seq)).length,
      seqs: batch.map((b) => b.ball.seq),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn('Groq micro-batch commentary failed; retaining provisional template commentary', {
      event: 'groq_commentary_batch_fallback',
      matchSlug: batch[0]?.ball.matchSlug,
      batchSize: batch.length,
      seqs: batch.map((b) => b.ball.seq),
      error: msg.slice(0, 240),
    });
    await Promise.all(batch.map((item) => markFallbackCommentary(item.ball, msg)));
  } finally {
    state.flushing = false;
    if (state.items.length >= getBatchConfig().batchSize) {
      void flushMatchBatch(matchKey);
    } else if (state.items.length > 0 && !state.timer) {
      state.timer = setTimeout(() => {
        void flushMatchBatch(matchKey);
      }, getBatchConfig().flushMs);
      state.timer.unref();
    } else if (state.items.length === 0) {
      matchBatches.delete(matchKey);
    }
  }
}

/**
 * Generates grounded Groq commentary asynchronously for EVERY persisted delivery:
 * - High-priority events (wickets, boundaries, milestones, innings/match end) run immediately.
 * - Ordinary deliveries are micro-batched so 100% of balls receive genuine AI commentary
 *   while staying within the global RPM budget.
 * Never throws or blocks scoring, persistence, or WebSocket ball broadcasts.
 */
export async function generateBallCommentaryAsync(
  ball: IBall,
  context: CommentaryContext,
): Promise<void> {
  const ballId = ball._id.toString();
  if (!claimBall(ballId)) {
    return;
  }

  const trigger = evaluateCommentaryTrigger(ball, context);
  if (trigger.priority === 'high') {
    await generateSingleHighPriorityCommentary(ball, context, trigger.reason);
    return;
  }

  if (!isGroqConfigured()) {
    logger.info('AI commentary fallback (GROQ_API_KEY not configured)', {
      event: 'groq_commentary_skipped',
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      reason: 'not_configured',
    });
    await markFallbackCommentary(ball, 'GROQ_API_KEY not configured');
    return;
  }

  // Mark queued honestly (Ball itself remains commentarySource: 'template' until Groq succeeds).
  await Commentary.findOneAndUpdate(
    { ballId: ball._id, source: { $ne: 'groq' } },
    {
      $set: {
        text: ball.commentary,
        source: 'template',
        status: 'queued',
      },
    },
    { upsert: true },
  ).catch(() => {});

  const matchKey = ball.matchId.toString();
  let state = matchBatches.get(matchKey);
  if (!state) {
    state = { items: [], timer: null, flushing: false };
    matchBatches.set(matchKey, state);
  }
  state.items.push({ ball, context });

  const { batchSize, flushMs } = getBatchConfig();
  if (state.items.length >= batchSize) {
    void flushMatchBatch(matchKey);
    return;
  }

  if (!state.timer) {
    state.timer = setTimeout(() => {
      void flushMatchBatch(matchKey);
    }, flushMs);
    state.timer.unref();
  }
}

export function enqueueBallCommentary(ball: IBall, context: CommentaryContext): void {
  // Explicitly decouple from scoring / persistence / WS broadcast path.
  setImmediate(() => {
    void generateBallCommentaryAsync(ball, context);
  });
}

export async function flushCommentaryBatchesForTests(): Promise<void> {
  const keys = Array.from(matchBatches.keys());
  for (const key of keys) {
    while (matchBatches.get(key)?.items.length || matchBatches.get(key)?.flushing) {
      await flushMatchBatch(key);
      if (matchBatches.get(key)?.flushing) {
        await new Promise((r) => setTimeout(r, 15));
      }
    }
  }
}

export function resetCommentaryBatcherForTests(): void {
  for (const state of matchBatches.values()) {
    if (state.timer) clearTimeout(state.timer);
  }
  matchBatches.clear();
  claimedBallIds.clear();
}
