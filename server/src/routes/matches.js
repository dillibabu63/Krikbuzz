import { Router } from 'express';

export function createMatchesRouter({ matchService, auth }) {
  const router = Router();

  router.get('/matches', (_req, res) => {
    const matches = matchService.listMatches();
    res.json({ matches });
  });

  router.get('/matches/:id', (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const scorecard = matchService.getScorecard(match.id);
    const summaries = matchService.getSummaries(match.id, match.currentCycle);
    res.json({ match, scorecard, summaries });
  });

  router.get('/matches/:id/balls', (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const sinceRaw = req.query.since;
    const since = sinceRaw !== undefined ? Math.max(0, Number.parseInt(String(sinceRaw), 10) || 0) : 0;
    const balls = matchService.getBallsSince(match.id, since);
    res.json({
      matchId: match.id,
      since,
      latestSeq: match.lastSeq,
      balls,
    });
  });

  // Admin-only manual delivery simulation
  router.post('/matches/:id/simulate', auth.requireAdmin, async (req, res) => {
    try {
      const match = matchService.getMatch(req.params.id);
      if (!match) {
        return res.status(404).json({ error: 'Match not found.' });
      }
      const action = req.body?.action;
      if (action === 'reset') {
        const result = await matchService.startNewCycle(match.id);
        return res.json({ status: 'reset', ...result });
      }

      const count = Math.max(1, Math.min(36, Number.parseInt(req.body?.count, 10) || 1));
      const spec = req.body?.outcome || req.body;
      const hasCustomSpec =
        spec &&
        (spec.runs !== undefined ||
          spec.runsOffBat !== undefined ||
          spec.extraType !== undefined ||
          spec.isWicket !== undefined);

      const results = [];
      for (let i = 0; i < count; i++) {
        const recorded = await matchService.recordBall(
          match.id,
          hasCustomSpec ? spec : null
        );
        results.push(recorded);
      }

      const latest = results[results.length - 1];
      return res.status(201).json({
        simulated: results.length,
        ball: latest.ball,
        balls: results.map((r) => r.ball),
        scorecard: latest.scorecard,
        scoredPredictions: results.flatMap((r) => r.scoredPredictions),
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  return router;
}
