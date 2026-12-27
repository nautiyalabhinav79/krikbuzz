import { getEnv } from '../config/env.js';
import { type IMatch, Match, toMatchDTO } from '../models/Match.js';
import { logger } from '../utils/logger.js';
import { broadcastRoomEvent } from '../ws/wsServer.js';
import { resolveMatchOrThrow } from './matchLookup.service.js';
import { recordDelivery, type RecordDeliveryInput } from './scoring.service.js';

export const DEMO_MATCH_SLUG = 'demo';

const DEMO_BATTERS_T1 = [
  'Rohit Sharma',
  'Yashasvi Jaiswal',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Rishabh Pant',
  'Hardik Pandya',
  'Ravindra Jadeja',
  'Axar Patel',
  'Kuldeep Yadav',
  'Jasprit Bumrah',
  'Arshdeep Singh',
];

const DEMO_BATTERS_T2 = [
  'Travis Head',
  'David Warner',
  'Mitchell Marsh',
  'Steven Smith',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Matthew Wade',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
  'Josh Hazlewood',
];

const DEMO_BOWLERS_T1 = [
  'Jasprit Bumrah',
  'Arshdeep Singh',
  'Hardik Pandya',
  'Kuldeep Yadav',
  'Axar Patel',
];

const DEMO_BOWLERS_T2 = [
  'Mitchell Starc',
  'Pat Cummins',
  'Josh Hazlewood',
  'Adam Zampa',
  'Glenn Maxwell',
];

function createEmptyDemoInnings(teamName: string) {
  return {
    teamName,
    score: 0,
    wickets: 0,
    legalBalls: 0,
    runRate: 0,
    batters: [],
    bowlers: [],
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
    fallOfWickets: [],
    partnerships: [],
    recentBalls: [],
    overHistory: [],
  };
}

export async function ensureDemoMatch(): Promise<IMatch> {
  const existing = await Match.findOne({ slug: DEMO_MATCH_SLUG }).exec();
  if (existing) return existing;

  const created = await Match.create({
    slug: DEMO_MATCH_SLUG,
    title: 'LIVE DEMO T20 • Krikbuzz Premier Clash',
    format: 'T20',
    maxOversPerInnings: 20,
    status: 'live',
    series: 'Krikbuzz Always-Live Demo Series',
    venue: 'Krikbuzz Virtual Stadium, Melbourne',
    team1: { name: 'India', shortName: 'IND', flag: '🇮🇳', color: '#008080' },
    team2: { name: 'Australia', shortName: 'AUS', flag: '🇦🇺', color: '#FFD700' },
    toss: 'India won the toss and elected to bat first.',
    currentInnings: 1,
    lastSeq: 0,
    simulatorRunning: false,
    demoCycle: 1,
    innings1: createEmptyDemoInnings('India'),
    innings2: createEmptyDemoInnings('Australia'),
    winProbability: { team1: 50, team2: 50 },
    summary: 'Always-live demo match ready. Simulator emits a delivery every ~2.5 seconds.',
    aiInsight: 'Automated demo stream initialized. Connect via WebSocket /ws?matchId=demo&since=0.',
    startedAt: new Date(),
  });
  logger.info('Created demo match', { slug: DEMO_MATCH_SLUG, id: created._id.toString() });
  return created;
}

function pickRandomOutcome(): Pick<
  RecordDeliveryInput,
  'runs' | 'extrasType' | 'extrasRuns' | 'isWicket' | 'wicketType'
> {
  const r = Math.random();
  if (r < 0.28) return { runs: 0, extrasType: 'none', extrasRuns: 0, isWicket: false };
  if (r < 0.56) return { runs: 1, extrasType: 'none', extrasRuns: 0, isWicket: false };
  if (r < 0.68) return { runs: 2, extrasType: 'none', extrasRuns: 0, isWicket: false };
  if (r < 0.80) return { runs: 4, extrasType: 'none', extrasRuns: 0, isWicket: false };
  if (r < 0.86) return { runs: 6, extrasType: 'none', extrasRuns: 0, isWicket: false };
  if (r < 0.90) return { runs: 0, extrasType: 'wide', extrasRuns: 1, isWicket: false };
  if (r < 0.93) return { runs: 1, extrasType: 'no_ball', extrasRuns: 1, isWicket: false };
  if (r < 0.95) return { runs: 1, extrasType: 'leg_bye', extrasRuns: 1, isWicket: false };
  if (r < 0.96) return { runs: 1, extrasType: 'bye', extrasRuns: 1, isWicket: false };
  const wicketTypes = ['caught', 'bowled', 'lbw', 'caught behind'];
  return {
    runs: 0,
    extrasType: 'none',
    extrasRuns: 0,
    isWicket: true,
    wicketType: wicketTypes[Math.floor(Math.random() * wicketTypes.length)],
  };
}

function selectActivePlayers(match: IMatch) {
  const isInn1 = match.currentInnings === 1;
  const inn = isInn1 ? match.innings1 : match.innings2;
  const lineup = isInn1 ? DEMO_BATTERS_T1 : DEMO_BATTERS_T2;
  const bowlers = isInn1 ? DEMO_BOWLERS_T2 : DEMO_BOWLERS_T1;

  const activeBatters = inn.batters.filter((b) => !b.isOut);
  const batter = activeBatters[0]?.name ?? lineup[Math.min(inn.wickets, lineup.length - 1)];
  const nonStriker =
    activeBatters[1]?.name ?? lineup[Math.min(inn.wickets + 1, lineup.length - 1)];
  const nextBatter = lineup[Math.min(inn.wickets + 2, lineup.length - 1)];
  const overIdx = Math.floor(inn.legalBalls / 6);
  const bowler = bowlers[overIdx % bowlers.length];

  return { batter, nonStriker, nextBatter, bowler };
}

/**
 * Resets a match's scorecard for a fresh always-live demo cycle WITHOUT
 * resetting `lastSeq`, preserving strictly increasing sequence numbers and
 * preventing duplicate replay events.
 */
export async function resetMatchScorecardPreservingSeq(idOrSlug: string) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const updated = await Match.findByIdAndUpdate(
    match._id,
    {
      $inc: { demoCycle: 1 },
      $unset: { inningsSummaries: '' },
      $set: {
        status: 'live',
        currentInnings: 1,
        innings1: createEmptyDemoInnings(match.team1.name),
        innings2: createEmptyDemoInnings(match.team2.name),
        winProbability: { team1: 50, team2: 50 },
        summary: `New demo cycle started (${match.team1.name} batting first).`,
        startedAt: new Date(),
      },
    },
    { returnDocument: 'after' },
  ).exec();

  if (!updated) throw new Error('Failed to reset match');
  const dto = toMatchDTO(updated);
  broadcastRoomEvent(updated._id.toString(), {
    type: 'match_reset',
    matchId: updated._id.toString(),
    matchSlug: updated.slug,
    demoCycle: updated.demoCycle ?? 1,
    match: dto as unknown as Record<string, unknown>,
  });
  return dto;
}

const activeTimers = new Map<string, NodeJS.Timeout>();
const tickingMatches = new Set<string>();

async function runSingleTick(idOrSlug: string): Promise<void> {
  if (tickingMatches.has(idOrSlug)) return;
  tickingMatches.add(idOrSlug);
  try {
    const match = await resolveMatchOrThrow(idOrSlug);
    if (match.status === 'completed') {
      if (match.slug === DEMO_MATCH_SLUG) {
        await resetMatchScorecardPreservingSeq(match.slug);
        logger.info('Demo match looped to new cycle', { slug: match.slug, lastSeq: match.lastSeq });
      } else {
        stopSimulator(match.slug);
      }
      return;
    }

    const players = selectActivePlayers(match);
    const outcome = pickRandomOutcome();
    await recordDelivery(match.slug, {
      batter: players.batter,
      nonStriker: players.nonStriker,
      bowler: players.bowler,
      nextBatter: outcome.isWicket ? players.nextBatter : undefined,
      ...outcome,
    });
  } catch (err) {
    logger.warn('Simulator tick failed', {
      matchSlug: idOrSlug,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    tickingMatches.delete(idOrSlug);
  }
}

export async function startSimulator(
  idOrSlug: string,
  intervalMs?: number,
): Promise<{ running: boolean; matchSlug: string; intervalMs: number; alreadyRunning: boolean }> {
  const match = await resolveMatchOrThrow(idOrSlug);
  const key = match.slug;
  const effectiveInterval = Math.min(3000, Math.max(500, intervalMs ?? getEnv().SIMULATOR_INTERVAL_MS));

  if (activeTimers.has(key)) {
    return {
      running: true,
      matchSlug: key,
      intervalMs: effectiveInterval,
      alreadyRunning: true,
    };
  }

  await Match.findByIdAndUpdate(match._id, { $set: { simulatorRunning: true } }).exec();

  const timer = setInterval(() => {
    void runSingleTick(key);
  }, effectiveInterval);
  timer.unref();
  activeTimers.set(key, timer);

  logger.info('Simulator started', { matchSlug: key, intervalMs: effectiveInterval });
  return {
    running: true,
    matchSlug: key,
    intervalMs: effectiveInterval,
    alreadyRunning: false,
  };
}

export function stopSimulator(matchSlug: string): { running: boolean; matchSlug: string; wasRunning: boolean } {
  const timer = activeTimers.get(matchSlug);
  if (timer) {
    clearInterval(timer);
    activeTimers.delete(matchSlug);
    void Match.findOneAndUpdate({ slug: matchSlug }, { $set: { simulatorRunning: false } }).exec().catch(() => {});
    logger.info('Simulator stopped', { matchSlug });
    return { running: false, matchSlug, wasRunning: true };
  }
  return { running: false, matchSlug, wasRunning: false };
}

export function stopAllSimulators(): void {
  for (const [slug, timer] of activeTimers.entries()) {
    clearInterval(timer);
    activeTimers.delete(slug);
  }
}

export function isSimulatorRunning(matchSlug: string): boolean {
  return activeTimers.has(matchSlug);
}

export async function stepSimulator(
  idOrSlug: string,
  override?: Partial<RecordDeliveryInput>,
  adminUserId?: string,
) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const players = selectActivePlayers(match);
  const baseOutcome =
    override &&
    (override.runs !== undefined ||
      override.extrasType !== undefined ||
      override.isWicket !== undefined)
      ? {
          runs: override.runs ?? 0,
          extrasType: override.extrasType ?? 'none',
          extrasRuns: override.extrasRuns ?? 0,
          isWicket: Boolean(override.isWicket),
          wicketType: override.wicketType,
        }
      : pickRandomOutcome();

  return recordDelivery(match.slug, {
    batter: override?.batter ?? players.batter,
    nonStriker: override?.nonStriker ?? players.nonStriker,
    bowler: override?.bowler ?? players.bowler,
    nextBatter: override?.nextBatter ?? (baseOutcome.isWicket ? players.nextBatter : undefined),
    ...baseOutcome,
    idempotencyKey: override?.idempotencyKey,
    recordedBy: adminUserId,
  });
}
