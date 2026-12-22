import crypto from 'node:crypto';
import { parseMatchRow } from '../db/index.js';
import {
  buildMatchFacts,
  computeMatchScorecard,
  formatOvers,
  parseBallRow,
  scorePrediction,
} from '../lib/cricket.js';
import { generateBallCommentary } from '../lib/ai/commentary.js';
import { generateInningsSummary } from '../lib/ai/summary.js';

const DISMISSAL_TYPES = ['caught', 'bowled', 'lbw', 'caught', 'caught', 'run out', 'stumped'];

export function createMatchService({ db, eventBus }) {
  const getMatchStmt = db.prepare('SELECT * FROM matches WHERE id = ?');
  const listMatchesStmt = db.prepare('SELECT * FROM matches ORDER BY auto_simulate DESC, id ASC');
  const getCycleBallsStmt = db.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC'
  );
  const getBallsSinceStmt = db.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC'
  );
  const getCycleSummariesStmt = db.prepare(
    'SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC'
  );
  const insertBallStmt = db.prepare(`
    INSERT INTO balls (
      match_id, cycle, seq, innings, over_number, ball_in_over, is_legal,
      batting_team, bowling_team, batter, non_striker, bowler,
      runs_off_bat, extras, extra_type, total_runs,
      is_wicket, dismissal_type, dismissed_batter, fielder,
      display_label, over_label, commentary, commentary_source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateBallCommentaryStmt = db.prepare(
    'UPDATE balls SET commentary = ?, commentary_source = ? WHERE match_id = ? AND seq = ?'
  );
  const updateMatchStateStmt = db.prepare(`
    UPDATE matches
    SET status = ?, current_cycle = ?, current_innings = ?, last_seq = ?, result_text = ?, updated_at = ?
    WHERE id = ?
  `);
  const getPendingPredictionsForOverStmt = db.prepare(`
    SELECT * FROM predictions
    WHERE match_id = ? AND cycle = ? AND innings = ? AND over_number = ? AND status = 'pending'
  `);
  const scorePredictionStmt = db.prepare(`
    UPDATE predictions
    SET actual_runs = ?, actual_bucket = ?, points = ?, status = 'scored', scored_at = ?
    WHERE id = ?
  `);
  const getOverRunsStmt = db.prepare(`
    SELECT COALESCE(SUM(total_runs), 0) AS runs, COUNT(*) AS count
    FROM balls
    WHERE match_id = ? AND cycle = ? AND innings = ? AND over_number = ?
  `);
  const insertSummaryStmt = db.prepare(`
    INSERT OR IGNORE INTO innings_summaries (
      id, match_id, cycle, innings, batting_team, summary, highlights_json, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const getLeaderboardStmt = db.prepare(`
    SELECT
      u.id AS user_id,
      u.name AS user_name,
      COUNT(p.id) AS total_predictions,
      SUM(CASE WHEN p.status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions,
      COALESCE(SUM(CASE WHEN p.status = 'scored' THEN p.points ELSE 0 END), 0) AS points,
      SUM(CASE WHEN p.status = 'scored' AND p.points = 10 THEN 1 ELSE 0 END) AS exact_hits,
      SUM(CASE WHEN p.status = 'scored' AND p.points = 3 THEN 1 ELSE 0 END) AS adjacent_hits
    FROM predictions p
    JOIN users u ON u.id = p.user_id
    WHERE p.match_id = ?
    GROUP BY u.id, u.name
    ORDER BY points DESC, exact_hits DESC, adjacent_hits DESC, user_name ASC
  `);

  function channelFor(matchId) {
    return `match:${matchId}`;
  }

  function getMatch(matchId) {
    return parseMatchRow(getMatchStmt.get(matchId));
  }

  function listMatches() {
    return listMatchesStmt.all().map((row) => {
      const m = parseMatchRow(row);
      const balls = getCycleBalls(m.id, m.currentCycle);
      const scorecard = computeMatchScorecard(m, balls);
      return {
        ...m,
        scorecard: {
          currentInnings: scorecard.currentInnings,
          battingTeam: scorecard.battingTeam,
          bowlingTeam: scorecard.bowlingTeam,
          runs: scorecard.runs,
          wickets: scorecard.wickets,
          overs: scorecard.overs,
          maxOvers: scorecard.maxOvers,
          runRate: scorecard.runRate,
          target: scorecard.target,
          runsNeeded: scorecard.runsNeeded,
          ballsRemaining: scorecard.ballsRemaining,
          requiredRunRate: scorecard.requiredRunRate,
          lastSeq: scorecard.lastSeq,
          status: scorecard.status,
          resultText: scorecard.resultText,
        },
      };
    });
  }

  function getCycleBalls(matchId, cycle) {
    return getCycleBallsStmt.all(matchId, cycle).map(parseBallRow);
  }

  function getBallsSince(matchId, since = 0) {
    const safeSince = Math.max(0, Number.parseInt(since, 10) || 0);
    if (safeSince === 0) {
      const match = getMatch(matchId);
      if (!match) return [];
      return getCycleBalls(matchId, match.currentCycle);
    }
    return getBallsSinceStmt.all(matchId, safeSince).map(parseBallRow);
  }

  function getSummaries(matchId, cycle) {
    return getCycleSummariesStmt.all(matchId, cycle).map((row) => ({
      id: row.id,
      matchId: row.match_id,
      cycle: row.cycle,
      innings: row.innings,
      battingTeam: row.batting_team,
      summary: row.summary,
      highlights: JSON.parse(row.highlights_json),
      source: row.source,
      createdAt: row.created_at,
    }));
  }

  function getScorecard(matchId) {
    const match = getMatch(matchId);
    if (!match) return null;
    const balls = getCycleBalls(matchId, match.currentCycle);
    return computeMatchScorecard(match, balls);
  }

  function getMatchFacts(matchId) {
    const match = getMatch(matchId);
    if (!match) return null;
    const balls = getCycleBalls(matchId, match.currentCycle);
    const scorecard = computeMatchScorecard(match, balls);
    return {
      match,
      scorecard,
      balls,
      facts: buildMatchFacts(match, scorecard, balls),
    };
  }

  function getLeaderboard(matchId) {
    const rows = getLeaderboardStmt.all(matchId);
    return rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.user_id,
      name: row.user_name,
      points: Number(row.points) || 0,
      totalPredictions: Number(row.total_predictions) || 0,
      scoredPredictions: Number(row.scored_predictions) || 0,
      exactHits: Number(row.exact_hits) || 0,
      adjacentHits: Number(row.adjacent_hits) || 0,
      accuracy:
        row.scored_predictions > 0
          ? Number((((Number(row.exact_hits) || 0) * 100) / Number(row.scored_predictions)).toFixed(1))
          : 0,
    }));
  }

  function scoreOverPredictions(matchId, cycle, innings, overNumber) {
    const pending = getPendingPredictionsForOverStmt.all(matchId, cycle, innings, overNumber);
    if (pending.length === 0) return [];
    const { runs } = getOverRunsStmt.get(matchId, cycle, innings, overNumber);
    const now = new Date().toISOString();
    const scored = [];
    for (const pred of pending) {
      const result = scorePrediction(pred.bucket, runs);
      scorePredictionStmt.run(runs, result.actualBucket, result.points, now, pred.id);
      scored.push({
        id: pred.id,
        userId: pred.user_id,
        innings,
        over: overNumber,
        bucket: pred.bucket,
        actualRuns: runs,
        actualBucket: result.actualBucket,
        points: result.points,
        outcome: result.outcome,
      });
    }
    return scored;
  }

  function chooseRealisticOutcome(scorecard, match) {
    const ballsRemaining = match.maxOvers * 6 - scorecard.legalBalls;
    const isDeath = ballsRemaining <= 12;
    const r = Math.random();

    if (r < 0.05) return { extraType: 'WD', extras: 1, runsOffBat: 0, isWicket: false };
    if (r < 0.075) {
      const batHit = Math.random() < 0.4 ? 4 : Math.random() < 0.5 ? 1 : 0;
      return { extraType: 'NB', extras: 1, runsOffBat: batHit, isWicket: false };
    }
    if (r < 0.095) return { extraType: 'LB', extras: Math.random() < 0.7 ? 1 : 2, runsOffBat: 0, isWicket: false };
    if (r < (isDeath ? 0.165 : 0.145)) {
      const dismissalType = DISMISSAL_TYPES[Math.floor(Math.random() * DISMISSAL_TYPES.length)];
      return { extraType: null, extras: 0, runsOffBat: 0, isWicket: true, dismissalType };
    }
    if (r < 0.36) return { extraType: null, extras: 0, runsOffBat: 0, isWicket: false };
    if (r < 0.64) return { extraType: null, extras: 0, runsOffBat: 1, isWicket: false };
    if (r < 0.76) return { extraType: null, extras: 0, runsOffBat: 2, isWicket: false };
    if (r < 0.78) return { extraType: null, extras: 0, runsOffBat: 3, isWicket: false };
    if (r < (isDeath ? 0.91 : 0.92)) return { extraType: null, extras: 0, runsOffBat: 4, isWicket: false };
    return { extraType: null, extras: 0, runsOffBat: 6, isWicket: false };
  }

  function normalizeManualSpec(spec = {}) {
    const rawExtra = spec.extraType ? String(spec.extraType).toUpperCase() : null;
    const validExtras = ['WD', 'NB', 'B', 'LB'];
    const extraType = validExtras.includes(rawExtra) ? rawExtra : null;

    let extras = Number.isFinite(Number(spec.extras)) ? Math.max(0, Math.floor(Number(spec.extras))) : 0;
    let runsOffBat = Number.isFinite(Number(spec.runsOffBat ?? spec.runs))
      ? Math.max(0, Math.min(6, Math.floor(Number(spec.runsOffBat ?? spec.runs))))
      : 0;

    if (extraType === 'WD' || extraType === 'NB') {
      extras = extras || 1;
      if (extraType === 'WD') runsOffBat = 0;
    } else if (extraType === 'B' || extraType === 'LB') {
      extras = extras || Math.max(1, runsOffBat);
      runsOffBat = 0;
    }

    const isWicket = Boolean(spec.isWicket) && extraType !== 'WD' && extraType !== 'NB';
    const dismissalType = isWicket ? spec.dismissalType || 'caught' : null;
    return { extraType, extras, runsOffBat, isWicket, dismissalType };
  }

  function formatDisplayLabel(runsOffBat, extras, extraType, isWicket) {
    if (isWicket) return 'W';
    if (extraType === 'WD') return extras > 1 ? `${extras}WD` : 'WD';
    if (extraType === 'NB') return runsOffBat > 0 ? `${runsOffBat + extras}NB` : 'NB';
    if (extraType === 'B') return `${extras}B`;
    if (extraType === 'LB') return `${extras}LB`;
    return String(runsOffBat);
  }

  /**
   * Starts a brand new cycle of a match (used when `demo` finishes and loops forever).
   * Crucially, `last_seq` NEVER resets — it remains strictly monotonically increasing forever!
   */
  async function startNewCycle(matchId) {
    const match = getMatch(matchId);
    if (!match) return null;
    const now = new Date().toISOString();
    const nextCycle = match.currentCycle + 1;
    updateMatchStateStmt.run('live', nextCycle, 1, match.lastSeq, null, now, matchId);
    const updatedMatch = getMatch(matchId);
    const scorecard = computeMatchScorecard(updatedMatch, []);
    await eventBus.publish(channelFor(matchId), {
      type: 'match_reset',
      matchId,
      cycle: nextCycle,
      lastSeq: updatedMatch.lastSeq,
      scorecard,
      timestamp: now,
    });
    return { match: updatedMatch, scorecard };
  }

  /**
   * Transition from innings_break to innings 2.
   */
  async function startSecondInnings(matchId) {
    const match = getMatch(matchId);
    if (!match) return null;
    const now = new Date().toISOString();
    updateMatchStateStmt.run('live', match.currentCycle, 2, match.lastSeq, null, now, matchId);
    const updatedMatch = getMatch(matchId);
    const balls = getCycleBalls(matchId, updatedMatch.currentCycle);
    const scorecard = computeMatchScorecard(updatedMatch, balls);
    await eventBus.publish(channelFor(matchId), {
      type: 'innings_start',
      matchId,
      innings: 2,
      scorecard,
      timestamp: now,
    });
    return { match: updatedMatch, scorecard };
  }

  /**
   * Records one delivery transactionally with the next monotonic seq,
   * updates match state, scores completed over predictions, broadcasts IMMEDIATELY
   * over WebSocket/Redis, and triggers async AI commentary + G2 innings summary.
   */
  async function recordBall(matchId, manualSpec = null) {
    let match = getMatch(matchId);
    if (!match) {
      const err = new Error('Match not found');
      err.status = 404;
      throw err;
    }

    // If match is paused at innings break or completed, advance cleanly on manual/auto simulate
    if (match.status === 'innings_break') {
      await startSecondInnings(matchId);
      match = getMatch(matchId);
    } else if (match.status === 'completed') {
      await startNewCycle(matchId);
      match = getMatch(matchId);
    }

    const cycleBalls = getCycleBalls(matchId, match.currentCycle);
    const prevScorecard = computeMatchScorecard(match, cycleBalls);
    const activeInn = match.currentInnings === 2 ? prevScorecard.innings2 : prevScorecard.innings1;

    const outcome =
      manualSpec && Object.keys(manualSpec).length > 0
        ? normalizeManualSpec(manualSpec)
        : chooseRealisticOutcome(prevScorecard, match);

    const isLegal = outcome.extraType !== 'WD' && outcome.extraType !== 'NB';
    const nextLegalTotal = activeInn.legalBalls + (isLegal ? 1 : 0);
    const overNumber = activeInn.activeOverNumber;
    const deliveriesInOver = cycleBalls.filter(
      (b) => b.innings === match.currentInnings && b.overNumber === overNumber
    ).length;
    const ballInOver = deliveriesInOver + 1;
    const overLabel = isLegal ? formatOvers(nextLegalTotal) : `${overNumber - 1}.${(activeInn.legalBalls % 6) + 1}*`;

    const battingPlayers = match.currentInnings === 2 ? match.teamBPlayers : match.teamAPlayers;
    const bowlingPlayers = match.currentInnings === 2 ? match.teamAPlayers : match.teamBPlayers;
    const fielder = outcome.isWicket
      ? bowlingPlayers[Math.floor(Math.random() * bowlingPlayers.length)]?.name || 'Fielder'
      : null;

    const totalRuns = outcome.runsOffBat + outcome.extras;
    const displayLabel = formatDisplayLabel(
      outcome.runsOffBat,
      outcome.extras,
      outcome.extraType,
      outcome.isWicket
    );

    const nextSeq = match.lastSeq + 1;
    const now = new Date().toISOString();

    const batter = manualSpec?.batter || prevScorecard.striker || battingPlayers[0].name;
    const nonStriker = prevScorecard.nonStriker || battingPlayers[1].name;
    const bowler = manualSpec?.bowler || prevScorecard.bowler || bowlingPlayers[0].name;
    const dismissedBatter = outcome.isWicket ? batter : null;

    // Determine post-ball innings/match transition
    const newRuns = activeInn.runs + totalRuns;
    const newWickets = activeInn.wickets + (outcome.isWicket ? 1 : 0);
    const inningsAllOut = newWickets >= match.maxWickets;
    const inningsOversDone = nextLegalTotal >= match.maxOvers * 6;
    const overCompleted = isLegal && nextLegalTotal % 6 === 0;
    const targetChased =
      match.currentInnings === 2 &&
      prevScorecard.target !== null &&
      newRuns >= prevScorecard.target;

    let nextStatus = match.status;
    let nextInnings = match.currentInnings;
    let resultText = match.resultText;
    let inningsEnded = null;

    if (match.currentInnings === 1 && (inningsAllOut || inningsOversDone)) {
      nextStatus = 'innings_break';
      inningsEnded = 1;
    } else if (match.currentInnings === 2 && (targetChased || inningsAllOut || inningsOversDone)) {
      nextStatus = 'completed';
      inningsEnded = 2;
      if (targetChased) {
        const wktsLeft = match.maxWickets - newWickets;
        resultText = `${match.teamB} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
      } else if (newRuns === prevScorecard.innings1.runs) {
        resultText = 'Match tied!';
      } else {
        const runMargin = prevScorecard.innings1.runs - newRuns;
        resultText = `${match.teamA} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
      }
    }

    let scoredPredictions = [];
    let insertedBallRow;

    db.exec('BEGIN IMMEDIATE');
    try {
      const info = insertBallStmt.run(
        matchId,
        match.currentCycle,
        nextSeq,
        match.currentInnings,
        overNumber,
        ballInOver,
        isLegal ? 1 : 0,
        activeInn.battingTeam,
        activeInn.bowlingTeam,
        batter,
        nonStriker,
        bowler,
        outcome.runsOffBat,
        outcome.extras,
        outcome.extraType ?? null,
        totalRuns,
        outcome.isWicket ? 1 : 0,
        outcome.dismissalType ?? null,
        dismissedBatter ?? null,
        fielder ?? null,
        displayLabel,
        overLabel,
        null,
        null,
        now
      );

      updateMatchStateStmt.run(
        nextStatus,
        match.currentCycle,
        nextInnings,
        nextSeq,
        resultText,
        now,
        matchId
      );

      // Score predictions if this over finished or innings ended mid-over
      if (overCompleted || inningsEnded !== null) {
        scoredPredictions = scoreOverPredictions(
          matchId,
          match.currentCycle,
          match.currentInnings,
          overNumber
        );
      }

      insertedBallRow = db.prepare('SELECT * FROM balls WHERE id = ?').get(Number(info.lastInsertRowid));
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const ball = parseBallRow(insertedBallRow);
    const updatedMatch = getMatch(matchId);
    const updatedBalls = [...cycleBalls, ball];
    const scorecard = computeMatchScorecard(updatedMatch, updatedBalls);

    // 1. Broadcast the ball IMMEDIATELY (never blocked by AI commentary!)
    const serverTs = Date.now();
    await eventBus.publish(channelFor(matchId), {
      type: 'ball',
      matchId,
      seq: ball.seq,
      ball,
      scorecard,
      serverTs,
    });

    // 2. Broadcast scored predictions & updated leaderboard if any predictions settled
    if (scoredPredictions.length > 0) {
      const leaderboard = getLeaderboard(matchId);
      await eventBus.publish(channelFor(matchId), {
        type: 'prediction_scored',
        matchId,
        innings: match.currentInnings,
        over: overNumber,
        scored: scoredPredictions,
        leaderboard,
        serverTs: Date.now(),
      });
    }

    // 3. Fire-and-forget async AI commentary (M6a) — NEVER blocks the live ball feed
    generateBallCommentary(ball, scorecard)
      .then(async (commentary) => {
        updateBallCommentaryStmt.run(commentary.text, commentary.source, matchId, ball.seq);
        await eventBus.publish(channelFor(matchId), {
          type: 'commentary',
          matchId,
          seq: ball.seq,
          commentary: commentary.text,
          source: commentary.source,
          serverTs: Date.now(),
        });
      })
      .catch((err) => {
        console.error('[Commentary] async error:', err.message);
      });

    // 4. Fire-and-forget AI innings summary with 3 highlights (G2)
    if (inningsEnded !== null) {
      const innStats = inningsEnded === 1 ? scorecard.innings1 : scorecard.innings2;
      const targetForSummary = inningsEnded === 1 ? innStats.runs + 1 : scorecard.target;
      generateInningsSummary(innStats, targetForSummary)
        .then(async (generated) => {
          const summaryObj = {
            id: crypto.randomUUID(),
            matchId,
            cycle: updatedMatch.currentCycle,
            innings: inningsEnded,
            battingTeam: innStats.battingTeam,
            summary: generated.summary,
            highlights: generated.highlights,
            source: generated.source,
            createdAt: new Date().toISOString(),
          };
          insertSummaryStmt.run(
            summaryObj.id,
            summaryObj.matchId,
            summaryObj.cycle,
            summaryObj.innings,
            summaryObj.battingTeam,
            summaryObj.summary,
            JSON.stringify(summaryObj.highlights),
            summaryObj.source,
            summaryObj.createdAt
          );
          await eventBus.publish(channelFor(matchId), {
            type: 'innings_summary',
            matchId,
            summary: summaryObj,
            serverTs: Date.now(),
          });
        })
        .catch((err) => {
          console.error('[InningsSummary] async error:', err.message);
        });
    }

    return { ball, scorecard, scoredPredictions, inningsEnded };
  }

  return {
    channelFor,
    getMatch,
    listMatches,
    getCycleBalls,
    getBallsSince,
    getSummaries,
    getScorecard,
    getMatchFacts,
    getLeaderboard,
    recordBall,
    startNewCycle,
    startSecondInnings,
  };
}
