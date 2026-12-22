import { generateText } from './provider.js';

/**
 * Deterministic 3-highlight innings summary built strictly from stored innings stats.
 */
export function buildDeterministicSummary(inningsStats, target = null) {
  const highlights = [];

  // Highlight 1: Batting standout
  const topBat = [...inningsStats.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  if (topBat) {
    highlights.push(
      `${topBat.name} led ${inningsStats.battingTeam} with ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6, SR ${topBat.strikeRate}).`
    );
  } else {
    highlights.push(`${inningsStats.battingTeam} finished on ${inningsStats.runs}/${inningsStats.wickets} in ${inningsStats.overs} overs.`);
  }

  // Highlight 2: Best bowler or biggest over
  const bestBowl = [...inningsStats.bowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  )[0];
  if (bestBowl && bestBowl.wickets > 0) {
    highlights.push(
      `${bestBowl.name} topped the bowling chart with ${bestBowl.wickets}/${bestBowl.runsConceded} in ${bestBowl.overs} overs (Econ ${bestBowl.economy}).`
    );
  } else {
    highlights.push(
      `Boundary count: ${inningsStats.fours} fours and ${inningsStats.sixes} sixes across ${inningsStats.overs} overs (extras: ${inningsStats.extras.total}).`
    );
  }

  // Highlight 3: Biggest over / target context
  const bigOver = [...inningsStats.oversBreakdown].sort((a, b) => b.runs - a.runs)[0];
  if (bigOver) {
    const targetBit = target !== null ? ` Target set: ${target}.` : '';
    highlights.push(
      `Momentum peak: Over ${bigOver.overNumber} yielded ${bigOver.runs} runs (${bigOver.balls.join(' ')}).${targetBit}`
    );
  } else {
    highlights.push(
      `Overall scoring rate: ${inningsStats.runRate} runs per over with ${inningsStats.wickets} wickets lost.`
    );
  }

  const summary =
    inningsStats.innings === 1
      ? `${inningsStats.battingTeam} posted ${inningsStats.runs}/${inningsStats.wickets} in ${inningsStats.overs} overs (RR ${inningsStats.runRate}), setting ${inningsStats.bowlingTeam} a target of ${inningsStats.runs + 1}.`
      : `${inningsStats.battingTeam} finished their chase on ${inningsStats.runs}/${inningsStats.wickets} in ${inningsStats.overs} overs (RR ${inningsStats.runRate}).`;

  return { summary, highlights: highlights.slice(0, 3), source: 'grounded-engine' };
}

/**
 * G2: Generate AI innings summary with exactly 3 grounded highlights when an innings ends.
 */
export async function generateInningsSummary(inningsStats, target = null, { llmConfig } = {}) {
  const fallback = buildDeterministicSummary(inningsStats, target);

  const facts = {
    innings: inningsStats.innings,
    battingTeam: inningsStats.battingTeam,
    bowlingTeam: inningsStats.bowlingTeam,
    score: `${inningsStats.runs}/${inningsStats.wickets}`,
    overs: inningsStats.overs,
    runRate: inningsStats.runRate,
    fours: inningsStats.fours,
    sixes: inningsStats.sixes,
    extras: inningsStats.extras.total,
    target,
    topBatters: [...inningsStats.batters]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 3)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes })),
    topBowlers: [...inningsStats.bowlers]
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
      .slice(0, 3)
      .map((b) => ({ name: b.name, wickets: b.wickets, runsConceded: b.runsConceded, overs: b.overs })),
    biggestOver: [...inningsStats.oversBreakdown].sort((a, b) => b.runs - a.runs)[0] || null,
  };

  const result = await generateText({
    system: [
      'You are a cricket broadcast producer writing an innings wrap.',
      'Return ONLY valid JSON: {"summary": "1 sentence", "highlights": ["h1", "h2", "h3"]}.',
      'Use ONLY facts and numbers from the JSON input. Never invent statistics.',
    ].join(' '),
    prompt: `Innings data:\n${JSON.stringify(facts)}`,
    temperature: 0.2,
    maxTokens: 220,
    llmConfig,
  });

  if (!result?.text) return fallback;

  try {
    const match = result.text.match(/\{[\s\S]*\}/);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]);
    if (
      typeof parsed?.summary === 'string' &&
      Array.isArray(parsed?.highlights) &&
      parsed.highlights.length === 3
    ) {
      return {
        summary: parsed.summary.trim(),
        highlights: parsed.highlights.map((h) => String(h).trim()),
        source: result.source,
      };
    }
  } catch {
    return fallback;
  }

  return fallback;
}
