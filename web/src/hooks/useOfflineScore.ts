import { useEffect, useState } from 'react';
import type { Scorecard } from '../types';

export function useOfflineScore(matchId: string, liveScorecard: Scorecard | null) {
  const key = `krikbuzz_offline_scorecard_${matchId}`;
  const [cachedScorecard, setCachedScorecard] = useState<Scorecard | null>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as Scorecard) : null;
    } catch {
      return null;
    }
  });
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      setCachedScorecard(raw ? (JSON.parse(raw) as Scorecard) : null);
    } catch {
      setCachedScorecard(null);
    }
  }, [key]);

  useEffect(() => {
    if (liveScorecard) {
      setCachedScorecard(liveScorecard);
      try {
        localStorage.setItem(key, JSON.stringify(liveScorecard));
      } catch {
        // Storage quota full
      }
    }
  }, [key, liveScorecard]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return {
    effectiveScorecard: liveScorecard || cachedScorecard,
    isUsingCache: !liveScorecard && Boolean(cachedScorecard),
    isOffline,
  };
}
