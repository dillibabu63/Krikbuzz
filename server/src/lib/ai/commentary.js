import { generateText } from './provider.js';

/**
 * Generates deterministic, grounded 1-line cricket commentary strictly from ball data.
 * Never invents speeds, shot distances, crowd reactions, or stats not present in the event.
 */
export function buildDeterministicCommentary(ball, scoreSnapshot) {
  const {
    overLabel,
    bowler,
    batter,
    runsOffBat,
    extras,
    extraType,
    totalRuns,
    isWicket,
    dismissalType,
    dismissedBatter,
    fielder,
    battingTeam,
  } = ball;

  const scoreTag = scoreSnapshot
    ? `${battingTeam} ${scoreSnapshot.runs}/${scoreSnapshot.wickets}`
    : '';

  if (isWicket) {
    const outName = dismissedBatter || batter;
    const how =
      dismissalType === 'bowled'
        ? 'clean bowled!'
        : dismissalType === 'lbw'
          ? 'trapped LBW!'
          : dismissalType === 'caught'
            ? `caught by ${fielder || 'a fielder'}!`
            : dismissalType === 'stumped'
              ? `stumped by ${fielder || 'the keeper'}!`
              : dismissalType === 'run out'
                ? `run out (${fielder || 'direct throw'})!`
                : 'dismissed!';
    return `${overLabel} WICKET! ${bowler} strikes — ${outName} is ${how}${scoreTag ? ` (${scoreTag})` : ''}`.trim();
  }

  if (extraType === 'WD') {
    const bonus = totalRuns > 1 ? ` and ${totalRuns} total runs taken` : '';
    return `${overLabel} Wide from ${bowler} to ${batter}; ${extras} extra${extras > 1 ? 's' : ''}${bonus}.`;
  }

  if (extraType === 'NB') {
    const batNote = runsOffBat > 0 ? `, ${batter} hits ${runsOffBat} off the bat` : '';
    return `${overLabel} No-ball from ${bowler}${batNote} — ${totalRuns} run${totalRuns === 1 ? '' : 's'} added.`;
  }

  if (extraType === 'B') {
    return `${overLabel} ${bowler} to ${batter}, ${extras} bye${extras === 1 ? '' : 's'} taken.`;
  }

  if (extraType === 'LB') {
    return `${overLabel} ${bowler} to ${batter}, ${extras} leg bye${extras === 1 ? '' : 's'} added.`;
  }

  if (runsOffBat === 6) {
    return `${overLabel} SIX! ${batter} launches ${bowler} over the boundary for 6${scoreTag ? ` — ${scoreTag}` : ''}.`;
  }

  if (runsOffBat === 4) {
    return `${overLabel} FOUR! ${batter} finds the fence off ${bowler} for 4${scoreTag ? ` — ${scoreTag}` : ''}.`;
  }

  if (runsOffBat === 0) {
    return `${overLabel} Dot ball. ${bowler} keeps ${batter} quiet with no run.`;
  }

  if (runsOffBat === 1) {
    return `${overLabel} ${batter} nudges ${bowler} for a single (1 run).`;
  }

  if (runsOffBat === 2) {
    return `${overLabel} ${batter} picks up 2 runs off ${bowler}.`;
  }

  return `${overLabel} ${batter} runs ${runsOffBat} off ${bowler}.`;
}

/**
 * M6a: Generate one crisp, grounded line of AI commentary strictly from the ball data.
 * Designed to run asynchronously AFTER the ball is already broadcast over WebSocket.
 */
export async function generateBallCommentary(ball, scoreSnapshot, { llmConfig } = {}) {
  const fallback = buildDeterministicCommentary(ball, scoreSnapshot);

  const facts = {
    over: ball.overLabel,
    bowler: ball.bowler,
    batter: ball.batter,
    battingTeam: ball.battingTeam,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    dismissalType: ball.dismissalType,
    dismissedBatter: ball.dismissedBatter,
    fielder: ball.fielder,
    scoreAfterBall: scoreSnapshot
      ? `${scoreSnapshot.runs}/${scoreSnapshot.wickets} (${scoreSnapshot.overs} ov)`
      : null,
  };

  const result = await generateText({
    system: [
      'You are a concise cricket commentator.',
      'Write EXACTLY ONE energetic sentence (max 22 words) describing ONLY the ball data provided.',
      'STRICT RULE: Never invent bowling speeds, shot distances, field placements, stadium weather, history, or any number not present in the JSON.',
      'Do not use markdown or quotes.',
    ].join(' '),
    prompt: `Ball data JSON:\n${JSON.stringify(facts)}`,
    temperature: 0.4,
    maxTokens: 60,
    llmConfig,
  });

  if (!result?.text) {
    return { text: fallback, source: 'grounded-engine' };
  }

  // Ensure single line & numeric grounding
  const oneLine = result.text.replace(/\s+/g, ' ').trim();
  const allowedNums = extractAllowedNumbers(facts);
  if (!areNumbersGrounded(oneLine, allowedNums)) {
    return { text: fallback, source: 'grounded-engine' };
  }

  return { text: oneLine, source: result.source };
}

function extractAllowedNumbers(obj) {
  const nums = new Set(['0', '1', '2', '3', '4', '6']);
  const str = JSON.stringify(obj);
  for (const m of str.matchAll(/\d+(?:\.\d+)?/g)) {
    nums.add(m[0]);
  }
  return nums;
}

function areNumbersGrounded(text, allowedNums) {
  const matches = text.match(/\d+(?:\.\d+)?/g) || [];
  for (const num of matches) {
    if (!allowedNums.has(num)) return false;
  }
  return true;
}
