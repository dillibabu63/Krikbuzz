import type {
  AskResponse,
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchSummary,
  Prediction,
  PredictionBucket,
  Scorecard,
  User,
} from './types';

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Request failed (${res.status})`,
      res.status,
      data as Record<string, unknown>
    );
  }
  return data as T;
}

export const api = {
  signup(email: string, password: string, name: string) {
    return request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
  },
  login(email: string, password: string) {
    return request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  me(token: string) {
    return request<{ user: User }>('/api/auth/me', {}, token);
  },
  listMatches() {
    return request<{ matches: MatchSummary[] }>('/api/matches');
  },
  getMatch(matchId: string) {
    return request<{ match: MatchSummary; scorecard: Scorecard; summaries: InningsSummary[] }>(
      `/api/matches/${matchId}`
    );
  },
  getBallsSince(matchId: string, since = 0) {
    return request<{ balls: BallEvent[]; latestSeq: number }>(
      `/api/matches/${matchId}/balls?since=${since}`
    );
  },
  getLeaderboard(matchId: string) {
    return request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`);
  },
  getPredictions(matchId: string, token: string) {
    return request<{ predictions: Prediction[] }>(`/api/matches/${matchId}/predictions`, {}, token);
  },
  submitPrediction(
    matchId: string,
    payload: { innings: 1 | 2; over: number; bucket: PredictionBucket },
    token: string
  ) {
    return request<{ prediction: Prediction }>(
      `/api/matches/${matchId}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },
  getChat(matchId: string) {
    return request<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`);
  },
  sendChat(matchId: string, text: string, token: string) {
    return request<{ message: ChatMessage; remainingQuota: number }>(
      `/api/matches/${matchId}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    );
  },
  askMatch(matchId: string, question: string, token?: string | null) {
    return request<AskResponse>(
      `/api/matches/${matchId}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) },
      token
    );
  },
  simulate(
    matchId: string,
    payload: Record<string, unknown>,
    token: string
  ) {
    return request<{ simulated: number; ball: BallEvent; scorecard: Scorecard }>(
      `/api/matches/${matchId}/simulate`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },
};
