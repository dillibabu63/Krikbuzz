export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

export function formatOvers(legalBalls) {
  const safe = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const completed = Math.floor(safe / 6);
  const rem = safe % 6;
  return `${completed}.${rem}`;
}

export function calculateRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  const predIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) {
    return { actualBucket, points: 0, outcome: 'miss' };
  }
  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return { actualBucket, points: 10, outcome: 'exact' };
  if (diff === 1) return { actualBucket, points: 3, outcome: 'adjacent' };
  return { actualBucket, points: 0, outcome: 'miss' };
}

export function parseBallRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    matchId: row.match_id,
    cycle: row.cycle,
    seq: row.seq,
    innings: row.innings,
    overNumber: row.over_number,
    ballInOver: row.ball_in_over,
    overLabel: row.over_label,
    isLegal: Boolean(row.is_legal),
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runsOffBat: row.runs_off_bat,
    extras: row.extras,
    extraType: row.extra_type || null,
    totalRuns: row.total_runs,
    isWicket: Boolean(row.is_wicket),
    dismissalType: row.dismissal_type || null,
    dismissedBatter: row.dismissed_batter || null,
    fielder: row.fielder || null,
    displayLabel: row.display_label,
    commentary: row.commentary || null,
    commentarySource: row.commentary_source || null,
    createdAt: row.created_at,
  };
}

export function computeInningsStats(balls, inningsNumber, teamName, bowlingTeamName, maxOvers) {
  const innBalls = balls.filter((b) => b.innings === inningsNumber);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const battersMap = new Map();
  const bowlersMap = new Map();
  const oversMap = new Map();
  const fallOfWickets = [];

  const ensureBatter = (name) => {
    if (!battersMap.has(name)) {
      battersMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: 'not out',
      });
    }
    return battersMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
        economy: 0,
      });
    }
    return bowlersMap.get(name);
  };

  for (const b of innBalls) {
    runs += b.totalRuns;
    if (b.isLegal) legalBalls += 1;
    if (b.runsOffBat === 4) fours += 1;
    if (b.runsOffBat === 6) sixes += 1;

    if (b.extras > 0) {
      extras.total += b.extras;
      if (b.extraType === 'WD') extras.wides += b.extras;
      else if (b.extraType === 'NB') extras.noBalls += b.extras;
      else if (b.extraType === 'B') extras.byes += b.extras;
      else if (b.extraType === 'LB') extras.legByes += b.extras;
    }

    // Batter stats
    const bat = ensureBatter(b.batter);
    ensureBatter(b.nonStriker);
    if (b.extraType !== 'WD') {
      bat.balls += 1;
    }
    bat.runs += b.runsOffBat;
    if (b.runsOffBat === 4) bat.fours += 1;
    if (b.runsOffBat === 6) bat.sixes += 1;
    bat.strikeRate = bat.balls > 0 ? Number(((bat.runs * 100) / bat.balls).toFixed(1)) : 0;

    // Bowler stats
    const bowl = ensureBowler(b.bowler);
    if (b.isLegal) bowl.legalBalls += 1;
    bowl.overs = formatOvers(bowl.legalBalls);
    if (b.extraType !== 'B' && b.extraType !== 'LB') {
      bowl.runsConceded += b.totalRuns;
    }
    if (b.extraType === 'WD') bowl.wides += 1;
    if (b.extraType === 'NB') bowl.noBalls += 1;
    bowl.economy = bowl.legalBalls > 0 ? Number(((bowl.runsConceded * 6) / bowl.legalBalls).toFixed(2)) : 0;

    if (b.isWicket) {
      wickets += 1;
      const outName = b.dismissedBatter || b.batter;
      const outBat = ensureBatter(outName);
      outBat.out = true;
      outBat.dismissal =
        b.dismissalType === 'bowled'
          ? `b ${b.bowler}`
          : b.dismissalType === 'lbw'
            ? `lbw b ${b.bowler}`
            : b.dismissalType === 'caught'
              ? `c ${b.fielder || 'fielder'} b ${b.bowler}`
              : b.dismissalType === 'stumped'
                ? `st ${b.fielder || 'wk'} b ${b.bowler}`
                : b.dismissalType === 'run out'
                  ? `run out (${b.fielder || 'fielder'})`
                  : `out b ${b.bowler}`;
      if (b.dismissalType !== 'run out') {
        bowl.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        over: b.overLabel,
        batter: outName,
      });
    }

    // Over breakdown
    if (!oversMap.has(b.overNumber)) {
      oversMap.set(b.overNumber, {
        overNumber: b.overNumber,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        bowler: b.bowler,
        bucket: '0-5',
        completed: false,
        balls: [],
      });
    }
    const ov = oversMap.get(b.overNumber);
    ov.runs += b.totalRuns;
    if (b.isWicket) ov.wickets += 1;
    if (b.isLegal) ov.legalBalls += 1;
    ov.completed = ov.legalBalls >= 6;
    ov.bucket = bucketForRuns(ov.runs);
    ov.balls.push(b.displayLabel);
  }

  const batters = Array.from(battersMap.values());
  const bowlers = Array.from(bowlersMap.values());
  const oversBreakdown = Array.from(oversMap.values()).sort((a, b) => a.overNumber - b.overNumber);

  const completedOvers = Math.floor(legalBalls / 6);
  const currentOverHasBalls = innBalls.some((b) => b.overNumber === completedOvers + 1);
  const activeOverNumber = completedOvers + 1;

  return {
    innings: inningsNumber,
    battingTeam: teamName,
    bowlingTeam: bowlingTeamName,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    maxOvers,
    completedOvers,
    activeOverNumber,
    currentOverHasBalls,
    runRate: calculateRunRate(runs, legalBalls),
    fours,
    sixes,
    extras,
    batters,
    bowlers,
    oversBreakdown,
    fallOfWickets,
    totalDeliveries: innBalls.length,
    lastBall: innBalls.length > 0 ? innBalls[innBalls.length - 1] : null,
    recentBalls: innBalls.slice(-12).map((b) => ({
      seq: b.seq,
      overLabel: b.overLabel,
      label: b.displayLabel,
      runs: b.totalRuns,
      isWicket: b.isWicket,
      isLegal: b.isLegal,
      extraType: b.extraType,
    })),
  };
}

export function determineCurrentCrease(inningsStats, battingPlayers, bowlingPlayers) {
  const notOut = inningsStats.batters.filter((b) => !b.out);
  let striker = null;
  let nonStriker = null;

  if (inningsStats.totalDeliveries === 0) {
    striker = battingPlayers[0]?.name || 'Batter 1';
    nonStriker = battingPlayers[1]?.name || 'Batter 2';
  } else {
    const last = inningsStats.lastBall;
    const usedNames = new Set(inningsStats.batters.map((b) => b.name));
    const nextBatterObj = battingPlayers.find((p) => !usedNames.has(p.name));

    let curStriker = last.batter;
    let curNonStriker = last.nonStriker;

    if (last.isWicket) {
      const dismissed = last.dismissedBatter || last.batter;
      if (nextBatterObj) {
        if (dismissed === curStriker) curStriker = nextBatterObj.name;
        else curNonStriker = nextBatterObj.name;
      }
    }

    // Strike rotation on odd runs off the bat (or byes/leg-byes)
    const runsForStrike = last.extraType === 'B' || last.extraType === 'LB' ? last.extras : last.runsOffBat;
    if (runsForStrike % 2 === 1 && !last.isWicket) {
      [curStriker, curNonStriker] = [curNonStriker, curStriker];
    }

    // End of over swap
    if (last.isLegal && inningsStats.legalBalls % 6 === 0) {
      [curStriker, curNonStriker] = [curNonStriker, curStriker];
    }

    striker = curStriker || notOut[0]?.name || battingPlayers[0]?.name;
    nonStriker = curNonStriker || notOut[1]?.name || battingPlayers[1]?.name;
  }

  // Pick bowler: same bowler during ongoing over; rotate among specialist/AR bowlers between overs
  const bowlerPool = bowlingPlayers.slice(6).length >= 3 ? bowlingPlayers.slice(6) : bowlingPlayers;
  const activeOver = inningsStats.activeOverNumber;
  let bowler;
  const lastOverObj = inningsStats.oversBreakdown.find((o) => o.overNumber === activeOver);
  if (lastOverObj) {
    bowler = lastOverObj.bowler;
  } else {
    const idx = (activeOver - 1) % bowlerPool.length;
    bowler = bowlerPool[idx]?.name || bowlingPlayers[bowlingPlayers.length - 1]?.name || 'Bowler 1';
  }

  return { striker, nonStriker, bowler };
}

export function computeMatchScorecard(match, balls) {
  const inn1 = computeInningsStats(balls, 1, match.teamA, match.teamB, match.maxOvers);
  const inn2 = computeInningsStats(balls, 2, match.teamB, match.teamA, match.maxOvers);

  const activeInnings = match.currentInnings === 2 ? inn2 : inn1;
  const target = match.currentInnings === 2 || inn2.totalDeliveries > 0 ? inn1.runs + 1 : null;
  const runsNeeded = target !== null ? Math.max(0, target - inn2.runs) : null;
  const ballsRemaining = match.currentInnings === 2 ? Math.max(0, match.maxOvers * 6 - inn2.legalBalls) : null;
  const requiredRunRate =
    target !== null && ballsRemaining > 0 ? calculateRunRate(runsNeeded, ballsRemaining) : 0;

  const battingPlayers = match.currentInnings === 2 ? match.teamBPlayers : match.teamAPlayers;
  const bowlingPlayers = match.currentInnings === 2 ? match.teamAPlayers : match.teamBPlayers;
  const crease = determineCurrentCrease(activeInnings, battingPlayers, bowlingPlayers);

  // Next over open for predictions
  const nextPredictableOver = activeInnings.currentOverHasBalls
    ? activeInnings.activeOverNumber + 1
    : activeInnings.activeOverNumber;

  const predictionOverOpen =
    match.status !== 'completed' && nextPredictableOver <= match.maxOvers;

  return {
    matchId: match.id,
    cycle: match.currentCycle,
    status: match.status,
    resultText: match.resultText,
    currentInnings: match.currentInnings,
    battingTeam: activeInnings.battingTeam,
    bowlingTeam: activeInnings.bowlingTeam,
    runs: activeInnings.runs,
    wickets: activeInnings.wickets,
    legalBalls: activeInnings.legalBalls,
    overs: activeInnings.overs,
    maxOvers: match.maxOvers,
    runRate: activeInnings.runRate,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    striker: crease.striker,
    nonStriker: crease.nonStriker,
    bowler: crease.bowler,
    activeOverNumber: activeInnings.activeOverNumber,
    currentOverHasBalls: activeInnings.currentOverHasBalls,
    nextPredictableOver: predictionOverOpen ? nextPredictableOver : null,
    predictionInnings:
      match.status === 'innings_break' ? 2 : match.currentInnings,
    recentBalls: activeInnings.recentBalls,
    lastSeq: match.lastSeq,
    innings1: inn1,
    innings2: inn2,
  };
}

export function buildMatchFacts(match, scorecard, balls) {
  const allBatters = [
    ...scorecard.innings1.batters.map((b) => ({ ...b, team: match.teamA, innings: 1 })),
    ...scorecard.innings2.batters.map((b) => ({ ...b, team: match.teamB, innings: 2 })),
  ];
  const allBowlers = [
    ...scorecard.innings1.bowlers.map((b) => ({ ...b, team: match.teamB, innings: 1 })),
    ...scorecard.innings2.bowlers.map((b) => ({ ...b, team: match.teamA, innings: 2 })),
  ];

  const sortedBatters = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const sortedBowlers = [...allBowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  );

  return {
    matchTitle: match.title,
    venue: match.venue,
    format: match.format,
    maxOvers: match.maxOvers,
    toss: match.tossText,
    status: match.status,
    result: match.resultText,
    currentInnings: scorecard.currentInnings,
    score: `${scorecard.runs}/${scorecard.wickets}`,
    runs: scorecard.runs,
    wickets: scorecard.wickets,
    overs: scorecard.overs,
    runRate: scorecard.runRate,
    target: scorecard.target,
    runsNeeded: scorecard.runsNeeded,
    ballsRemaining: scorecard.ballsRemaining,
    requiredRunRate: scorecard.requiredRunRate,
    battingTeam: scorecard.battingTeam,
    bowlingTeam: scorecard.bowlingTeam,
    currentCrease: {
      striker: scorecard.striker,
      nonStriker: scorecard.nonStriker,
      bowler: scorecard.bowler,
    },
    topScorer: sortedBatters[0] || null,
    bestBowler: sortedBowlers[0] || null,
    innings1: {
      team: scorecard.innings1.battingTeam,
      runs: scorecard.innings1.runs,
      wickets: scorecard.innings1.wickets,
      overs: scorecard.innings1.overs,
      runRate: scorecard.innings1.runRate,
      fours: scorecard.innings1.fours,
      sixes: scorecard.innings1.sixes,
      extras: scorecard.innings1.extras,
      batters: scorecard.innings1.batters,
      bowlers: scorecard.innings1.bowlers,
      fallOfWickets: scorecard.innings1.fallOfWickets,
      oversBreakdown: scorecard.innings1.oversBreakdown,
    },
    innings2: {
      team: scorecard.innings2.battingTeam,
      runs: scorecard.innings2.runs,
      wickets: scorecard.innings2.wickets,
      overs: scorecard.innings2.overs,
      runRate: scorecard.innings2.runRate,
      fours: scorecard.innings2.fours,
      sixes: scorecard.innings2.sixes,
      extras: scorecard.innings2.extras,
      batters: scorecard.innings2.batters,
      bowlers: scorecard.innings2.bowlers,
      fallOfWickets: scorecard.innings2.fallOfWickets,
      oversBreakdown: scorecard.innings2.oversBreakdown,
    },
    totalBallsRecorded: balls.length,
    lastBall: balls.length > 0 ? {
      seq: balls[balls.length - 1].seq,
      overLabel: balls[balls.length - 1].overLabel,
      batter: balls[balls.length - 1].batter,
      bowler: balls[balls.length - 1].bowler,
      displayLabel: balls[balls.length - 1].displayLabel,
      totalRuns: balls[balls.length - 1].totalRuns,
      isWicket: balls[balls.length - 1].isWicket,
    } : null,
  };
}
