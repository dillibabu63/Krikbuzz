import { useEffect, useState } from 'react';
import type { Scorecard } from '../types';

interface ScorecardViewProps {
  scorecard: Scorecard | null;
}

export function ScorecardView({ scorecard }: ScorecardViewProps) {
  const [selectedInn, setSelectedInn] = useState<1 | 2>(scorecard?.currentInnings || 1);

  // Follow match transitions when a new innings starts or a demo cycle resets
  useEffect(() => {
    if (scorecard?.currentInnings) {
      setSelectedInn(scorecard.currentInnings);
    }
  }, [scorecard?.matchId, scorecard?.cycle, scorecard?.currentInnings]);

  if (!scorecard) {
    return (
      <div className="card-glass rounded-2xl p-6 text-center text-xs text-slate-400">
        Scorecard will appear as soon as the match loads.
      </div>
    );
  }

  const inn = selectedInn === 2 ? scorecard.innings2 : scorecard.innings1;
  const maxOverRuns = Math.max(12, ...inn.oversBreakdown.map((o) => o.runs));
  const topScorerRuns = inn.batters.length > 0 ? Math.max(...inn.batters.map((b) => b.runs)) : 0;
  const topWickets = inn.bowlers.length > 0 ? Math.max(...inn.bowlers.map((b) => b.wickets)) : 0;

  return (
    <div className="space-y-3" aria-label="Full match scorecard">
      {/* Innings tabs */}
      <div className="grid grid-cols-2 gap-2">
        {[scorecard.innings1, scorecard.innings2].map((i) => {
          const active = selectedInn === i.innings;
          return (
            <button
              key={i.innings}
              type="button"
              onClick={() => setSelectedInn(i.innings)}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-white'
                  : 'border-slate-800 bg-pitch-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="truncate text-[11px] font-bold uppercase tracking-wider">
                {i.battingTeam}
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold">
                {i.runs}/{i.wickets}{' '}
                <span className="text-xs font-normal text-slate-400">({i.overs})</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Batting table */}
      <section className="card-glass overflow-hidden rounded-2xl">
        <div className="border-b border-slate-800 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
          Batting · {inn.battingTeam}
        </div>
        {inn.batters.length === 0 ? (
          <p className="p-4 text-xs text-slate-500">Innings has not started yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/70 text-[10px] uppercase text-slate-500">
                  <th className="px-4 py-2">Batter</th>
                  <th className="px-2 py-2 text-right">R</th>
                  <th className="px-2 py-2 text-right">B</th>
                  <th className="px-2 py-2 text-right">4s</th>
                  <th className="px-2 py-2 text-right">6s</th>
                  <th className="px-4 py-2 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {inn.batters.map((b) => {
                  const isTop = topScorerRuns > 0 && b.runs === topScorerRuns;
                  return (
                  <tr key={b.name} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        <span>
                          {b.name}
                          {!b.out && <span className="ml-1 text-emerald-400">*</span>}
                        </span>
                        {isTop && (
                          <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                            Top
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">{b.dismissal}</div>
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-bold text-white">{b.runs}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{b.balls}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{b.fours}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{b.sixes}</td>
                    <td className="px-4 py-2 text-right font-mono text-slate-300">{b.strikeRate}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-800 bg-pitch-900/50 px-4 py-2 text-[11px] text-slate-400">
          <span>
            Extras: <strong className="font-mono text-slate-200">{inn.extras.total}</strong>{' '}
            (WD {inn.extras.wides}, NB {inn.extras.noBalls}, B {inn.extras.byes}, LB {inn.extras.legByes})
          </span>
          <span>
            Total: <strong className="font-mono text-white">{inn.runs}/{inn.wickets}</strong> ({inn.overs} ov, RR {inn.runRate})
          </span>
        </div>
      </section>

      {/* Bowling table */}
      <section className="card-glass overflow-hidden rounded-2xl">
        <div className="border-b border-slate-800 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
          Bowling · {inn.bowlingTeam}
        </div>
        {inn.bowlers.length === 0 ? (
          <p className="p-4 text-xs text-slate-500">No overs bowled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/70 text-[10px] uppercase text-slate-500">
                  <th className="px-4 py-2">Bowler</th>
                  <th className="px-2 py-2 text-right">O</th>
                  <th className="px-2 py-2 text-right">R</th>
                  <th className="px-2 py-2 text-right">W</th>
                  <th className="px-4 py-2 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {inn.bowlers.map((b) => {
                  const isBest = topWickets > 0 && b.wickets === topWickets;
                  return (
                  <tr key={b.name} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2 font-semibold text-white">
                      <span className="inline-flex items-center gap-1.5">
                        {b.name}
                        {isBest && (
                          <span className="rounded bg-rose-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                            Best
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-300">{b.overs}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-300">{b.runsConceded}</td>
                    <td className="px-2 py-2 text-right font-mono font-bold text-rose-300">{b.wickets}</td>
                    <td className="px-4 py-2 text-right font-mono text-slate-300">{b.economy}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Over-by-over Manhattan chart */}
      {inn.oversBreakdown.length > 0 && (
        <section className="card-glass rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Runs per Over
            </h3>
            <div className="flex items-center gap-3 text-[10px] text-slate-400" aria-hidden="true">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-rose-400" /> Wicket
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-emerald-400" /> 11+ runs
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-sky-400" /> Regular
              </span>
            </div>
          </div>
          <div className="mt-3 flex h-28 items-end gap-2">
            {inn.oversBreakdown.map((ov) => {
              const pct = Math.max(8, (ov.runs / maxOverRuns) * 100);
              return (
                <div key={ov.overNumber} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono text-[10px] font-bold text-slate-300">{ov.runs}</span>
                  <div
                    title={`Over ${ov.overNumber}: ${ov.runs} runs, ${ov.wickets} wkts`}
                    className={`w-full rounded-t-lg transition-all ${
                      ov.wickets > 0
                        ? 'bg-gradient-to-t from-rose-600/80 to-rose-400/90'
                        : ov.runs >= 11
                          ? 'bg-gradient-to-t from-emerald-600/80 to-emerald-400'
                          : 'bg-gradient-to-t from-sky-700/80 to-sky-400/90'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="font-mono text-[10px] text-slate-500">O{ov.overNumber}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Fall of wickets */}
      {inn.fallOfWickets.length > 0 && (
        <section className="card-glass rounded-2xl p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Fall of Wickets
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {inn.fallOfWickets.map((w) => (
              <span
                key={w.wicketNumber}
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 font-mono text-[11px] text-rose-200"
              >
                {w.wicketNumber}-{w.score} ({w.batter}, {w.over})
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
