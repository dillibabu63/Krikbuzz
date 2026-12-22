import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOvers,
  calculateRunRate,
  bucketForRuns,
  scorePrediction,
  computeInningsStats,
} from '../../src/lib/cricket.js';

test('formatOvers counts legal balls only', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(13), '2.1');
  assert.equal(formatOvers(36), '6.0');
});

test('calculateRunRate handles zero legal balls and rounds accurately', () => {
  assert.equal(calculateRunRate(0, 0), 0);
  assert.equal(calculateRunRate(10, 6), 10);
  assert.equal(calculateRunRate(15, 10), 9);
  assert.equal(calculateRunRate(14, 9), 9.33);
});

test('prediction buckets and scoring award 10 exact, 3 adjacent, 0 miss', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(24), '11+');

  assert.equal(scorePrediction('0-5', 4).points, 10);
  assert.equal(scorePrediction('6-10', 8).points, 10);
  assert.equal(scorePrediction('11+', 15).points, 10);
  assert.equal(scorePrediction('0-5', 7).points, 3);
  assert.equal(scorePrediction('11+', 9).points, 3);
  assert.equal(scorePrediction('6-10', 3).points, 3);
  assert.equal(scorePrediction('6-10', 14).points, 3);
  assert.equal(scorePrediction('0-5', 12).points, 0);
  assert.equal(scorePrediction('11+', 2).points, 0);
});

test('computeInningsStats handles wides/no-balls without incrementing legal overs', () => {
  const balls = [
    {
      seq: 1, innings: 1, overNumber: 1, ballInOver: 1, overLabel: '0.1', isLegal: true,
      batter: 'A', nonStriker: 'B', bowler: 'X', runsOffBat: 4, extras: 0, extraType: null,
      totalRuns: 4, isWicket: false, displayLabel: '4',
    },
    {
      seq: 2, innings: 1, overNumber: 1, ballInOver: 2, overLabel: '0.2*', isLegal: false,
      batter: 'A', nonStriker: 'B', bowler: 'X', runsOffBat: 0, extras: 1, extraType: 'WD',
      totalRuns: 1, isWicket: false, displayLabel: 'WD',
    },
    {
      seq: 3, innings: 1, overNumber: 1, ballInOver: 3, overLabel: '0.2*', isLegal: false,
      batter: 'A', nonStriker: 'B', bowler: 'X', runsOffBat: 6, extras: 1, extraType: 'NB',
      totalRuns: 7, isWicket: false, displayLabel: '7NB',
    },
    {
      seq: 4, innings: 1, overNumber: 1, ballInOver: 4, overLabel: '0.2', isLegal: true,
      batter: 'A', nonStriker: 'B', bowler: 'X', runsOffBat: 0, extras: 0, extraType: null,
      totalRuns: 0, isWicket: true, dismissalType: 'bowled', dismissedBatter: 'A', displayLabel: 'W',
    },
  ];

  const stats = computeInningsStats(balls, 1, 'Team A', 'Team B', 6);
  assert.equal(stats.runs, 12);
  assert.equal(stats.wickets, 1);
  assert.equal(stats.legalBalls, 2);
  assert.equal(stats.overs, '0.2');
  assert.equal(stats.extras.total, 2);
  assert.equal(stats.extras.wides, 1);
  assert.equal(stats.extras.noBalls, 1);
  assert.equal(stats.fours, 1);
  assert.equal(stats.sixes, 1);
  assert.equal(stats.batters.find((b) => b.name === 'A').runs, 10);
  assert.equal(stats.batters.find((b) => b.name === 'A').balls, 3); // WD does not count as ball faced
  assert.equal(stats.bowlers.find((b) => b.name === 'X').wickets, 1);
  assert.equal(stats.bowlers.find((b) => b.name === 'X').runsConceded, 12);
});
