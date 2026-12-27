import { z } from 'zod';
import { type IInnings, Match } from '../models/Match.js';
import { logger } from '../utils/logger.js';
import { broadcastRoomEvent } from '../ws/wsServer.js';
import { legalBallsToOversDisplay } from '../services/cricketMath.service.js';
import { generateWithGroq, isGroqConfigured } from './groqClient.js';

const highlightsSchema = z.object({
  highlights: z.array(z.string().trim().min(5).max(160)).min(1).max(3),
});

export function buildFallbackInningsHighlights(
  innings: IInnings,
  inningsNum: 1 | 2,
): string[] {
  const overs = legalBallsToOversDisplay(innings.legalBalls);
  const topBatter = [...innings.batters].sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0))[0];
  const bestBowler = [...innings.bowlers].sort(
    (a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.economy ?? 99) - (b.economy ?? 99),
  )[0];
  const bestPartnership = [...innings.partnerships].sort((a, b) => b.runs - a.runs)[0];

  const lines: string[] = [
    `Innings ${inningsNum} total: ${innings.teamName} finished on ${innings.score}/${innings.wickets} in ${overs} overs (RR ${innings.runRate}).`,
  ];
  if (topBatter) {
    lines.push(
      `Top scorer: ${topBatter.name} made ${topBatter.runs ?? 0} off ${topBatter.balls ?? 0} balls (SR ${topBatter.strikeRate ?? 0}).`,
    );
  }
  if (bestBowler) {
    lines.push(
      `Pick of the bowlers: ${bestBowler.name} took ${bestBowler.wickets ?? 0}/${bestBowler.runsConceded ?? 0} in ${bestBowler.overs ?? 0} overs (Econ ${bestBowler.economy ?? 0}).`,
    );
  } else if (bestPartnership) {
    lines.push(
      `Best stand: ${bestPartnership.batter1} & ${bestPartnership.batter2} added ${bestPartnership.runs} runs (${bestPartnership.balls} balls).`,
    );
  }
  return lines.slice(0, 3);
}

/**
 * Generates an AI innings summary with 3 grounded highlights ONCE when an innings ends.
 * Runs asynchronously; never blocks scoring, persistence, or WebSocket broadcast.
 */
export async function generateInningsSummaryAsync(params: {
  matchId: string;
  matchSlug: string;
  matchTitle: string;
  inningsNum: 1 | 2;
  innings: IInnings;
}): Promise<void> {
  const { matchId, matchSlug, matchTitle, inningsNum, innings } = params;
  let highlights = buildFallbackInningsHighlights(innings, inningsNum);
  let source: 'groq' | 'fallback' = 'fallback';

  if (isGroqConfigured()) {
    const context = {
      matchTitle,
      innings: inningsNum,
      teamName: innings.teamName,
      score: innings.score,
      wickets: innings.wickets,
      overs: legalBallsToOversDisplay(innings.legalBalls),
      runRate: innings.runRate,
      extras: innings.extras.total,
      topBatters: [...innings.batters]
        .sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0))
        .slice(0, 3)
        .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, sr: b.strikeRate })),
      topBowlers: [...innings.bowlers]
        .sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.economy ?? 99) - (b.economy ?? 99))
        .slice(0, 3)
        .map((bw) => ({ name: bw.name, wickets: bw.wickets, runs: bw.runsConceded, overs: bw.overs, econ: bw.economy })),
    };

    try {
      const result = await generateWithGroq({
        systemInstruction:
          'You summarize completed cricket innings strictly from provided JSON. Never invent stats. Return JSON only: {"highlights":["...","...","..."]}.',
        prompt: `Summarize this completed innings into EXACTLY 3 concise highlight lines (max 20 words each).\nDATA: ${JSON.stringify(context)}`,
        jsonMode: true,
        temperature: 0.3,
        maxTokens: 200,
        maxRetries: 1,
        purpose: 'commentary',
        dedupKey: `innings_summary:${matchId}:${inningsNum}:${innings.score}`,
      });
      const parsed = highlightsSchema.safeParse(JSON.parse(result.text));
      if (parsed.success) {
        highlights = parsed.data.highlights;
        source = 'groq';
      }
    } catch (err) {
      logger.warn('Groq innings summary failed; using deterministic highlights', {
        event: 'groq_innings_summary_fallback',
        matchSlug,
        inningsNum,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const field = inningsNum === 1 ? 'inningsSummaries.innings1' : 'inningsSummaries.innings2';
  await Match.findByIdAndUpdate(matchId, { $set: { [field]: highlights } }).catch((err) => {
    logger.warn('Failed to persist innings summary', {
      matchSlug,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  broadcastRoomEvent(matchId, {
    type: 'innings_summary',
    matchId,
    matchSlug,
    innings: inningsNum,
    highlights,
    source,
  });
}

export function enqueueInningsSummary(params: {
  matchId: string;
  matchSlug: string;
  matchTitle: string;
  inningsNum: 1 | 2;
  innings: IInnings;
}): void {
  setImmediate(() => {
    void generateInningsSummaryAsync(params);
  });
}
