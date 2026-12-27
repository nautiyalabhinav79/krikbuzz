import type { ExtrasType } from '../models/Ball.js';
import type { IInnings, IPlayerStat, IWinProbability } from '../models/Match.js';
import type { PredictionResultType, RunBucket } from '../models/Prediction.js';

export function calculateRunRate(score: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((score / legalBalls) * 6).toFixed(2));
}

export function calculateRequiredRunRate(
  target: number | undefined,
  score: number,
  legalBalls: number,
  maxOversPerInnings: number | null,
): number | undefined {
  if (target === undefined) return undefined;
  const runsRequired = Math.max(0, target - score);
  if (runsRequired <= 0) return 0;
  if (maxOversPerInnings === null) return undefined;
  const ballsRemaining = Math.max(0, maxOversPerInnings * 6 - legalBalls);
  if (ballsRemaining <= 0) return 99.99;
  return Number(((runsRequired / ballsRemaining) * 6).toFixed(2));
}

export function legalBallsToOvers(legalBalls: number): number {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return Number(`${completedOvers}.${balls}`);
}

export function legalBallsToOversDisplay(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return balls === 0 ? `${completedOvers}` : `${completedOvers}.${balls}`;
}

export function calculateWinProbability(
  currentInnings: 1 | 2,
  innings: IInnings,
  maxOversPerInnings: number | null,
): IWinProbability {
  const totalBalls = (maxOversPerInnings ?? 20) * 6;
  const wicketsInHand = Math.max(0, 10 - innings.wickets);

  if (currentInnings === 1) {
    const parRate = maxOversPerInnings === 50 ? 6.0 : 8.5;
    const rateDelta = innings.legalBalls >= 12 ? innings.runRate - parRate : 0;
    const wicketBonus = (wicketsInHand - 6) * 2.5;
    const t1 = Math.max(15, Math.min(85, Math.round(50 + rateDelta * 5 + wicketBonus)));
    return { team1: t1, team2: 100 - t1 };
  }

  // 2nd innings chase
  const target = innings.target ?? innings.score + 1;
  const runsNeeded = target - innings.score;
  if (runsNeeded <= 0) return { team1: 0, team2: 100 };
  const ballsLeft = Math.max(0, totalBalls - innings.legalBalls);
  if (ballsLeft <= 0 || innings.wickets >= 10) return { team1: 100, team2: 0 };

  const rrr = (runsNeeded / ballsLeft) * 6;
  const parRrr = maxOversPerInnings === 50 ? 6.2 : 9.0;
  const pressure = (rrr - parRrr) * 6.5 - (wicketsInHand - 5) * 4.5;
  const t2 = Math.max(5, Math.min(95, Math.round(50 - pressure)));
  return { team1: 100 - t2, team2: t2 };
}

export function getBucketForRuns(runs: number): RunBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

const BUCKET_INDEX: Record<RunBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

/**
 * Exact bucket match: 10 pts
 * Adjacent bucket match: 3 pts
 * Otherwise: 0 pts
 */
export function evaluatePrediction(
  predicted: RunBucket,
  actualRuns: number,
): { actualBucket: RunBucket; resultType: PredictionResultType; pointsEarned: number } {
  const actualBucket = getBucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actualBucket]);
  if (diff === 0) {
    return { actualBucket, resultType: 'exact', pointsEarned: 10 };
  }
  if (diff === 1) {
    return { actualBucket, resultType: 'adjacent', pointsEarned: 3 };
  }
  return { actualBucket, resultType: 'incorrect', pointsEarned: 0 };
}

export interface DeliveryOutcomeInput {
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extrasType: ExtrasType;
  extrasRuns: number;
  isWicket: boolean;
  wicketType?: string;
  dismissedBatter?: string;
  fielder?: string;
  nextBatter?: string;
}

export function isLegalDeliveryType(extrasType: ExtrasType): boolean {
  return extrasType !== 'wide' && extrasType !== 'no_ball';
}

export function buildTemplateCommentary(params: {
  over: number;
  ball: number;
  bowler: string;
  batter: string;
  runsBat: number;
  extrasType: ExtrasType;
  extrasRuns: number;
  isWicket: boolean;
  wicketType?: string;
}): string {
  const { bowler, batter, runsBat, extrasType, extrasRuns, isWicket, wicketType } = params;
  if (isWicket) {
    const how = wicketType ? ` (${wicketType})` : '';
    return `WICKET! ${bowler} removes ${batter}${how}. Huge moment in the match!`;
  }
  if (extrasType === 'wide') {
    return `Wide ball from ${bowler}. ${extrasRuns} extra run(s) added.`;
  }
  if (extrasType === 'no_ball') {
    return runsBat > 0
      ? `NO BALL! ${bowler} oversteps and ${batter} puts it away for ${runsBat}.`
      : `NO BALL! ${bowler} oversteps; free hit coming up.`;
  }
  if (extrasType === 'bye') {
    return `${extrasRuns} bye(s) taken as the batters sneak through off ${bowler}.`;
  }
  if (extrasType === 'leg_bye') {
    return `${extrasRuns} leg bye(s) off the pads against ${bowler}.`;
  }
  if (runsBat === 6) {
    return `SIX! ${batter} launches ${bowler} deep into the stands!`;
  }
  if (runsBat === 4) {
    return `FOUR! Cracking shot by ${batter} off ${bowler} to the fence.`;
  }
  if (runsBat === 0) {
    return `Dot ball. Tight line from ${bowler} to ${batter}.`;
  }
  return `${batter} picks up ${runsBat} run${runsBat === 1 ? '' : 's'} off ${bowler}.`;
}

function findOrCreateBatter(batters: IPlayerStat[], name: string): IPlayerStat {
  let batter = batters.find((b) => b.name === name);
  if (!batter) {
    batter = {
      id: `bat-${batters.length + 1}`,
      name,
      role: 'batter',
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      isOut: false,
    };
    batters.push(batter);
  }
  return batter;
}

function findOrCreateBowler(bowlers: IPlayerStat[], name: string): IPlayerStat {
  let bowler = bowlers.find((bw) => bw.name === name);
  if (!bowler) {
    bowler = {
      id: `bw-${bowlers.length + 1}`,
      name,
      role: 'bowler',
      overs: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      economy: 0,
    };
    bowlers.push(bowler);
  }
  return bowler;
}

export interface AppliedInningsResult {
  updatedInnings: IInnings;
  over: number;
  overNumber: number;
  ball: number;
  isLegalDelivery: boolean;
  totalRuns: number;
  isBoundary: boolean;
  isSix: boolean;
  overCompleted: boolean;
  completedOverNumber?: number;
  inningsCompleted: boolean;
  commentary: string;
}

export function applyDeliveryToInnings(
  inn: IInnings,
  input: DeliveryOutcomeInput,
  maxOversPerInnings: number | null,
): AppliedInningsResult {
  const isLegalDelivery = isLegalDeliveryType(input.extrasType);
  const totalRuns = input.runsBat + input.extrasRuns;
  const isSix = input.runsBat === 6 && input.extrasType !== 'wide';
  const isBoundary = input.runsBat === 4 && input.extrasType !== 'wide';

  // Snapshot position BEFORE legal ball increments
  const currentOver = Math.floor(inn.legalBalls / 6);
  const currentBallsInOver = inn.legalBalls % 6;
  const overNumber = currentOver + 1;

  // Ball label inside the over: legal deliveries are 1..6; wides/no-balls display current ball index (min 1)
  const legalBallsAfter = isLegalDelivery ? inn.legalBalls + 1 : inn.legalBalls;
  const ball = isLegalDelivery ? currentBallsInOver + 1 : Math.max(1, currentBallsInOver + 1);
  const overCompleted = isLegalDelivery && legalBallsAfter % 6 === 0;

  // Convert Mongoose subdocuments to plain objects before cloning/mutating
  const toPlain = <T,>(item: T): T =>
    item && typeof item === 'object' && 'toObject' in item && typeof (item as { toObject: () => T }).toObject === 'function'
      ? (item as { toObject: () => T }).toObject()
      : { ...item };

  const batters: IPlayerStat[] = inn.batters.map(toPlain);
  const bowlers: IPlayerStat[] = inn.bowlers.map(toPlain);
  const extras = {
    wides: inn.extras?.wides ?? 0,
    noBalls: inn.extras?.noBalls ?? 0,
    byes: inn.extras?.byes ?? 0,
    legByes: inn.extras?.legByes ?? 0,
    total: inn.extras?.total ?? 0,
  };
  const fallOfWickets = inn.fallOfWickets.map(toPlain);
  const partnerships = inn.partnerships.map(toPlain);
  const overHistory = inn.overHistory.map(toPlain);

  // Update extras breakdown
  if (input.extrasType === 'wide') {
    extras.wides += input.extrasRuns;
  } else if (input.extrasType === 'no_ball') {
    // Only the no-ball penalty is counted in extras.noBalls (bat runs go to batter)
    extras.noBalls += input.extrasRuns;
  } else if (input.extrasType === 'bye') {
    extras.byes += input.extrasRuns;
  } else if (input.extrasType === 'leg_bye') {
    extras.legByes += input.extrasRuns;
  }
  extras.total = extras.wides + extras.noBalls + extras.byes + extras.legByes;

  // Update score & wickets
  const newScore = inn.score + totalRuns;
  const newWickets = input.isWicket ? Math.min(10, inn.wickets + 1) : inn.wickets;

  // Update batter stats
  const batter = findOrCreateBatter(batters, input.batter);
  if (input.extrasType !== 'wide') {
    // In cricket, balls faced increments on legal balls and no-balls, NOT on wides.
    batter.balls = (batter.balls ?? 0) + 1;
    if (input.extrasType === 'none' || input.extrasType === 'no_ball') {
      batter.runs = (batter.runs ?? 0) + input.runsBat;
      if (isBoundary) batter.fours = (batter.fours ?? 0) + 1;
      if (isSix) batter.sixes = (batter.sixes ?? 0) + 1;
    }
    batter.strikeRate =
      (batter.balls ?? 0) > 0
        ? Number((((batter.runs ?? 0) / (batter.balls ?? 1)) * 100).toFixed(1))
        : 0;
  }

  if (input.isWicket) {
    const outName = input.dismissedBatter ?? input.batter;
    const outBatter = findOrCreateBatter(batters, outName);
    outBatter.isOut = true;
    outBatter.outDescription = input.wicketType
      ? `${input.wicketType} b ${input.bowler}`
      : `b ${input.bowler}`;
    fallOfWickets.push({
      wicketNumber: newWickets,
      score: newScore,
      over: legalBallsToOvers(legalBallsAfter),
      batterName: outName,
    });
  }

  // Update bowler stats (bowler concedes bat runs + wides + no-balls; NOT byes/leg-byes)
  const bowler = findOrCreateBowler(bowlers, input.bowler);
  const bowlerRunsConcededAdd =
    input.extrasType === 'bye' || input.extrasType === 'leg_bye' ? 0 : totalRuns;
  const prevBowlerBalls =
    Math.floor(bowler.overs ?? 0) * 6 + Math.round(((bowler.overs ?? 0) % 1) * 10);
  const newBowlerBalls = isLegalDelivery ? prevBowlerBalls + 1 : prevBowlerBalls;
  bowler.overs = legalBallsToOvers(newBowlerBalls);
  bowler.runsConceded = (bowler.runsConceded ?? 0) + bowlerRunsConcededAdd;
  if (input.isWicket && input.wicketType !== 'run out') {
    bowler.wickets = (bowler.wickets ?? 0) + 1;
  }
  bowler.economy = calculateRunRate(bowler.runsConceded ?? 0, newBowlerBalls);

  // Update partnerships (always matches team score & legal balls)
  if (partnerships.length === 0) {
    partnerships.push({
      wicket: 1,
      batter1: input.batter,
      batter2: input.nonStriker,
      runs: totalRuns,
      balls: isLegalDelivery ? 1 : 0,
    });
  } else {
    const curr = partnerships[partnerships.length - 1];
    curr.runs += totalRuns;
    if (isLegalDelivery) curr.balls += 1;
  }

  if (input.isWicket && newWickets < 10 && input.nextBatter) {
    partnerships.push({
      wicket: newWickets + 1,
      batter1: input.nonStriker,
      batter2: input.nextBatter,
      runs: 0,
      balls: 0,
    });
  }

  // Update overHistory on completed legal over
  if (overCompleted) {
    const existingOverIdx = overHistory.findIndex((o) => o.over === overNumber);
    const prevTeamTotal = overHistory.length > 0 ? overHistory[overHistory.length - 1].teamTotal : 0;
    const overRuns = newScore - prevTeamTotal;
    const overWickets = fallOfWickets.filter(
      (f) => Math.floor((Math.floor(f.over) * 6 + Math.round((f.over % 1) * 10) - 1) / 6) + 1 === overNumber,
    ).length;

    const entry = {
      over: overNumber,
      runs: Math.max(0, overRuns),
      wickets: overWickets,
      teamTotal: newScore,
    };
    if (existingOverIdx >= 0) {
      overHistory[existingOverIdx] = entry;
    } else {
      overHistory.push(entry);
    }
  }

  const commentary = buildTemplateCommentary({
    over: currentOver,
    ball,
    bowler: input.bowler,
    batter: input.batter,
    runsBat: input.runsBat,
    extrasType: input.extrasType,
    extrasRuns: input.extrasRuns,
    isWicket: input.isWicket,
    wicketType: input.wicketType,
  });

  const recentBalls = [
    {
      overNumber: currentOver,
      ballNumber: ball,
      bowler: input.bowler,
      batter: input.batter,
      runs: totalRuns,
      isWicket: input.isWicket,
      ...(input.wicketType ? { wicketType: input.wicketType } : {}),
      isBoundary,
      isSix,
      commentary,
    },
    ...inn.recentBalls.slice(0, 29).map(toPlain),
  ];

  const runRate = calculateRunRate(newScore, legalBallsAfter);
  const requiredRunRate = calculateRequiredRunRate(
    inn.target,
    newScore,
    legalBallsAfter,
    maxOversPerInnings,
  );

  const reachedTarget = inn.target !== undefined && newScore >= inn.target;
  const reachedOvers = maxOversPerInnings !== null && legalBallsAfter >= maxOversPerInnings * 6;
  const inningsCompleted = reachedTarget || reachedOvers || newWickets >= 10;

  return {
    updatedInnings: {
      teamName: inn.teamName,
      score: newScore,
      wickets: newWickets,
      legalBalls: legalBallsAfter,
      ...(inn.target !== undefined ? { target: inn.target } : {}),
      runRate,
      ...(requiredRunRate !== undefined ? { requiredRunRate } : {}),
      batters,
      bowlers,
      extras,
      fallOfWickets,
      partnerships,
      recentBalls,
      overHistory,
    },
    over: currentOver,
    overNumber,
    ball,
    isLegalDelivery,
    totalRuns,
    isBoundary,
    isSix,
    overCompleted,
    ...(overCompleted ? { completedOverNumber: overNumber } : {}),
    inningsCompleted,
    commentary,
  };
}
