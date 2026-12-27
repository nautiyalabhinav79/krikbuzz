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

/**
 * Determines whether a persisted delivery warrants a Groq LLM commentary call.
 * Ordinary deliveries use template commentary immediately to conserve quota.
 */
export function evaluateCommentaryTrigger(
  ball: Pick<IBall, 'seq' | 'isSix' | 'isBoundary' | 'wicket'>,
  context: CommentaryContext,
  intervalBalls?: number,
): { shouldCallAi: boolean; reason: string } {
  if (ball.wicket.isWicket) {
    return { shouldCallAi: true, reason: 'wicket' };
  }
  if (ball.isSix) {
    return { shouldCallAi: true, reason: 'six' };
  }
  if (ball.isBoundary) {
    return { shouldCallAi: true, reason: 'boundary_four' };
  }
  if (context.matchCompleted) {
    return { shouldCallAi: true, reason: 'match_complete' };
  }
  if (context.inningsCompleted) {
    return { shouldCallAi: true, reason: 'innings_complete' };
  }

  if (
    context.previousBatterRuns !== undefined &&
    context.newBatterRuns !== undefined
  ) {
    for (const milestone of BATTER_MILESTONES) {
      if (context.previousBatterRuns < milestone && context.newBatterRuns >= milestone) {
        return { shouldCallAi: true, reason: `batter_milestone_${milestone}` };
      }
    }
  }

  if (context.previousScore !== undefined) {
    for (const milestone of TEAM_MILESTONES) {
      if (context.previousScore < milestone && context.score >= milestone) {
        return { shouldCallAi: true, reason: `team_milestone_${milestone}` };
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
    return { shouldCallAi: true, reason: `interval_${effectiveInterval}` };
  }

  return { shouldCallAi: false, reason: 'ordinary_delivery' };
}

/**
 * Generates ONE concise cricket commentary line asynchronously via Groq.
 * Only meaningful events or interval deliveries invoke Groq; ordinary deliveries
 * immediately keep template commentary.
 * Never throws or blocks scoring/persistence/WebSocket broadcast.
 */
export async function generateBallCommentaryAsync(
  ball: IBall,
  context: CommentaryContext,
): Promise<void> {
  const trigger = evaluateCommentaryTrigger(ball, context);
  if (!trigger.shouldCallAi) {
    logger.info('AI commentary skipped (using template commentary)', {
      event: 'groq_commentary_skipped',
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      reason: trigger.reason,
    });
    await Commentary.findOneAndUpdate(
      { ballId: ball._id },
      {
        $set: {
          text: ball.commentary,
          source: 'template',
          status: 'skipped',
          errorMessage: `Skipped LLM (${trigger.reason})`,
        },
      },
      { upsert: true },
    ).catch(() => {});
    return;
  }

  if (!isGroqConfigured()) {
    logger.info('AI commentary fallback (GROQ_API_KEY not configured)', {
      event: 'groq_commentary_skipped',
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      reason: 'not_configured',
    });
    await Commentary.findOneAndUpdate(
      { ballId: ball._id },
      {
        $set: {
          text: ball.commentary,
          source: 'template',
          status: 'fallback',
          errorMessage: 'GROQ_API_KEY not configured',
        },
      },
      { upsert: true },
    ).catch(() => {});
    return;
  }

  await Commentary.findOneAndUpdate(
    { ballId: ball._id },
    {
      $set: { status: 'processing' },
      $inc: { attempts: 1 },
    },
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
  const milestoneNote = trigger.reason.includes('milestone')
    ? `Event: ${trigger.reason}.`
    : `Event: ${trigger.reason}.`;

  const prompt = [
    `Match: ${context.matchTitle}. ${context.battingTeam} vs ${context.bowlingTeam}.`,
    `Score after delivery: ${context.score}/${context.wickets} (${context.oversDisplay} ov). ${chaseInfo}`,
    `Delivery ${ball.over}.${ball.ball}: ${ball.bowler} to ${ball.batter}.`,
    `Bat runs: ${ball.runs}, Extras: ${extrasText}, Total runs on ball: ${ball.totalRuns}, ${wicketText}.`,
    milestoneNote,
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

    const cleaned = result.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    const oneLine = cleaned.length > 220 ? `${cleaned.slice(0, 217).trim()}...` : cleaned;
    if (!oneLine) {
      throw new Error('Commentary response empty after sanitization');
    }

    await Promise.all([
      Commentary.findOneAndUpdate(
        { ballId: ball._id },
        {
          $set: {
            text: oneLine,
            source: 'groq',
            modelName: result.model,
            status: 'completed',
            generatedAt: new Date(),
          },
          $unset: { errorMessage: '' },
        },
      ),
      Ball.findByIdAndUpdate(ball._id, {
        $set: {
          commentary: oneLine,
          commentarySource: 'groq',
        },
      }),
    ]);

    broadcastRoomEvent(ball.matchId.toString(), {
      type: 'commentary',
      matchId: ball.matchId.toString(),
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      text: oneLine,
      source: 'groq',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn('Falling back to template commentary', {
      event: 'groq_commentary_fallback',
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      trigger: trigger.reason,
      error: msg.slice(0, 240),
    });

    await Commentary.findOneAndUpdate(
      { ballId: ball._id },
      {
        $set: {
          text: ball.commentary,
          source: 'template',
          status: 'fallback',
          errorMessage: msg.slice(0, 240),
        },
      },
    ).catch(() => {});
  }
}

export function enqueueBallCommentary(ball: IBall, context: CommentaryContext): void {
  // Explicitly decouple from scoring / persistence / WS broadcast path.
  setImmediate(() => {
    void generateBallCommentaryAsync(ball, context);
  });
}
