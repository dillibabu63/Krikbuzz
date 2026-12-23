import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { BallEvent, InningsSummary } from '../types';
import { InningsSummaryCard } from './InningsSummaryCard';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummary[];
}

type FeedFilter = 'all' | 'wickets' | 'boundaries' | 'extras';

function matchesFilter(ball: BallEvent, filter: FeedFilter) {
  if (filter === 'wickets') return ball.isWicket;
  if (filter === 'boundaries') return ball.runsOffBat === 4 || ball.runsOffBat === 6;
  if (filter === 'extras') return ball.extras > 0 || ball.extraType !== null;
  return true;
}

function badgeClass(ball: BallEvent) {
  if (ball.isWicket) return 'bg-rose-600 text-white border-rose-400/50';
  if (ball.runsOffBat === 6) return 'bg-purple-600 text-white border-purple-400/50';
  if (ball.runsOffBat === 4) return 'bg-emerald-600 text-white border-emerald-400/50';
  if (ball.extraType === 'WD' || ball.extraType === 'NB') {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/50';
  }
  if (ball.totalRuns === 0) return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-sky-500/20 text-sky-200 border-sky-500/40';
}

export function BallFeed({ balls, summaries }: BallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');

  const counts = useMemo(
    () => ({
      all: balls.length,
      wickets: balls.filter((b) => matchesFilter(b, 'wickets')).length,
      boundaries: balls.filter((b) => matchesFilter(b, 'boundaries')).length,
      extras: balls.filter((b) => matchesFilter(b, 'extras')).length,
    }),
    [balls]
  );

  const visibleBalls = useMemo(
    () => (filter === 'all' ? balls : balls.filter((b) => matchesFilter(b, filter))),
    [balls, filter]
  );

  const filterChips: { id: FeedFilter; label: string; activeCls: string }[] = [
    { id: 'all', label: 'All', activeCls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' },
    { id: 'wickets', label: 'Wickets', activeCls: 'border-rose-500/50 bg-rose-500/15 text-rose-200' },
    { id: 'boundaries', label: '4s & 6s', activeCls: 'border-purple-500/50 bg-purple-500/15 text-purple-200' },
    { id: 'extras', label: 'Extras', activeCls: 'border-amber-500/50 bg-amber-500/15 text-amber-200' },
  ];

  return (
    <div className="space-y-3" aria-label="Ball-by-ball commentary feed">
      {/* Inline AI Innings Summaries (G2) */}
      {summaries.map((s) => (
        <InningsSummaryCard key={s.id} summary={s} />
      ))}

      {/* Quick filter chips */}
      {balls.length > 0 && (
        <div
          className="scrollbar-thin flex items-center gap-1.5 overflow-x-auto pb-0.5"
          role="group"
          aria-label="Filter ball-by-ball commentary"
        >
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  active
                    ? chip.activeCls
                    : 'border-slate-800 bg-pitch-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                <span>{chip.label}</span>
                <span className="font-mono text-[10px] opacity-80">{counts[chip.id]}</span>
              </button>
            );
          })}
        </div>
      )}

      {balls.length === 0 ? (
        <div className="card-glass rounded-2xl p-8 text-center">
          <p className="text-sm font-medium text-slate-300">Waiting for live deliveries…</p>
          <p className="mt-1 text-xs text-slate-500">
            Balls stream in real time with grounded AI commentary as soon as they are bowled.
          </p>
        </div>
      ) : visibleBalls.length === 0 ? (
        <div className="card-glass rounded-2xl p-6 text-center">
          <p className="text-sm font-medium text-slate-300">
            No {filter === 'boundaries' ? 'boundaries' : filter} recorded yet in this feed.
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="mt-2 text-xs font-semibold text-emerald-400 hover:underline"
          >
            Show all deliveries
          </button>
        </div>
      ) : (
        <div className="space-y-2" role="log" aria-live="polite" aria-relevant="additions">
          {visibleBalls.map((ball, idx) => {
            const nextBall = visibleBalls[idx + 1];
            const isOverBoundary =
              filter === 'all' &&
              nextBall &&
              (nextBall.overNumber !== ball.overNumber || nextBall.innings !== ball.innings);

            return (
              <div key={ball.seq}>
                <article
                  className={`animate-ball-in card-glass rounded-xl p-3 transition ${
                    ball.isWicket
                      ? 'border-rose-500/45 bg-rose-950/20'
                      : ball.runsOffBat === 6
                        ? 'border-purple-500/35 bg-purple-950/15'
                        : ball.runsOffBat === 4
                          ? 'border-emerald-500/35 bg-emerald-950/15'
                          : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full border font-mono text-xs font-extrabold ${badgeClass(
                          ball
                        )}`}
                      >
                        {ball.displayLabel}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {ball.overLabel}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        <span className="font-semibold text-white">
                          {ball.bowler} <span className="font-normal text-slate-500">to</span>{' '}
                          {ball.batter}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          Inn {ball.innings} · #{ball.seq}
                        </span>
                      </div>

                      {ball.commentary ? (
                        <p className="mt-1 text-sm leading-snug text-slate-200">
                          {ball.commentary}
                        </p>
                      ) : (
                        <p className="mt-1 flex items-center gap-1.5 text-xs italic text-slate-400">
                          <Sparkles className="h-3 w-3 animate-pulse text-emerald-400" />
                          Generating AI commentary…
                        </p>
                      )}

                      {ball.commentarySource && (
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-slate-500">
                          <Sparkles className="h-2.5 w-2.5 text-emerald-500/80" />
                          AI commentary · {ball.commentarySource}
                        </div>
                      )}
                    </div>
                  </div>
                </article>

                {isOverBoundary && (
                  <div className="my-2 flex items-center gap-2 px-2">
                    <div className="h-px flex-1 bg-slate-800" />
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      End of Over {nextBall.overNumber} · Inn {nextBall.innings}
                    </span>
                    <div className="h-px flex-1 bg-slate-800" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
