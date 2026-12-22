import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchSummary,
  Scorecard,
} from '../types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface Options {
  matchId: string;
  onLiveWicket?: (ball: BallEvent) => void;
  onPredictionsScored?: (over: number, innings: number) => void;
}

export function useMatchSocket({ matchId, onLiveWicket, onPredictionsScored }: Options) {
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [replayedCount, setReplayedCount] = useState(0);
  const [lastSeq, setLastSeq] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const lastSeqRef = useRef(0);
  const retryRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const onWicketRef = useRef(onLiveWicket);
  const onScoredRef = useRef(onPredictionsScored);
  onWicketRef.current = onLiveWicket;
  onScoredRef.current = onPredictionsScored;

  // Reset state cleanly when switching matches
  useEffect(() => {
    lastSeqRef.current = 0;
    setLastSeq(0);
    setBalls([]);
    setSummaries([]);
    setScorecard(null);
    setChat([]);
    setLeaderboard([]);
    seenChatIdsRef.current.clear();
    setReplayedCount(0);
    setError(null);
  }, [matchId]);

  const appendChat = useCallback((msg: ChatMessage) => {
    if (seenChatIdsRef.current.has(msg.id)) return;
    seenChatIdsRef.current.add(msg.id);
    setChat((prev) => [...prev.slice(-149), msg]);
  }, []);

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;

    const connect = () => {
      if (closed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      const configuredWs = (import.meta.env.VITE_WS_URL || '').replace(/\/+$/, '');
      const configuredApi = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
      const wsBase = configuredWs
        ? configuredWs
        : configuredApi
          ? configuredApi.replace(/^http/, 'ws')
          : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
      const url = `${wsBase}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      setStatus(retryRef.current > 0 ? 'reconnecting' : 'connecting');

      ws = new WebSocket(url);

      ws.onopen = () => {
        retryRef.current = 0;
        setStatus('live');
        setError(null);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'init') {
            if (msg.match) setMatch(msg.match);
            if (msg.scorecard) setScorecard(msg.scorecard);
            if (Array.isArray(msg.summaries)) setSummaries(msg.summaries);
            return;
          }

          if (msg.type === 'ball') {
            const ball: BallEvent = msg.ball;
            if (!ball || ball.seq <= lastSeqRef.current) return;

            lastSeqRef.current = ball.seq;
            setLastSeq(ball.seq);

            if (msg.replayed) {
              setReplayedCount((c) => c + 1);
            } else if (typeof msg.serverTs === 'number') {
              setLatencyMs(Math.max(0, Date.now() - msg.serverTs));
            }

            if (msg.scorecard) {
              setScorecard(msg.scorecard);
            }

            setBalls((prev) => {
              if (prev.some((b) => b.seq === ball.seq)) return prev;
              // Keep newest first for crisp broadcast feed, capped for smooth scrolling
              return [ball, ...prev].slice(0, 120);
            });

            if (ball.isWicket && !msg.replayed) {
              onWicketRef.current?.(ball);
            }
            return;
          }

          if (msg.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq
                  ? { ...b, commentary: msg.commentary, commentarySource: msg.source }
                  : b
              )
            );
            return;
          }

          if (msg.type === 'chat' && msg.message) {
            appendChat(msg.message);
            return;
          }

          if (msg.type === 'prediction_scored') {
            if (Array.isArray(msg.leaderboard)) {
              setLeaderboard(msg.leaderboard);
            }
            onScoredRef.current?.(msg.over, msg.innings);
            return;
          }

          if (msg.type === 'innings_summary' && msg.summary) {
            setSummaries((prev) => {
              const filtered = prev.filter(
                (s) => !(s.cycle === msg.summary.cycle && s.innings === msg.summary.innings)
              );
              return [...filtered, msg.summary];
            });
            return;
          }

          if (msg.type === 'innings_start' && msg.scorecard) {
            setScorecard(msg.scorecard);
            return;
          }

          if (msg.type === 'match_reset' && msg.scorecard) {
            setScorecard(msg.scorecard);
            setBalls([]);
            setSummaries([]);
            return;
          }

          if (msg.type === 'error') {
            setError(msg.message || 'Stream error');
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (closed) return;
        if (!navigator.onLine) {
          setStatus('offline');
          return;
        }
        setStatus('reconnecting');
        const delay = Math.min(8000, 600 * Math.pow(1.6, retryRef.current));
        retryRef.current += 1;
        timerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      retryRef.current = 0;
      if (ws?.readyState !== WebSocket.OPEN) connect();
    };
    const handleOffline = () => {
      setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      closed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (timerRef.current) clearTimeout(timerRef.current);
      ws?.close();
    };
  }, [matchId, appendChat]);

  return {
    status,
    match,
    scorecard,
    balls,
    chat,
    setChat,
    appendChat,
    leaderboard,
    setLeaderboard,
    summaries,
    latencyMs,
    replayedCount,
    lastSeq,
    error,
  };
}
