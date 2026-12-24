import { Match, Prediction, ChatMessage, LeaderboardUser, AIQuestion } from '../types';
import { validateInningsData } from '../utils/cricketMath';

export const INITIAL_MATCHES: Match[] = [
  {
    id: 'match-1',
    title: '1st T20I • India tour of Australia',
    format: 'T20',
    status: 'live',
    series: 'Ind vs Aus T20I Series 2026',
    venue: 'Melbourne Cricket Ground (MCG), Australia',
    team1: { name: 'India', shortName: 'IND', flag: '🇮🇳', color: '#008080' },
    team2: { name: 'Australia', shortName: 'AUS', flag: '🇦🇺', color: '#FFD700' },
    toss: 'Australia won the toss and elected to field first.',
    currentInnings: 2,
    innings1: {
      teamName: 'India',
      score: 184,
      wickets: 5,
      overs: 20,
      runRate: 9.20,
      batters: [
        { id: 'b1', name: 'Rohit Sharma (c)', role: 'batter', runs: 45, balls: 30, fours: 5, sixes: 2, strikeRate: 150.0, isOut: true, outDescription: 'c Smith b Starc' },
        { id: 'b2', name: 'Yashasvi Jaiswal', role: 'batter', runs: 32, balls: 20, fours: 4, sixes: 1, strikeRate: 160.0, isOut: true, outDescription: 'lbw b Zampa' },
        { id: 'b3', name: 'Virat Kohli', role: 'batter', runs: 52, balls: 38, fours: 4, sixes: 1, strikeRate: 136.8, isOut: false },
        { id: 'b4', name: 'Suryakumar Yadav', role: 'batter', runs: 10, balls: 8, fours: 1, sixes: 0, strikeRate: 125.0, isOut: true, outDescription: 'c Maxwell b Cummins' },
        { id: 'b5', name: 'Hardik Pandya', role: 'batter', runs: 22, balls: 14, fours: 2, sixes: 1, strikeRate: 157.1, isOut: true, outDescription: 'c Head b Starc' },
        { id: 'b6', name: 'Rishabh Pant (wk)', role: 'batter', runs: 3, balls: 8, fours: 0, sixes: 0, strikeRate: 37.5, isOut: true, outDescription: 'c Marsh b Stoinis' },
        { id: 'b7', name: 'Ravindra Jadeja', role: 'all-rounder', runs: 2, balls: 2, fours: 0, sixes: 0, strikeRate: 100.0, isOut: false },
      ],
      bowlers: [
        { id: 'bw1', name: 'Mitchell Starc', role: 'bowler', overs: 4, maidens: 0, runsConceded: 30, wickets: 2, economy: 7.50 },
        { id: 'bw2', name: 'Pat Cummins', role: 'bowler', overs: 4, maidens: 0, runsConceded: 36, wickets: 1, economy: 9.00 },
        { id: 'bw3', name: 'Adam Zampa', role: 'bowler', overs: 4, maidens: 0, runsConceded: 26, wickets: 1, economy: 6.50 },
        { id: 'bw4', name: 'Glenn Maxwell', role: 'bowler', overs: 4, maidens: 0, runsConceded: 38, wickets: 0, economy: 9.50 },
        { id: 'bw5', name: 'Marcus Stoinis', role: 'bowler', overs: 4, maidens: 0, runsConceded: 44, wickets: 1, economy: 11.00 },
      ],
      extras: { wides: 6, noBalls: 2, byes: 2, legByes: 8, total: 18 },
      fallOfWickets: [
        { wicketNumber: 1, score: 27, over: 3.2, batterName: 'Yashasvi Jaiswal' },
        { wicketNumber: 2, score: 61, over: 6.1, batterName: 'Rohit Sharma' },
        { wicketNumber: 3, score: 92, over: 9.4, batterName: 'Suryakumar Yadav' },
        { wicketNumber: 4, score: 135, over: 13.2, batterName: 'Hardik Pandya' },
        { wicketNumber: 5, score: 173, over: 18.1, batterName: 'Rishabh Pant' },
      ],
      partnerships: [
        { wicket: 1, batter1: 'Rohit Sharma', batter2: 'Yashasvi Jaiswal', runs: 27, balls: 20 },
        { wicket: 2, batter1: 'Rohit Sharma', batter2: 'Virat Kohli', runs: 34, balls: 17 },
        { wicket: 3, batter1: 'Virat Kohli', batter2: 'Suryakumar Yadav', runs: 31, balls: 21 },
        { wicket: 4, batter1: 'Virat Kohli', batter2: 'Hardik Pandya', runs: 43, balls: 22 },
        { wicket: 5, batter1: 'Virat Kohli', batter2: 'Rishabh Pant', runs: 38, balls: 29 },
        { wicket: 6, batter1: 'Virat Kohli', batter2: 'Ravindra Jadeja', runs: 11, balls: 11 },
      ],
      recentBalls: [
        { overNumber: 20, ballNumber: 6, bowler: 'Starc', batter: 'Kohli', runs: 1, isWicket: false, isBoundary: false, isSix: false, commentary: 'Full toss on pads, worked away to deep square leg for single.' },
      ],
      overHistory: []
    },
    innings2: {
      teamName: 'Australia',
      score: 142,
      wickets: 3,
      overs: 15.2,
      target: 185,
      runRate: 9.26,
      requiredRunRate: 9.21,
      batters: [
        { id: 'ab1', name: 'Travis Head', role: 'batter', runs: 68, balls: 41, fours: 8, sixes: 3, strikeRate: 165.9, isOut: false },
        { id: 'ab2', name: 'David Warner', role: 'batter', runs: 22, balls: 18, fours: 3, sixes: 0, strikeRate: 122.2, isOut: true, outDescription: 'c Pant b Bumrah' },
        { id: 'ab3', name: 'Mitchell Marsh', role: 'batter', runs: 14, balls: 12, fours: 2, sixes: 0, strikeRate: 116.7, isOut: true, outDescription: 'b Kuldeep' },
        { id: 'ab4', name: 'Glenn Maxwell', role: 'batter', runs: 4, balls: 3, fours: 0, sixes: 0, strikeRate: 133.3, isOut: true, outDescription: 'c Rohit b Axar' },
        { id: 'ab5', name: 'Steven Smith', role: 'batter', runs: 28, balls: 18, fours: 3, sixes: 0, strikeRate: 155.6, isOut: false },
      ],
      bowlers: [
        { id: 'abw1', name: 'Jasprit Bumrah', role: 'bowler', overs: 3.2, maidens: 0, runsConceded: 25, wickets: 1, economy: 7.50 },
        { id: 'abw2', name: 'Arshdeep Singh', role: 'bowler', overs: 3.0, maidens: 0, runsConceded: 32, wickets: 0, economy: 10.67 },
        { id: 'abw3', name: 'Hardik Pandya', role: 'bowler', overs: 3.0, maidens: 0, runsConceded: 28, wickets: 0, economy: 9.33 },
        { id: 'abw4', name: 'Kuldeep Yadav', role: 'bowler', overs: 3.0, maidens: 0, runsConceded: 26, wickets: 1, economy: 8.67 },
        { id: 'abw5', name: 'Axar Patel', role: 'bowler', overs: 3.0, maidens: 0, runsConceded: 30, wickets: 1, economy: 10.00 },
      ],
      extras: { wides: 4, noBalls: 1, byes: 0, legByes: 1, total: 6 },
      fallOfWickets: [
        { wicketNumber: 1, score: 17, over: 1.4, batterName: 'David Warner' },
        { wicketNumber: 2, score: 76, over: 6.5, batterName: 'Mitchell Marsh' },
        { wicketNumber: 3, score: 138, over: 14.5, batterName: 'Glenn Maxwell' },
      ],
      partnerships: [
        { wicket: 1, batter1: 'Travis Head', batter2: 'David Warner', runs: 17, balls: 10 },
        { wicket: 2, batter1: 'Travis Head', batter2: 'Mitchell Marsh', runs: 59, balls: 31 },
        { wicket: 3, batter1: 'Travis Head', batter2: 'Glenn Maxwell', runs: 62, balls: 48 },
        { wicket: 4, batter1: 'Travis Head', batter2: 'Steven Smith', runs: 4, balls: 3 },
      ],
      recentBalls: [
        { overNumber: 15, ballNumber: 2, bowler: 'Bumrah', batter: 'Smith', runs: 2, isWicket: false, isBoundary: false, isSix: false, commentary: 'Pushed into the gap for a quick couple of runs.' },
        { overNumber: 15, ballNumber: 1, bowler: 'Bumrah', batter: 'Smith', runs: 1, isWicket: false, isBoundary: false, isSix: false, commentary: 'Good length ball on off stump, tapped toward point for single.' },
        { overNumber: 14, ballNumber: 6, bowler: 'Kuldeep', batter: 'Head', runs: 1, isWicket: false, isBoundary: false, isSix: false, commentary: 'Worked away to deep mid-wicket for single to end the over.' },
      ],
      overHistory: [
        { over: 1, runs: 10, wickets: 0, teamTotal: 10 },
        { over: 2, runs: 7, wickets: 1, teamTotal: 17 },
        { over: 3, runs: 14, wickets: 0, teamTotal: 31 },
        { over: 4, runs: 9, wickets: 0, teamTotal: 40 },
        { over: 5, runs: 12, wickets: 0, teamTotal: 52 },
        { over: 6, runs: 16, wickets: 0, teamTotal: 68 },
        { over: 7, runs: 8, wickets: 1, teamTotal: 76 },
        { over: 8, runs: 11, wickets: 0, teamTotal: 87 },
        { over: 9, runs: 7, wickets: 0, teamTotal: 94 },
        { over: 10, runs: 13, wickets: 0, teamTotal: 107 },
        { over: 11, runs: 9, wickets: 0, teamTotal: 116 },
        { over: 12, runs: 8, wickets: 0, teamTotal: 124 },
        { over: 13, runs: 5, wickets: 0, teamTotal: 129 },
        { over: 14, runs: 7, wickets: 0, teamTotal: 136 },
        { over: 15, runs: 3, wickets: 1, teamTotal: 139 },
      ]
    },
    winProbability: { team1: 42, team2: 58 },
    summary: 'Australia need 43 runs in 28 balls with 7 wickets in hand. Travis Head is batting on 68* alongside Steve Smith.',
    aiInsight: 'Australia hold a 58% win probability due to Travis Head acceleration and dew setting in at MCG. India need wickets in the next 2 overs to break the partnership.'
  },
  {
    id: 'match-2',
    title: '2nd ODI • England tour of Pakistan',
    format: 'ODI',
    status: 'live',
    series: 'Eng vs Pak ODI Series 2026',
    venue: 'Gaddafi Stadium, Lahore',
    team1: { name: 'England', shortName: 'ENG', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', color: '#1E90FF' },
    team2: { name: 'Pakistan', shortName: 'PAK', flag: '🇵🇰', color: '#006400' },
    toss: 'England won the toss and elected to bat first.',
    currentInnings: 2,
    innings1: {
      teamName: 'England',
      score: 312,
      wickets: 7,
      overs: 50,
      runRate: 6.24,
      batters: [
        { id: 'eb1', name: 'Jonny Bairstow', role: 'batter', runs: 82, balls: 80, fours: 8, sixes: 2, strikeRate: 102.5, isOut: true, outDescription: 'c Rizwan b Shaheen' },
        { id: 'eb2', name: 'Phil Salt', role: 'batter', runs: 48, balls: 36, fours: 5, sixes: 1, strikeRate: 133.3, isOut: true, outDescription: 'lbw b Naseem' },
        { id: 'eb3', name: 'Joe Root', role: 'batter', runs: 102, balls: 108, fours: 7, sixes: 1, strikeRate: 94.4, isOut: true, outDescription: 'c Babar b Shaheen' },
        { id: 'eb4', name: 'Jos Buttler (c)(wk)', role: 'batter', runs: 35, balls: 40, fours: 3, sixes: 1, strikeRate: 87.5, isOut: false },
        { id: 'eb5', name: 'Ben Stokes', role: 'all-rounder', runs: 7, balls: 10, fours: 1, sixes: 0, strikeRate: 70.0, isOut: true, outDescription: 'c Shadab b Rauf' },
        { id: 'eb6', name: 'Harry Brook', role: 'batter', runs: 6, balls: 9, fours: 1, sixes: 0, strikeRate: 66.7, isOut: true, outDescription: 'b Shadab' },
        { id: 'eb7', name: 'Moeen Ali', role: 'all-rounder', runs: 5, balls: 8, fours: 0, sixes: 0, strikeRate: 62.5, isOut: true, outDescription: 'c Rizwan b Naseem' },
        { id: 'eb8', name: 'Sam Curran', role: 'all-rounder', runs: 3, balls: 5, fours: 0, sixes: 0, strikeRate: 60.0, isOut: true, outDescription: 'b Shaheen' },
        { id: 'eb9', name: 'Chris Woakes', role: 'all-rounder', runs: 2, balls: 4, fours: 0, sixes: 0, strikeRate: 50.0, isOut: false },
      ],
      bowlers: [
        { id: 'ebw1', name: 'Shaheen Afridi', role: 'bowler', overs: 10, maidens: 0, runsConceded: 62, wickets: 3, economy: 6.20 },
        { id: 'ebw2', name: 'Naseem Shah', role: 'bowler', overs: 10, maidens: 1, runsConceded: 60, wickets: 2, economy: 6.00 },
        { id: 'ebw3', name: 'Haris Rauf', role: 'bowler', overs: 10, maidens: 0, runsConceded: 68, wickets: 1, economy: 6.80 },
        { id: 'ebw4', name: 'Shadab Khan', role: 'bowler', overs: 10, maidens: 0, runsConceded: 58, wickets: 1, economy: 5.80 },
        { id: 'ebw5', name: 'Mohammad Wasim', role: 'bowler', overs: 10, maidens: 0, runsConceded: 54, wickets: 0, economy: 5.40 },
      ],
      extras: { wides: 10, noBalls: 2, byes: 4, legByes: 6, total: 22 },
      fallOfWickets: [
        { wicketNumber: 1, score: 120, over: 16.4, batterName: 'Phil Salt' },
        { wicketNumber: 2, score: 230, over: 35.0, batterName: 'Jonny Bairstow' },
        { wicketNumber: 3, score: 258, over: 39.0, batterName: 'Joe Root' },
        { wicketNumber: 4, score: 274, over: 42.0, batterName: 'Ben Stokes' },
        { wicketNumber: 5, score: 286, over: 44.2, batterName: 'Harry Brook' },
        { wicketNumber: 6, score: 296, over: 46.4, batterName: 'Moeen Ali' },
        { wicketNumber: 7, score: 304, over: 48.2, batterName: 'Sam Curran' },
      ],
      partnerships: [
        { wicket: 1, batter1: 'Jonny Bairstow', batter2: 'Phil Salt', runs: 120, balls: 100 },
        { wicket: 2, batter1: 'Jonny Bairstow', batter2: 'Joe Root', runs: 110, balls: 110 },
        { wicket: 3, batter1: 'Joe Root', batter2: 'Jos Buttler', runs: 28, balls: 24 },
        { wicket: 4, batter1: 'Jos Buttler', batter2: 'Ben Stokes', runs: 16, balls: 18 },
        { wicket: 5, batter1: 'Jos Buttler', batter2: 'Harry Brook', runs: 12, balls: 14 },
        { wicket: 6, batter1: 'Jos Buttler', batter2: 'Moeen Ali', runs: 10, balls: 14 },
        { wicket: 7, batter1: 'Jos Buttler', batter2: 'Sam Curran', runs: 8, balls: 10 },
        { wicket: 8, batter1: 'Jos Buttler', batter2: 'Chris Woakes', runs: 8, balls: 10 },
      ],
      recentBalls: [],
      overHistory: []
    },
    innings2: {
      teamName: 'Pakistan',
      score: 110,
      wickets: 2,
      overs: 18,
      target: 313,
      runRate: 6.11,
      requiredRunRate: 6.34,
      batters: [
        { id: 'pb1', name: 'Fakhar Zaman', role: 'batter', runs: 45, balls: 40, fours: 5, sixes: 1, strikeRate: 112.5, isOut: true, outDescription: 'c Buttler b Woakes' },
        { id: 'pb2', name: 'Babar Azam', role: 'batter', runs: 37, balls: 36, fours: 4, sixes: 0, strikeRate: 102.7, isOut: true, outDescription: 'lbw b Rashid' },
        { id: 'pb3', name: 'Mohammad Rizwan', role: 'batter', runs: 15, balls: 23, fours: 1, sixes: 0, strikeRate: 65.2, isOut: false },
        { id: 'pb4', name: 'Iftikhar Ahmed', role: 'batter', runs: 5, balls: 9, fours: 0, sixes: 0, strikeRate: 55.6, isOut: false },
      ],
      bowlers: [
        { id: 'pbw1', name: 'Chris Woakes', role: 'bowler', overs: 4, maidens: 0, runsConceded: 24, wickets: 1, economy: 6.00 },
        { id: 'pbw2', name: 'Adil Rashid', role: 'bowler', overs: 4, maidens: 0, runsConceded: 20, wickets: 1, economy: 5.00 },
        { id: 'pbw3', name: 'Sam Curran', role: 'bowler', overs: 4, maidens: 0, runsConceded: 24, wickets: 0, economy: 6.00 },
        { id: 'pbw4', name: 'Mark Wood', role: 'bowler', overs: 3, maidens: 0, runsConceded: 22, wickets: 0, economy: 7.33 },
        { id: 'pbw5', name: 'Moeen Ali', role: 'bowler', overs: 3, maidens: 0, runsConceded: 18, wickets: 0, economy: 6.00 },
      ],
      extras: { wides: 5, noBalls: 1, byes: 0, legByes: 2, total: 8 },
      fallOfWickets: [
        { wicketNumber: 1, score: 45, over: 7.2, batterName: 'Fakhar Zaman' },
        { wicketNumber: 2, score: 82, over: 13.4, batterName: 'Babar Azam' },
      ],
      partnerships: [
        { wicket: 1, batter1: 'Fakhar Zaman', batter2: 'Babar Azam', runs: 45, balls: 44 },
        { wicket: 2, batter1: 'Babar Azam', batter2: 'Mohammad Rizwan', runs: 37, balls: 38 },
        { wicket: 3, batter1: 'Mohammad Rizwan', batter2: 'Iftikhar Ahmed', runs: 28, balls: 26 },
      ],
      recentBalls: [],
      overHistory: []
    },
    winProbability: { team1: 52, team2: 48 },
    summary: 'Pakistan 110/2 in 18 overs. Target 313.',
    aiInsight: 'Even contest with Pakistan keeping up with the required run rate through Mohammad Rizwan and Iftikhar Ahmed at the crease.'
  },
  {
    id: 'match-3',
    title: 'Final • IPL 2026 Mega Clash',
    format: 'T20',
    status: 'upcoming',
    series: 'Indian Premier League 2026',
    venue: 'Narendra Modi Stadium, Ahmedabad',
    team1: { name: 'Mumbai Indians', shortName: 'MI', flag: '🔵', color: '#004BA0' },
    team2: { name: 'Chennai Super Kings', shortName: 'CSK', flag: '🟡', color: '#FFFF33' },
    toss: 'Match starts at 7:30 PM IST',
    currentInnings: 1,
    innings1: {
      teamName: 'Mumbai Indians',
      score: 0,
      wickets: 0,
      overs: 0,
      runRate: 0,
      batters: [],
      bowlers: [],
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
      fallOfWickets: [],
      partnerships: [],
      recentBalls: [],
      overHistory: []
    },
    innings2: {
      teamName: 'Chennai Super Kings',
      score: 0,
      wickets: 0,
      overs: 0,
      runRate: 0,
      batters: [],
      bowlers: [],
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
      fallOfWickets: [],
      partnerships: [],
      recentBalls: [],
      overHistory: []
    },
    winProbability: { team1: 50, team2: 50 },
    summary: 'Match starts in 2 hours. Pitch report suggests batting paradise with dew factor later.',
    aiInsight: 'Historically, team winning toss at Ahmedabad prefers chasing due to heavy dew.'
  }
];

// Run Automated Validation on startup
INITIAL_MATCHES.forEach(m => {
  validateInningsData(m.innings1);
  validateInningsData(m.innings2);
});

export const INITIAL_OVER_PREDICTION = {
  matchId: 'match-1',
  overNumber: 17,
  battingTeam: 'Australia',
  innings: 2,
  status: 'open' as const,
  deadlineSeconds: 38,
  isSubmitted: false,
};

export const INITIAL_PREDICTIONS: any[] = [];

export const INITIAL_PREDICTION_HISTORY = [
  {
    id: 'hist-1',
    matchTitle: '1st T20I • Ind vs Aus',
    overNumber: 16,
    predictedBucket: '11+' as const,
    actualRuns: 13,
    actualBucket: '11+' as const,
    pointsEarned: 10,
    resultType: 'exact' as const,
  },
  {
    id: 'hist-2',
    matchTitle: '1st T20I • Ind vs Aus',
    overNumber: 15,
    predictedBucket: '6-10' as const,
    actualRuns: 8,
    actualBucket: '6-10' as const,
    pointsEarned: 10,
    resultType: 'exact' as const,
  },
  {
    id: 'hist-3',
    matchTitle: '1st T20I • Ind vs Aus',
    overNumber: 14,
    predictedBucket: '0-5' as const,
    actualRuns: 7,
    actualBucket: '6-10' as const,
    pointsEarned: 3,
    resultType: 'adjacent' as const,
  },
];

export const INITIAL_CHAT: ChatMessage[] = [
  { id: 'c1', user: 'CricketFan99', avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100', badge: 'Pro', text: 'Travis Head is unstoppable tonight! What a knock at MCG 🇦🇺', timestamp: '7:42 PM', likes: 14 },
  { id: 'c2', user: 'BlueStorm_Ind', avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100', badge: 'Elite', text: 'Bumrah is coming back into the attack. Expect a wicket right now!', timestamp: '7:43 PM', likes: 22 },
  { id: 'c3', user: 'KrikBot AI', avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=100', badge: 'AI Expert', text: 'AI Note: Current required run rate is 9.21 RPO. Australia have 7 wickets in hand and 4.2 overs remaining.', timestamp: '7:44 PM', likes: 35, isAi: true },
  { id: 'c4', user: 'AussieGold', avatar: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=100', text: 'Easy chase for Smith and Head. GG India.', timestamp: '7:45 PM', likes: 5 },
];

export const INITIAL_LEADERBOARD: LeaderboardUser[] = [
  { rank: 1, name: 'Vikram Malhotra', avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100', points: 4280, accuracy: 82.5, correctPredictions: 41, badge: 'Grandmaster', timeframe: 'alltime', matchId: 'match-1' },
  { rank: 2, name: 'Ananya Sharma', avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100', points: 3950, accuracy: 78.0, correctPredictions: 38, badge: 'Expert', timeframe: 'alltime', matchId: 'match-1' },
  { rank: 3, name: 'Liam Livingstone Fan', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100', points: 3720, accuracy: 75.4, correctPredictions: 35, badge: 'Expert', timeframe: 'monthly', matchId: 'match-1' },
  { rank: 4, name: 'Rohit Sharma 45', avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100', points: 3410, accuracy: 71.2, correctPredictions: 31, badge: 'Pro', timeframe: 'weekly', matchId: 'match-1' },
  { rank: 5, name: 'Stuard Alex', avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100', points: 3100, accuracy: 69.5, correctPredictions: 28, badge: 'Pro', timeframe: 'alltime', matchId: 'match-1', isCurrentUser: true },
  { rank: 6, name: 'Zainab Abbas', avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100', points: 2890, accuracy: 68.0, correctPredictions: 26, badge: 'Pro', timeframe: 'weekly', matchId: 'match-2' },
  { rank: 7, name: 'Harsha Bhogle Fan', avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100', points: 2650, accuracy: 65.2, correctPredictions: 24, badge: 'Analyst', timeframe: 'monthly', matchId: 'match-2' },
  { rank: 8, name: 'AussieGold99', avatar: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=100', points: 2420, accuracy: 63.1, correctPredictions: 22, badge: 'Analyst', timeframe: 'alltime', matchId: 'match-1' },
  { rank: 9, name: 'CricketPundit', avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100', points: 2150, accuracy: 60.5, correctPredictions: 19, badge: 'Analyst', timeframe: 'weekly', matchId: 'match-3' },
  { rank: 10, name: 'Priya Patel', avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100', points: 1980, accuracy: 58.0, correctPredictions: 17, badge: 'Novice', timeframe: 'monthly', matchId: 'match-3' },
  { rank: 11, name: 'BabarAzamKing', avatar: 'https://images.unsplash.com/photo-1501196354995-cbb51c65aaea?w=100', points: 1750, accuracy: 55.4, correctPredictions: 15, badge: 'Novice', timeframe: 'weekly', matchId: 'match-2' },
  { rank: 12, name: 'ViratFanClub', avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=100', points: 1520, accuracy: 52.0, correctPredictions: 12, badge: 'Novice', timeframe: 'alltime', matchId: 'match-1' },
];

export const AI_QUESTIONS: AIQuestion[] = [
  { id: 'q1', question: 'Who is the current anchor batter and what is their strike rate?', category: 'Player Stats' },
  { id: 'q2', question: 'What is the projected final score based on current run rate?', category: 'Prediction' },
  { id: 'q3', question: 'Analyze death over bowling strategy and yorker frequency.', category: 'Tactical' },
  { id: 'q4', question: 'How has the pitch behavior changed in the second innings?', category: 'Pitch Report' },
];

export const STANDINGS_DATA = [
  { pos: 1, team: 'India', p: 7, w: 6, l: 1, pts: 12, nrr: '+1.420' },
  { pos: 2, team: 'Australia', p: 7, w: 5, l: 2, pts: 10, nrr: '+0.950' },
  { pos: 3, team: 'England', p: 7, w: 4, l: 3, pts: 8, nrr: '+0.310' },
  { pos: 4, team: 'Pakistan', p: 7, w: 3, l: 4, pts: 6, nrr: '-0.120' },
  { pos: 5, team: 'South Africa', p: 7, w: 2, l: 5, pts: 4, nrr: '-0.450' },
  { pos: 6, team: 'New Zealand', p: 7, w: 1, l: 6, pts: 2, nrr: '-1.150' },
];
