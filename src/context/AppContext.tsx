import React, { createContext, useContext, useState } from 'react';
import { Match, Prediction, ChatMessage } from '../types';
import { INITIAL_MATCHES, INITIAL_PREDICTIONS, INITIAL_CHAT } from '../data/mockData';
import { calculateCricketStats, validateWinProbability } from '../utils/cricketMath';

interface AppContextType {
  matches: Match[];
  activeMatchId: string;
  setActiveMatchId: (id: string) => void;
  activeMatch: Match;
  predictions: Prediction[];
  chatMessages: ChatMessage[];
  userPoints: number;
  setUserPoints: React.Dispatch<React.SetStateAction<number>>;
  notificationsCount: number;
  setNotificationsCount: React.Dispatch<React.SetStateAction<number>>;
  simulateNextBall: (runs: number, isWicket: boolean, isSix: boolean) => void;
  placePrediction: (predictionId: string, optionId: string, points: number) => void;
  sendChatMessage: (text: string, user?: string) => void;
  resetMatch: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [matches, setMatches] = useState<Match[]>(INITIAL_MATCHES);
  const [activeMatchId, setActiveMatchId] = useState<string>('match-1');
  const [predictions, setPredictions] = useState<Prediction[]>(INITIAL_PREDICTIONS);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(INITIAL_CHAT);
  const [userPoints, setUserPoints] = useState<number>(3100);
  const [notificationsCount, setNotificationsCount] = useState<number>(3);

  const activeMatch = matches.find(m => m.id === activeMatchId) || matches[0];

  const simulateNextBall = (runs: number, isWicket: boolean, isSix: boolean) => {
    setMatches(prev => prev.map(m => {
      if (m.id !== activeMatchId) return m;

      const inn = m.currentInnings === 1 ? { ...m.innings1 } : { ...m.innings2 };
      const newScore = inn.score + runs;
      const newWickets = isWicket ? Math.min(10, inn.wickets + 1) : inn.wickets;
      
      // Calculate new overs (e.g. 15.2 -> 15.3)
      let ballCount = Math.round((inn.overs % 1) * 10) + 1;
      let overInt = Math.floor(inn.overs);
      if (ballCount >= 6) {
        overInt += 1;
        ballCount = 0;
      }
      const newOvers = Number((overInt + ballCount * 0.1).toFixed(1));

      const stats = calculateCricketStats(
        newScore,
        newWickets,
        newOvers,
        inn.target,
        m.format === 'T20' ? 20 : m.format === 'ODI' ? 50 : 90
      );

      const newBall = {
        overNumber: overInt,
        ballNumber: ballCount === 0 ? 6 : ballCount,
        bowler: 'Simulated Bowler',
        batter: 'Active Batter',
        runs,
        isWicket,
        wicketType: isWicket ? 'Caught behind' : undefined,
        isBoundary: runs === 4,
        isSix,
        commentary: isWicket ? `OUT! Wicket falls as batter edges to keeper!` : isSix ? `HUGE SIX! Hit with immense power into the stands!` : runs === 4 ? `Cracking shot through the covers for FOUR!` : `${runs} run(s) scored with smart running.`
      };

      const updatedInn = {
        ...inn,
        score: newScore,
        wickets: newWickets,
        overs: newOvers,
        runRate: stats.runRate,
        requiredRunRate: stats.requiredRunRate > 0 ? stats.requiredRunRate : inn.requiredRunRate,
        recentBalls: [newBall, ...inn.recentBalls.slice(0, 9)]
      };

      // Adjust win probability dynamically based on runs required / balls remaining
      let newProbTeam1 = m.winProbability.team1;
      let newProbTeam2 = m.winProbability.team2;
      if (m.currentInnings === 2 && inn.target) {
        const diff = stats.runsRequired - (stats.ballsRemaining * (stats.requiredRunRate / 6));
        if (runs >= 4) {
          newProbTeam2 = Math.min(95, newProbTeam2 + 2);
          newProbTeam1 = 100 - newProbTeam2;
        } else if (isWicket) {
          newProbTeam1 = Math.min(95, newProbTeam1 + 5);
          newProbTeam2 = 100 - newProbTeam1;
        }
      }
      const validatedProb = validateWinProbability(newProbTeam1, newProbTeam2);

      return {
        ...m,
        innings1: m.currentInnings === 1 ? updatedInn : m.innings1,
        innings2: m.currentInnings === 2 ? updatedInn : m.innings2,
        winProbability: validatedProb,
        summary: `${updatedInn.teamName} ${newScore}/${newWickets} (${newOvers} ov, CRR: ${stats.runRate}${stats.requiredRunRate ? `, RRR: ${stats.requiredRunRate}` : ''})`
      };
    }));
  };

  const placePrediction = (predictionId: string, optionId: string, points: number) => {
    if (userPoints < points) {
      alert('Insufficient prediction points!');
      return;
    }
    setUserPoints(prev => prev - points);
    setPredictions(prev => prev.map(p => {
      if (p.id === predictionId) {
        return { ...p, userPrediction: optionId, pointsStaked: points };
      }
      return p;
    }));
  };

  const sendChatMessage = (text: string, user: string = 'Stuard Alex') => {
    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      user,
      avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100',
      badge: 'Admin',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      likes: 0
    };
    setChatMessages(prev => [...prev, newMessage]);
  };

  const resetMatch = () => {
    setMatches(INITIAL_MATCHES);
  };

  return (
    <AppContext.Provider value={{
      matches,
      activeMatchId,
      setActiveMatchId,
      activeMatch,
      predictions,
      chatMessages,
      userPoints,
      setUserPoints,
      notificationsCount,
      setNotificationsCount,
      simulateNextBall,
      placePrediction,
      sendChatMessage,
      resetMatch
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
