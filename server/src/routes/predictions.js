import crypto from 'node:crypto';
import { Router } from 'express';
import { PREDICTION_BUCKETS } from '../lib/cricket.js';

export function createPredictionsRouter({ db, matchService, auth }) {
  const router = Router();

  const countBallsInOverStmt = db.prepare(`
    SELECT COUNT(*) AS count
    FROM balls
    WHERE match_id = ? AND cycle = ? AND innings = ? AND over_number = ?
  `);
  const insertPredictionStmt = db.prepare(`
    INSERT INTO predictions (
      id, match_id, cycle, user_id, innings, over_number, bucket, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `);
  const listUserPredictionsStmt = db.prepare(`
    SELECT *
    FROM predictions
    WHERE match_id = ? AND user_id = ?
    ORDER BY cycle DESC, innings DESC, over_number DESC
    LIMIT 50
  `);

  router.post('/matches/:id/predictions', auth.requireAuth, (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }

    const innings = Number.parseInt(req.body?.innings, 10);
    const over = Number.parseInt(req.body?.over, 10);
    const bucket = String(req.body?.bucket || '').trim();

    if (![1, 2].includes(innings)) {
      return res.status(400).json({ error: 'innings must be 1 or 2.' });
    }
    if (!Number.isInteger(over) || over < 1 || over > match.maxOvers) {
      return res.status(400).json({
        error: `over must be an integer between 1 and ${match.maxOvers}.`,
      });
    }
    if (!PREDICTION_BUCKETS.includes(bucket)) {
      return res.status(400).json({
        error: `bucket must be one of: ${PREDICTION_BUCKETS.join(', ')}.`,
      });
    }

    // Lock checks:
    // 1. Cannot predict a completed match or an innings already finished
    if (match.status === 'completed') {
      return res.status(409).json({ error: 'Match has finished. Predictions are locked.' });
    }
    if (innings < match.currentInnings || (match.status === 'innings_break' && innings === 1)) {
      return res.status(409).json({ error: `Innings ${innings} is already complete. Predictions are locked.` });
    }

    // 2. Lock as soon as the first ball of that over has been bowled
    const { count } = countBallsInOverStmt.get(match.id, match.currentCycle, innings, over);
    if (count > 0) {
      return res.status(409).json({
        error: `Over ${over} (Innings ${innings}) has already started and is locked for predictions.`,
      });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    try {
      insertPredictionStmt.run(id, match.id, match.currentCycle, req.user.id, innings, over, bucket, now);
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        return res.status(409).json({
          error: `You have already submitted a prediction for Innings ${innings}, Over ${over}.`,
        });
      }
      throw err;
    }

    return res.status(201).json({
      prediction: {
        id,
        matchId: match.id,
        cycle: match.currentCycle,
        userId: req.user.id,
        innings,
        over,
        bucket,
        status: 'pending',
        points: null,
        actualRuns: null,
        actualBucket: null,
        createdAt: now,
      },
    });
  });

  router.get('/matches/:id/predictions', auth.requireAuth, (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const rows = listUserPredictionsStmt.all(match.id, req.user.id);
    const predictions = rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      cycle: r.cycle,
      innings: r.innings,
      over: r.over_number,
      bucket: r.bucket,
      actualRuns: r.actual_runs,
      actualBucket: r.actual_bucket,
      points: r.points,
      status: r.status,
      createdAt: r.created_at,
      scoredAt: r.scored_at,
    }));
    res.json({ matchId: match.id, predictions });
  });

  router.get('/matches/:id/leaderboard', (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const leaderboard = matchService.getLeaderboard(match.id);
    res.json({ matchId: match.id, leaderboard });
  });

  return router;
}
