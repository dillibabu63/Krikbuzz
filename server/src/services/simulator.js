/**
 * Always-live ball simulator driving the `demo` match forever.
 * Emits at least one delivery every `intervalMs` (default 2500ms <= 3000ms),
 * pausing briefly for innings break and match completion before looping seamlessly.
 * `seq` strictly increases forever across match cycles.
 */
export function startBallSimulator({ matchService, matchId = 'demo', intervalMs = 2500 }) {
  let timer = null;
  let running = false;
  let busy = false;
  let breakTicksRemaining = 0;

  async function tick() {
    if (!running || busy) return;
    busy = true;
    try {
      const match = matchService.getMatch(matchId);
      if (!match) return;

      if (match.status === 'innings_break') {
        if (breakTicksRemaining <= 0) {
          breakTicksRemaining = 2; // ~5s innings break so fans see G2 AI summary
          return;
        }
        breakTicksRemaining -= 1;
        if (breakTicksRemaining === 0) {
          await matchService.startSecondInnings(matchId);
          await matchService.recordBall(matchId);
        }
        return;
      }

      if (match.status === 'completed') {
        if (breakTicksRemaining <= 0) {
          breakTicksRemaining = 3; // ~7.5s match result banner before looping
          return;
        }
        breakTicksRemaining -= 1;
        if (breakTicksRemaining === 0) {
          await matchService.startNewCycle(matchId);
          await matchService.recordBall(matchId);
        }
        return;
      }

      await matchService.recordBall(matchId);
    } catch (err) {
      console.error(`[Simulator:${matchId}] Tick failed:`, err.message);
    } finally {
      busy = false;
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      // Fire an immediate first delivery if match has no balls yet
      const match = matchService.getMatch(matchId);
      if (match && match.lastSeq === 0) {
        tick();
      }
      timer = setInterval(tick, intervalMs);
      if (timer.unref) timer.unref();
      console.log(`[Simulator] Started live feed for "${matchId}" every ${intervalMs}ms`);
    },
    stop() {
      running = false;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    isRunning() {
      return running;
    },
  };
}
