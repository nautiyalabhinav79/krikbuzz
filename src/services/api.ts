import type {
  ApiPrediction,
  AuthUser,
  BallEvent,
  ChatMessage,
  LeaderboardUser,
  Match,
  RunBucket,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const TOKEN_KEY = 'krikbuzz_auth_token';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) ?? {}),
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach Krikbuzz server');
  }

  let data: unknown = null;
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok) {
    const errObj = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? `Request failed (${res.status})`,
      errObj?.details,
    );
  }

  return data as T;
}

export function buildWsUrl(matchId: string, since: number): string {
  const explicitWs = (import.meta.env.VITE_WS_BASE_URL ?? '').trim().replace(/\/$/, '');
  const params = `matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(String(since))}`;
  if (explicitWs) {
    return `${explicitWs}/ws?${params}`;
  }
  if (API_BASE && /^https?:\/\//i.test(API_BASE)) {
    const wsOrigin = API_BASE.replace(/^http/i, 'ws');
    return `${wsOrigin}/ws?${params}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?${params}`;
}

export function mapDeliveryToBallEvent(d: {
  id: string;
  seq: number;
  innings: 1 | 2;
  over: number;
  ball: number;
  bowler: string;
  batter: string;
  runs: number;
  totalRuns: number;
  extras: { type: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye'; runs: number };
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicket?: { type?: string };
  isBoundary: boolean;
  isSix: boolean;
  commentary: string;
  commentarySource?: 'template' | 'groq' | 'gemini';
}): BallEvent {
  return {
    id: d.id,
    seq: d.seq,
    innings: d.innings,
    overNumber: d.over,
    ballNumber: d.ball,
    bowler: d.bowler,
    batter: d.batter,
    runs: d.totalRuns,
    isWicket: d.isWicket,
    wicketType: d.wicket?.type,
    isBoundary: d.isBoundary,
    isSix: d.isSix,
    commentary: d.commentary,
    commentarySource: d.commentarySource,
    isLegalDelivery: d.isLegalDelivery,
    extras: d.extras,
  };
}

export const authApi = {
  signup: (payload: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => apiRequest<{ user: AuthUser }>('/api/auth/me'),
};

export const matchApi = {
  health: () => apiRequest<{ status: string; services: Record<string, string> }>('/api/health'),
  list: () => apiRequest<{ matches: Match[] }>('/api/matches'),
  get: (idOrSlug: string) =>
    apiRequest<{ match: Match; simulatorRunning: boolean }>(
      `/api/matches/${encodeURIComponent(idOrSlug)}`,
    ),
  balls: (idOrSlug: string, since = 0, limit = 100) =>
    apiRequest<{
      matchId: string;
      matchSlug: string;
      since: number;
      latestSeq: number;
      hasMore: boolean;
      balls: Parameters<typeof mapDeliveryToBallEvent>[0][];
    }>(`/api/matches/${encodeURIComponent(idOrSlug)}/balls?since=${since}&limit=${limit}`),
  simulate: (
    idOrSlug: string,
    payload: {
      action: 'start' | 'stop' | 'step' | 'reset' | 'status';
      intervalMs?: number;
      runs?: number;
      extrasType?: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
      extrasRuns?: number;
      isWicket?: boolean;
      wicketType?: string;
    },
  ) =>
    apiRequest<{
      running?: boolean;
      alreadyRunning?: boolean;
      reset?: boolean;
      match?: Match;
      delivery?: Parameters<typeof mapDeliveryToBallEvent>[0];
      lastSeq?: number;
    }>(`/api/matches/${encodeURIComponent(idOrSlug)}/simulate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  ask: (idOrSlug: string, question: string) =>
    apiRequest<{
      answer: string;
      grounded: boolean;
      refused: boolean;
      source: 'groq' | 'gemini' | 'fallback';
      matchSlug: string;
      seq: number;
    }>(`/api/matches/${encodeURIComponent(idOrSlug)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
};

export const predictionApi = {
  submit: (
    idOrSlug: string,
    payload: { innings: 1 | 2; over: number; bucket: RunBucket },
  ) =>
    apiRequest<{ prediction: ApiPrediction }>(
      `/api/matches/${encodeURIComponent(idOrSlug)}/predictions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  mine: (idOrSlug: string) =>
    apiRequest<{
      matchId: string;
      matchSlug: string;
      currentInnings: 1 | 2;
      nextOpenOver: number | null;
      predictions: ApiPrediction[];
    }>(`/api/matches/${encodeURIComponent(idOrSlug)}/predictions/me`),
};

export const leaderboardApi = {
  byMatch: (idOrSlug: string, limit = 50) =>
    apiRequest<{ matchId: string; matchSlug: string; leaderboard: LeaderboardUser[] }>(
      `/api/matches/${encodeURIComponent(idOrSlug)}/leaderboard?limit=${limit}`,
    ),
  global: (timeframe: 'weekly' | 'monthly' | 'alltime' = 'alltime', limit = 50) =>
    apiRequest<{ timeframe: string; leaderboard: LeaderboardUser[] }>(
      `/api/leaderboard?timeframe=${timeframe}&limit=${limit}`,
    ),
};

export const chatApi = {
  list: (idOrSlug: string, limit = 50) =>
    apiRequest<{ matchId: string; matchSlug: string; messages: ChatMessage[] }>(
      `/api/matches/${encodeURIComponent(idOrSlug)}/chat?limit=${limit}`,
    ),
  send: (idOrSlug: string, text: string) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(idOrSlug)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      },
    ),
  broadcast: (idOrSlug: string, text: string) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(idOrSlug)}/broadcast`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      },
    ),
  remove: (messageId: string) =>
    apiRequest<{ deleted: boolean; messageId: string }>(
      `/api/chat/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' },
    ),
};
