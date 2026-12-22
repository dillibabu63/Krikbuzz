import { useCallback, useRef, useState } from 'react';
import type { BallEvent } from '../types';

const PREF_KEY = 'krikbuzz_wicket_alerts';

export function useNotifications() {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState<boolean>(() => {
    if (!supported) return false;
    return Notification.permission === 'granted' && localStorage.getItem(PREF_KEY) === 'true';
  });
  const notifiedSeqRef = useRef<Set<number>>(new Set());

  const toggle = useCallback(async () => {
    if (!supported) return false;
    if (enabled) {
      setEnabled(false);
      localStorage.setItem(PREF_KEY, 'false');
      return false;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm === 'granted') {
      setEnabled(true);
      localStorage.setItem(PREF_KEY, 'true');
      return true;
    }
    setEnabled(false);
    localStorage.setItem(PREF_KEY, 'false');
    return false;
  }, [enabled, supported]);

  const notifyWicket = useCallback(
    async (ball: BallEvent) => {
      if (!enabled || !supported || Notification.permission !== 'granted') return;
      if (notifiedSeqRef.current.has(ball.seq)) return;
      notifiedSeqRef.current.add(ball.seq);

      const title = `WICKET! ${ball.dismissedBatter || ball.batter} out`;
      const body = `${ball.overLabel} · b ${ball.bowler} (${ball.dismissalType || 'out'}) · ${ball.battingTeam}`;

      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg?.showNotification) {
          await reg.showNotification(title, {
            body,
            icon: '/icon-192.svg',
            badge: '/icon-192.svg',
            tag: `wicket-${ball.matchId}-${ball.seq}`,
          });
          return;
        }
        new Notification(title, { body, icon: '/icon-192.svg' });
      } catch {
        // Silently ignore if browser blocks background notification
      }
    },
    [enabled, supported]
  );

  return { supported, enabled, toggle, notifyWicket };
}
