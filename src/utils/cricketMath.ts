export interface OverCalcResult {
  legalBalls: number;
  runRate: number;
  ballsRemaining: number;
  runsRequired: number;
  requiredRunRate: number;
}

export function calculateCricketStats(
  score: number,
  wickets: number,
  overs: number, // e.g. 15.2
  target?: number,
  totalMatchOvers: number = 20
): OverCalcResult {
  const completedOvers = Math.floor(overs);
  const extraBalls = Math.round((overs % 1) * 10);
  const legalBalls = completedOvers * 6 + extraBalls;

  const totalMatchBalls = totalMatchOvers * 6;
  const ballsRemaining = Math.max(0, totalMatchBalls - legalBalls);

  // Current Run Rate = (score / legalBalls) * 6
  let runRate = legalBalls > 0 ? Number(((score / legalBalls) * 6).toFixed(2)) : 0;

  let runsRequired = target ? Math.max(0, target - score) : 0;

  // Required Run Rate = (runsRequired / ballsRemaining) * 6
  let requiredRunRate = 0;
  if (target !== undefined) {
    if (ballsRemaining > 0 && runsRequired > 0) {
      requiredRunRate = Number(((runsRequired / ballsRemaining) * 6).toFixed(2));
    } else if (runsRequired <= 0) {
      requiredRunRate = 0;
    } else {
      requiredRunRate = 99.99;
    }
  }

  return {
    legalBalls,
    runRate,
    ballsRemaining,
    runsRequired,
    requiredRunRate,
  };
}

export function validateWinProbability(team1Prob: number, team2Prob: number): { team1: number; team2: number } {
  const t1 = Math.max(0, Math.min(100, Math.round(team1Prob)));
  const t2 = 100 - t1;
  return { team1: t1, team2: t2 };
}

// Comprehensive Cricket Data Consistency Validator with strict partnership legal balls assertion
export function validateInningsData(innings: {
  teamName: string;
  score: number;
  batters: Array<{ name: string; runs?: number; balls?: number }>;
  extras: { wides: number; noBalls: number; byes: number; legByes: number; total: number };
  overs: number;
  bowlers: Array<{ name: string; overs?: number; runsConceded?: number }>;
  partnerships: Array<{ runs: number; balls: number; batter1: string; batter2: string }>;
}): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];

  // 1. Batter runs + extras = total score validation
  const totalBatterRuns = innings.batters.reduce((acc, b) => acc + (b.runs || 0), 0);
  const calculatedTotal = totalBatterRuns + innings.extras.total;
  if (calculatedTotal !== innings.score) {
    errors.push(`[${innings.teamName}] Batter runs (${totalBatterRuns}) + extras (${innings.extras.total}) = ${calculatedTotal} does not match innings score (${innings.score})`);
  }

  // 2. Bowler conceded runs validation
  const totalBowlerRuns = innings.bowlers.reduce((acc, bw) => acc + (bw.runsConceded || 0), 0);
  const expectedBowlerRuns = totalBatterRuns + innings.extras.wides + innings.extras.noBalls;
  if (totalBowlerRuns > 0 && totalBowlerRuns !== expectedBowlerRuns) {
    errors.push(`[${innings.teamName}] Total bowler runs conceded (${totalBowlerRuns}) does not equal batter runs (${totalBatterRuns}) + wides (${innings.extras.wides}) + no-balls (${innings.extras.noBalls}) = ${expectedBowlerRuns}`);
  }

  // 3. Legal balls calculation & Partnership balls sum assertion
  const completedOvers = Math.floor(innings.overs);
  const extraBalls = Math.round((innings.overs % 1) * 10);
  const legalBalls = completedOvers * 6 + extraBalls;

  const totalPartnershipBalls = innings.partnerships.reduce((acc, p) => acc + p.balls, 0);
  if (innings.partnerships.length > 0 && totalPartnershipBalls !== legalBalls) {
    errors.push(`[ASSERTION ERROR - ${innings.teamName}] Total partnership legal balls (${totalPartnershipBalls}) does NOT equal innings legal balls (${legalBalls})`);
  }

  // 4. Partnership runs sum
  const totalPartnershipRuns = innings.partnerships.reduce((acc, p) => acc + p.runs, 0);
  if (innings.partnerships.length > 0 && totalPartnershipRuns !== innings.score) {
    errors.push(`[${innings.teamName}] Total partnership runs (${totalPartnershipRuns}) does not equal innings score (${innings.score})`);
  }

  if (errors.length > 0) {
    console.error('CRICKET DATA CONSISTENCY AUDIT FAILED:', errors);
  } else {
    console.log(`[Cricket Audit] Innings data for ${innings.teamName} validated successfully: ${legalBalls} legal balls, ${innings.score} runs.`);
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
