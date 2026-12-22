import { MapPin, Trophy, Zap } from 'lucide-react';
import type { MatchSummary, Scorecard } from '../types';

interface ScoreboardProps {
  match: MatchSummary | null;
  scorecard: Scorecard | null;
  isUsingCache: boolean;
}

function ballChipStyle(label: string, isWicket: boolean) {
  if (isWicket || label === 'W') return 'bg-rose-600 text-white border-rose-400/60';
  if (label === '6') return 'bg-purple-600 text-white border-purple-400/60';
  if (label === '4') return 'bg-emerald-600 text-white border-emerald-400/60';
  if (label.includes('WD') || label.includes('NB')) {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/50';
  }
  if (label === '0') return 'bg-slate-800/90 text-slate-400 border-slate-700';
  return 'bg-sky-500/20 text-sky-200 border-sky-500/40';
}

export function Scoreboard({ match, scorecard, isUsingCache }: ScoreboardProps) {
  if (!scorecard) {
    return (
      <section className="card-glass rounded-2xl p-5" aria-label="Loading scoreboard">
        <div className="animate-pulse space-y-3">
          <div className="h-4 w-48 rounded bg-slate-800" />
          <div className="h-10 w-56 rounded bg-slate-800" />
          <div className="flex gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-8 w-8 rounded-full bg-slate-800" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  const activeInn = scorecard.currentInnings === 2 ? scorecard.innings2 : scorecard.innings1;
  const strikerStat = activeInn.batters.find((b) => b.name === scorecard.striker);
  const nonStrikerStat = activeInn.batters.find((b) => b.name === scorecard.nonStriker);
  const bowlerStat = activeInn.bowlers.find((b) => b.name === scorecard.bowler);

  const statusPill =
    scorecard.status === 'completed'
      ? { text: 'RESULT', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
      : scorecard.status === 'innings_break'
        ? { text: 'INNINGS BREAK', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' }
        : { text: `${scorecard.currentInnings === 1 ? '1ST' : '2ND'} INNINGS`, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };

  return (
    <section
      className="card-glass overflow-hidden rounded-2xl shadow-xl shadow-black/30"
      aria-label="Live scoreboard"
    >
      {/* Top ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-pitch-900/70 px-4 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider ${statusPill.cls}`}>
            {statusPill.text}
          </span>
          <span className="truncate font-medium text-slate-300">
            {match?.title || `${scorecard.innings1.battingTeam} vs ${scorecard.innings2.battingTeam}`}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          {match?.venue && (
            <span className="hidden items-center gap-1 md:inline-flex">
              <MapPin className="h-3 w-3" /> {match.venue}
            </span>
          )}
          <span className="font-mono text-slate-500">seq #{scorecard.lastSeq}</span>
        </div>
      </div>

      {isUsingCache && (
        <div className="bg-amber-500/15 px-4 py-1.5 text-xs font-medium text-amber-200">
          Offline mode — showing last saved scorecard snapshot.
        </div>
      )}

      {/* Main score area */}
      <div className="grid gap-4 p-4 sm:grid-cols-[1.3fr_1fr] sm:p-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-300">
            <span className="truncate">{scorecard.battingTeam}</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
              BAT
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div
              className="font-mono text-4xl font-extrabold tracking-tight text-white sm:text-5xl"
              aria-live="polite"
            >
              {scorecard.runs}
              <span className="text-slate-500">/</span>
              {scorecard.wickets}
            </div>
            <div className="font-mono text-base font-semibold text-slate-300 sm:text-lg">
              ({scorecard.overs} <span className="text-xs font-normal text-slate-500">/ {scorecard.maxOvers} ov</span>)
            </div>
          </div>

          {/* Rates & Target */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs">
            <span className="inline-flex items-center gap-1 font-mono text-slate-300">
              CRR <strong className="text-emerald-400">{scorecard.runRate.toFixed(2)}</strong>
            </span>
            {scorecard.target !== null && (
              <>
                <span className="font-mono text-slate-300">
                  Target <strong className="text-white">{scorecard.target}</strong>
                </span>
                {scorecard.status !== 'completed' && (
                  <span className="inline-flex items-center gap-1 font-mono text-amber-300">
                    <Zap className="h-3 w-3" /> RRR <strong>{scorecard.requiredRunRate.toFixed(2)}</strong>
                  </span>
                )}
              </>
            )}
          </div>

          {/* Match situation / Result */}
          {scorecard.resultText ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200">
              <Trophy className="h-3.5 w-3.5" />
              {scorecard.resultText}
            </div>
          ) : scorecard.target !== null && scorecard.status === 'live' ? (
            <p className="text-xs font-semibold text-emerald-300">
              {scorecard.battingTeam} need {scorecard.runsNeeded} run{scorecard.runsNeeded === 1 ? '' : 's'} in{' '}
              {scorecard.ballsRemaining} ball{scorecard.ballsRemaining === 1 ? '' : 's'}
            </p>
          ) : scorecard.status === 'innings_break' ? (
            <p className="text-xs font-semibold text-sky-300">
              Innings break · {scorecard.innings2.battingTeam} will chase {scorecard.innings1.runs + 1}
            </p>
          ) : (
            match?.tossText && <p className="text-xs text-slate-400">{match.tossText}</p>
          )}

          {/* First innings compact reference during chase */}
          {scorecard.currentInnings === 2 && (
            <div className="pt-1 text-xs text-slate-400">
              {scorecard.innings1.battingTeam}:{' '}
              <span className="font-mono font-semibold text-slate-200">
                {scorecard.innings1.runs}/{scorecard.innings1.wickets} ({scorecard.innings1.overs})
              </span>
            </div>
          )}
        </div>

        {/* Crease & Current Bowler */}
        <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-800/80 bg-pitch-900/60 p-3">
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              At the crease
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                {scorecard.striker} <span className="text-emerald-400">*</span>
              </span>
              <span className="font-mono text-slate-200">
                <strong>{strikerStat?.runs ?? 0}</strong> ({strikerStat?.balls ?? 0})
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>{scorecard.nonStriker}</span>
              <span className="font-mono text-slate-400">
                {nonStrikerStat?.runs ?? 0} ({nonStrikerStat?.balls ?? 0})
              </span>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Bowling
            </div>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">{scorecard.bowler}</span>
              <span className="font-mono text-slate-300">
                {bowlerStat
                  ? `${bowlerStat.wickets}/${bowlerStat.runsConceded} (${bowlerStat.overs})`
                  : '0/0 (0.0)'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent balls ribbon */}
      <div className="flex items-center gap-2 border-t border-slate-800/80 bg-pitch-900/50 px-4 py-2.5">
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Recent
        </span>
        <div
          className="scrollbar-thin flex items-center gap-1.5 overflow-x-auto pb-0.5"
          aria-label="Recent deliveries"
        >
          {scorecard.recentBalls.length === 0 ? (
            <span className="text-xs text-slate-500">Waiting for first delivery…</span>
          ) : (
            scorecard.recentBalls.map((b) => (
              <span
                key={b.seq}
                title={`Over ${b.overLabel}: ${b.label}`}
                className={`animate-ball-in flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${ballChipStyle(
                  b.label,
                  b.isWicket
                )}`}
              >
                {b.label}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
