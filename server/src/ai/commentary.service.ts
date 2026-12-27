import { Ball, type IBall } from '../models/Ball.js';
import { Commentary } from '../models/Commentary.js';
import { logger } from '../utils/logger.js';
import { broadcastRoomEvent } from '../ws/wsServer.js';
import { generateWithGemini, isGeminiConfigured } from './geminiClient.js';

export interface CommentaryContext {
  matchTitle: string;
  battingTeam: string;
  bowlingTeam: string;
  score: number;
  wickets: number;
  oversDisplay: string;
  target?: number;
  requiredRunRate?: number;
}

/**
 * Generates ONE concise cricket commentary line asynchronously.
 * Never throws or blocks scoring/persistence/WebSocket broadcast.
 */
export async function generateBallCommentaryAsync(
  ball: IBall,
  context: CommentaryContext,
): Promise<void> {
  if (!isGeminiConfigured()) {
    await Commentary.findOneAndUpdate(
      { ballId: ball._id },
      {
        $set: {
          text: ball.commentary,
          source: 'template',
          status: 'fallback',
          errorMessage: 'GEMINI_API_KEY not configured',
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

  const prompt = [
    `Match: ${context.matchTitle}. ${context.battingTeam} vs ${context.bowlingTeam}.`,
    `Score after delivery: ${context.score}/${context.wickets} (${context.oversDisplay} ov). ${chaseInfo}`,
    `Delivery ${ball.over}.${ball.ball}: ${ball.bowler} to ${ball.batter}.`,
    `Bat runs: ${ball.runs}, Extras: ${extrasText}, Total runs on ball: ${ball.totalRuns}, ${wicketText}.`,
    'Write EXACTLY one punchy, broadcast-style cricket commentary line (max 24 words).',
    'Do not invent statistics or players not mentioned above. No quotes, no markdown.',
  ].join('\n');

  try {
    const result = await generateWithGemini({
      systemInstruction:
        'You are a concise live cricket commentator. Output exactly one plain-text sentence grounded strictly in the delivery provided.',
      prompt,
      temperature: 0.5,
      maxOutputTokens: 80,
      maxRetries: 1,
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
            source: 'gemini',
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
          commentarySource: 'gemini',
        },
      }),
    ]);

    broadcastRoomEvent(ball.matchId.toString(), {
      type: 'commentary',
      matchId: ball.matchId.toString(),
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      text: oneLine,
      source: 'gemini',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn('Falling back to template commentary', {
      matchSlug: ball.matchSlug,
      seq: ball.seq,
      error: msg,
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
