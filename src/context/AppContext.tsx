import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AuthUser, ChatMessage, Match, Prediction } from '../types';
import { INITIAL_MATCHES, INITIAL_PREDICTIONS, INITIAL_CHAT } from '../data/mockData';
import { calculateCricketStats, validateWinProbability } from '../utils/cricketMath';
import {
  authApi,
  buildWsUrl,
  chatApi,
  getStoredToken,
  mapDeliveryToBallEvent,
  matchApi,
  setStoredToken,
} from '../services/api';

export type WsStatus = 'connecting' | 'replaying' | 'live' | 'offline';

interface AppContextType {
  matches: Match[];
  activeMatchId: string;
  activeMatchKey: string;
  setActiveMatchId: (id: string) => void;
  activeMatch: Match;
  predictions: Prediction[];
  chatMessages: ChatMessage[];
  userPoints: number;
  setUserPoints: React.Dispatch<React.SetStateAction<number>>;
  notificationsCount: number;
  setNotificationsCount: React.Dispatch<React.SetStateAction<number>>;
  simulateNextBall: (
    runs: number,
    isWicket: boolean,
    isSix: boolean,
    extrasType?: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye',
    extrasRuns?: number,
  ) => void;
  placePrediction: (predictionId: string, optionId: string, points: number) => void;
  sendChatMessage: (text: string, user?: string) => void;
  resetMatch: () => void;

  // Live backend & auth state
  user: AuthUser | null;
  isAuthLoading: boolean;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  apiConnected: boolean;
  matchesLoading: boolean;
  apiError: string | null;
  wsStatus: WsStatus;
  onlineCount: number;
  lastSeq: number;
  predictionVersion: number;
  refreshMatches: () => Promise<void>;
  submitChatToServer: (text: string) => Promise<ChatMessage>;
  broadcastToServer: (text: string) => Promise<ChatMessage>;
  deleteChatOnServer: (messageId: string) => Promise<void>;
  simulatorRunning: boolean;
  setSimulatorRunning: React.Dispatch<React.SetStateAction<boolean>>;
  wicketAlertsEnabled: boolean;
  toggleWicketAlerts: () => Promise<void>;
}

const OFFLINE_MATCHES_KEY = 'krikbuzz_cached_matches_v1';
const WICKET_ALERTS_KEY = 'krikbuzz_wicket_alerts';

function loadCachedMatches(): Match[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_MATCHES_KEY);
    if (!raw) return INITIAL_MATCHES;
    const parsed = JSON.parse(raw) as Match[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_MATCHES;
  } catch {
    return INITIAL_MATCHES;
  }
}

function saveCachedMatches(list: Match[]): void {
  try {
    window.localStorage.setItem(OFFLINE_MATCHES_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    // ignore quota errors
  }
}

const AppContext = createContext<AppContextType | undefined>(undefined);

function getMatchKey(m: Match): string {
  return m.slug || m.id;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [matches, setMatches] = useState<Match[]>(() => loadCachedMatches());
  const [activeMatchId, setActiveMatchIdState] = useState<string>('match-1');
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(WICKET_ALERTS_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const wicketAlertsRef = useRef<boolean>(wicketAlertsEnabled);
  wicketAlertsRef.current = wicketAlertsEnabled;
  const [predictions, setPredictions] = useState<Prediction[]>(INITIAL_PREDICTIONS);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(INITIAL_CHAT);
  const [userPoints, setUserPoints] = useState<number>(3100);
  const [notificationsCount, setNotificationsCount] = useState<number>(3);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [apiConnected, setApiConnected] = useState<boolean>(false);
  const [matchesLoading, setMatchesLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>('offline');
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [predictionVersion, setPredictionVersion] = useState<number>(0);
  const [simulatorRunning, setSimulatorRunning] = useState<boolean>(false);

  const lastSeqByMatchRef = useRef<Record<string, number>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);

  const activeMatch =
    matches.find((m) => m.id === activeMatchId || m.slug === activeMatchId) || matches[0];
  const activeMatchKey = getMatchKey(activeMatch);

  const setActiveMatchId = useCallback((id: string) => {
    setActiveMatchIdState(id);
  }, []);

  // Persist latest match snapshot for offline PWA scorecard
  useEffect(() => {
    saveCachedMatches(matches);
  }, [matches]);

  const toggleWicketAlerts = useCallback(async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      try { window.localStorage.setItem(WICKET_ALERTS_KEY, 'false'); } catch {}
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm !== 'granted') {
        return;
      }
    }
    setWicketAlertsEnabled(true);
    setNotificationsCount(0);
    try { window.localStorage.setItem(WICKET_ALERTS_KEY, 'true'); } catch {}
  }, [wicketAlertsEnabled]);

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const res = await authApi.me();
      setUser(res.user);
      setUserPoints(res.user.points);
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  const refreshMatches = useCallback(async () => {
    setMatchesLoading(true);
    try {
      const res = await matchApi.list();
      setApiConnected(true);
      setApiError(null);
      if (res.matches.length > 0) {
        setMatches(res.matches);
        for (const m of res.matches) {
          const key = getMatchKey(m);
          if (typeof m.lastSeq === 'number') {
            lastSeqByMatchRef.current[key] = Math.max(
              lastSeqByMatchRef.current[key] ?? 0,
              m.lastSeq,
            );
          }
        }
        setActiveMatchIdState((curr) => {
          const exists = res.matches.some((m) => m.id === curr || m.slug === curr);
          if (exists) return curr;
          const demo = res.matches.find((m) => m.slug === 'demo');
          return demo ? demo.id : res.matches[0].id;
        });
      }
    } catch {
      setApiConnected(false);
      setApiError('Backend offline — displaying local demo data.');
    } finally {
      setMatchesLoading(false);
    }
  }, []);

  // Initial load: matches + restore auth session
  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.all([
        (async () => {
          try {
            const res = await matchApi.list();
            if (!active) return;
            setApiConnected(true);
            setApiError(null);
            if (res.matches.length > 0) {
              setMatches(res.matches);
              for (const m of res.matches) {
                const key = getMatchKey(m);
                if (typeof m.lastSeq === 'number') {
                  lastSeqByMatchRef.current[key] = m.lastSeq;
                }
              }
              const demo = res.matches.find((m) => m.slug === 'demo');
              const initial = demo ?? res.matches[0];
              setActiveMatchIdState(initial.id);
              setLastSeq(initial.lastSeq ?? 0);
              setSimulatorRunning(Boolean(initial.simulatorRunning));
            }
          } catch {
            if (!active) return;
            setApiConnected(false);
            setApiError('Backend offline — displaying local demo data.');
          } finally {
            if (active) setMatchesLoading(false);
          }
        })(),
        (async () => {
          try {
            await refreshUser();
          } finally {
            if (active) setIsAuthLoading(false);
          }
        })(),
      ]);
    })();
    return () => {
      active = false;
    };
  }, [refreshUser]);

  // Load match-specific chat history when active match changes
  useEffect(() => {
    if (!apiConnected) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await chatApi.list(activeMatchKey, 50);
        if (!cancelled) {
          setChatMessages(res.messages);
        }
      } catch {
        // leave current chat state if fetch fails
      }
      try {
        const detail = await matchApi.get(activeMatchKey);
        if (!cancelled) {
          setSimulatorRunning(Boolean(detail.simulatorRunning));
          setMatches((prev) =>
            prev.map((m) =>
              m.id === detail.match.id || m.slug === detail.match.slug ? detail.match : m,
            ),
          );
        }
      } catch {
        // ignore transient error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiConnected, activeMatchKey]);

  // Realtime WebSocket with strict ascending replay & automatic reconnect
  useEffect(() => {
    if (!apiConnected || !activeMatchKey) {
      setWsStatus('offline');
      return;
    }

    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const since = lastSeqByMatchRef.current[activeMatchKey] ?? 0;
      setWsStatus('connecting');
      const ws = new WebSocket(buildWsUrl(activeMatchKey, since));
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        setWsStatus('replaying');
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type as string;
        if (type === 'presence') {
          setOnlineCount(Number(msg.count ?? 0));
          return;
        }

        if (type === 'replay_complete') {
          const finalSeq = Number(msg.lastSeq ?? lastSeqByMatchRef.current[activeMatchKey] ?? 0);
          lastSeqByMatchRef.current[activeMatchKey] = Math.max(
            lastSeqByMatchRef.current[activeMatchKey] ?? 0,
            finalSeq,
          );
          setLastSeq(lastSeqByMatchRef.current[activeMatchKey]);
          setWsStatus('live');
          return;
        }

        if (type === 'ball') {
          const seq = Number(msg.seq ?? 0);
          const prevSeq = lastSeqByMatchRef.current[activeMatchKey] ?? 0;
          if (seq <= prevSeq) {
            return; // Idempotent client-side deduplication
          }
          lastSeqByMatchRef.current[activeMatchKey] = seq;
          setLastSeq(seq);

          if (msg.match && typeof msg.match === 'object') {
            const incomingMatch = msg.match as Match;
            setMatches((prev) =>
              prev.map((m) =>
                m.id === incomingMatch.id || m.slug === incomingMatch.slug ? incomingMatch : m,
              ),
            );
          }

          // Bonus: Wicket browser push notification for LIVE (non-replay) wickets
          const d = msg.delivery as { isWicket?: boolean; batter?: string; bowler?: string; commentary?: string } | undefined;
          if (msg.replay === false && d?.isWicket) {
            setNotificationsCount((c) => c + 1);
            if (
              wicketAlertsRef.current &&
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(`WICKET! ${d.bowler ?? ''} removes ${d.batter ?? 'batter'}`, {
                  body: d.commentary ?? 'A wicket just fell in the live match!',
                  icon: '/icon.svg',
                  tag: `wicket-${seq}`,
                });
              } catch {
                // ignore notification errors on restricted browsers
              }
            }
          }

          if (!(msg.match && typeof msg.match === 'object') && msg.delivery && typeof msg.delivery === 'object') {
            const mapped = mapDeliveryToBallEvent(
              msg.delivery as Parameters<typeof mapDeliveryToBallEvent>[0],
            );
            setMatches((prev) =>
              prev.map((m) => {
                if (m.slug !== activeMatchKey && m.id !== activeMatchKey) return m;
                const innKey = mapped.innings === 1 ? 'innings1' : 'innings2';
                const inn = m[innKey];
                const deduped = inn.recentBalls.some((b) => b.seq && b.seq === mapped.seq)
                  ? inn.recentBalls
                  : [mapped, ...inn.recentBalls].slice(0, 30);
                return {
                  ...m,
                  lastSeq: seq,
                  [innKey]: { ...inn, recentBalls: deduped },
                };
              }),
            );
          }
          return;
        }

        if (type === 'commentary') {
          const seq = Number(msg.seq ?? 0);
          const text = String(msg.text ?? '');
          const source = (msg.source as 'groq' | 'gemini' | 'template') ?? 'groq';
          setMatches((prev) =>
            prev.map((m) => {
              if (m.slug !== activeMatchKey && m.id !== activeMatchKey) return m;
              const patchBalls = (balls: Match['innings1']['recentBalls']) =>
                balls.map((b) =>
                  b.seq === seq ? { ...b, commentary: text, commentarySource: source } : b,
                );
              return {
                ...m,
                innings1: { ...m.innings1, recentBalls: patchBalls(m.innings1.recentBalls) },
                innings2: { ...m.innings2, recentBalls: patchBalls(m.innings2.recentBalls) },
              };
            }),
          );
          return;
        }

        if (type === 'match_reset' && msg.match && typeof msg.match === 'object') {
          const resetMatchData = msg.match as Match;
          setMatches((prev) =>
            prev.map((m) =>
              m.id === resetMatchData.id || m.slug === resetMatchData.slug ? resetMatchData : m,
            ),
          );
          return;
        }

        if (type === 'chat' && msg.message && typeof msg.message === 'object') {
          const chatMsg = msg.message as ChatMessage;
          setChatMessages((prev) =>
            prev.some((c) => c.id === chatMsg.id) ? prev : [...prev, chatMsg],
          );
          return;
        }

        if (type === 'chat_deleted' && typeof msg.messageId === 'string') {
          setChatMessages((prev) => prev.filter((c) => c.id !== msg.messageId));
          return;
        }

        if (type === 'innings_summary' && Array.isArray(msg.highlights)) {
          const innNum = Number(msg.innings) === 2 ? 'innings2' : 'innings1';
          const highlights = msg.highlights.map(String);
          setMatches((prev) =>
            prev.map((m) =>
              m.slug !== activeMatchKey && m.id !== activeMatchKey
                ? m
                : {
                    ...m,
                    inningsSummaries: {
                      ...(m.inningsSummaries ?? {}),
                      [innNum]: highlights,
                    },
                  },
            ),
          );
          return;
        }

        if (type === 'prediction_settled') {
          setPredictionVersion((v) => v + 1);
          void refreshUser();
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsStatus('offline');
        const delay = Math.min(10000, 1000 * 2 ** reconnectAttemptRef.current);
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [apiConnected, activeMatchKey, refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
    setUserPoints(res.user.points);
    setNotificationsCount(0);
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    const res = await authApi.signup({ name, email, password });
    setStoredToken(res.token);
    setUser(res.user);
    setUserPoints(res.user.points);
    setNotificationsCount(0);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setUserPoints(0);
  }, []);

  const simulateNextBall = (
    runs: number,
    isWicket: boolean,
    isSix: boolean,
    extrasType: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye' = 'none',
    extrasRuns = 0,
  ) => {
    if (apiConnected && user?.role === 'admin') {
      void matchApi
        .simulate(activeMatchKey, {
          action: 'step',
          runs,
          isWicket,
          extrasType,
          extrasRuns,
        })
        .then((res) => {
          if (res.match) {
            setMatches((prev) =>
              prev.map((m) =>
                m.id === res.match!.id || m.slug === res.match!.slug ? res.match! : m,
              ),
            );
          }
        })
        .catch((err) => {
          setApiError(err instanceof Error ? err.message : 'Simulation failed');
        });
      return;
    }

    if (apiConnected) {
      openAuthModal();
      return;
    }

    // Offline local fallback preserves original frontend demo behavior
    setMatches((prev) =>
      prev.map((m) => {
        if (m.id !== activeMatch.id) return m;
        const inn = m.currentInnings === 1 ? { ...m.innings1 } : { ...m.innings2 };
        const newScore = inn.score + runs + extrasRuns;
        const newWickets = isWicket ? Math.min(10, inn.wickets + 1) : inn.wickets;

        const isLegal = extrasType !== 'wide' && extrasType !== 'no_ball';
        let ballCount = Math.round((inn.overs % 1) * 10) + (isLegal ? 1 : 0);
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
          m.format === 'T20' ? 20 : m.format === 'ODI' ? 50 : 90,
        );

        const newBall = {
          overNumber: overInt,
          ballNumber: ballCount === 0 ? 6 : ballCount,
          bowler: 'Simulated Bowler',
          batter: 'Active Batter',
          runs: runs + extrasRuns,
          isWicket,
          wicketType: isWicket ? 'Caught behind' : undefined,
          isBoundary: runs === 4,
          isSix,
          commentary: isWicket
            ? 'OUT! Wicket falls as batter edges to keeper!'
            : isSix
            ? 'HUGE SIX! Hit with immense power into the stands!'
            : runs === 4
            ? 'Cracking shot through the covers for FOUR!'
            : `${runs + extrasRuns} run(s) scored.`,
        };

        const updatedInn = {
          ...inn,
          score: newScore,
          wickets: newWickets,
          overs: newOvers,
          runRate: stats.runRate,
          requiredRunRate: stats.requiredRunRate > 0 ? stats.requiredRunRate : inn.requiredRunRate,
          recentBalls: [newBall, ...inn.recentBalls.slice(0, 9)],
        };

        const validatedProb = validateWinProbability(
          m.currentInnings === 2 && runs >= 4
            ? Math.max(5, m.winProbability.team1 - 2)
            : isWicket
            ? Math.min(95, m.winProbability.team1 + 5)
            : m.winProbability.team1,
          m.winProbability.team2,
        );

        return {
          ...m,
          innings1: m.currentInnings === 1 ? updatedInn : m.innings1,
          innings2: m.currentInnings === 2 ? updatedInn : m.innings2,
          winProbability: validatedProb,
          summary: `${updatedInn.teamName} ${newScore}/${newWickets} (${newOvers} ov, CRR: ${stats.runRate}${stats.requiredRunRate ? `, RRR: ${stats.requiredRunRate}` : ''})`,
        };
      }),
    );
  };

  const placePrediction = (predictionId: string, optionId: string, points: number) => {
    if (userPoints < points) {
      return;
    }
    setUserPoints((prev) => prev - points);
    setPredictions((prev) =>
      prev.map((p) => (p.id === predictionId ? { ...p, userPrediction: optionId, pointsStaked: points } : p)),
    );
  };

  const submitChatToServer = useCallback(
    async (text: string) => {
      const res = await chatApi.send(activeMatchKey, text);
      setChatMessages((prev) =>
        prev.some((c) => c.id === res.message.id) ? prev : [...prev, res.message],
      );
      return res.message;
    },
    [activeMatchKey],
  );

  const broadcastToServer = useCallback(
    async (text: string) => {
      const res = await chatApi.broadcast(activeMatchKey, text);
      setChatMessages((prev) =>
        prev.some((c) => c.id === res.message.id) ? prev : [...prev, res.message],
      );
      return res.message;
    },
    [activeMatchKey],
  );

  const deleteChatOnServer = useCallback(async (messageId: string) => {
    await chatApi.remove(messageId);
    setChatMessages((prev) => prev.filter((c) => c.id !== messageId));
  }, []);

  const sendChatMessage = (text: string, displayUser?: string) => {
    if (apiConnected) {
      void submitChatToServer(text);
      return;
    }
    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      user: displayUser || user?.name || 'Guest Fan',
      avatar:
        user?.avatarUrl ||
        'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100',
      badge: user?.role === 'admin' ? 'Admin' : 'Fan',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      likes: 0,
    };
    setChatMessages((prev) => [...prev, newMessage]);
  };

  const resetMatch = () => {
    if (apiConnected && user?.role === 'admin') {
      void matchApi.simulate(activeMatchKey, { action: 'reset' }).then((res) => {
        if (res.match) {
          setMatches((prev) =>
            prev.map((m) =>
              m.id === res.match!.id || m.slug === res.match!.slug ? res.match! : m,
            ),
          );
        }
      });
      return;
    }
    setMatches(INITIAL_MATCHES);
  };

  return (
    <AppContext.Provider
      value={{
        matches,
        activeMatchId,
        activeMatchKey,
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
        resetMatch,
        user,
        isAuthLoading,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        login,
        signup,
        logout,
        refreshUser,
        apiConnected,
        matchesLoading,
        apiError,
        wsStatus,
        onlineCount,
        lastSeq,
        predictionVersion,
        refreshMatches,
        submitChatToServer,
        broadcastToServer,
        deleteChatOnServer,
        simulatorRunning,
        setSimulatorRunning,
        wicketAlertsEnabled,
        toggleWicketAlerts,
      }}
    >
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
