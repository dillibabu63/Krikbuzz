import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Lock, Target } from 'lucide-react';
import { ApiError } from '../api';
import type { Prediction, PredictionBucket, Scorecard, User } from '../types';

interface PredictionsPanelProps {
  scorecard: Scorecard | null;
  predictions: Prediction[];
  user: User | null;
  onSubmit: (innings: 1 | 2, over: number, bucket: PredictionBucket) => Promise<void>;
  onOpenAuth: () => void;
}

const BUCKETS: { value: PredictionBucket; label: string; desc: string }[] = [
  { value: '0-5', label: '0–5', desc: 'Tight over' },
  { value: '6-10', label: '6–10', desc: 'Balanced over' },
  { value: '11+', label: '11+', desc: 'Big over' },
];

export function PredictionsPanel({
  scorecard,
  predictions,
  user,
  onSubmit,
  onOpenAuth,
}: PredictionsPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const nextOver = scorecard?.nextPredictableOver ?? null;
  const targetInnings = scorecard?.predictionInnings ?? 1;
  const cycle = scorecard?.cycle ?? 1;

  const existingForNext =
    nextOver !== null
      ? predictions.find(
          (p) =>
            (p.cycle === undefined || p.cycle === cycle) &&
            p.innings === targetInnings &&
            p.over === nextOver
        )
      : undefined;

  const summary = useMemo(() => {
    let points = 0;
    let exact = 0;
    let near = 0;
    let pending = 0;
    for (const p of predictions) {
      if (p.status === 'pending') {
        pending += 1;
      } else {
        const pts = p.points ?? 0;
        points += pts;
        if (pts === 10) exact += 1;
        else if (pts === 3) near += 1;
      }
    }
    return { points, exact, near, pending };
  }, [predictions]);

  async function handleLockIn() {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!selectedBucket || nextOver === null) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmit(targetInnings, nextOver, selectedBucket);
      setFeedback({
        type: 'ok',
        text: `Locked in ${selectedBucket} runs for Innings ${targetInnings}, Over ${nextOver}!`,
      });
      setSelectedBucket(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3" aria-label="Over predictions">
      <div className="card-glass rounded-2xl p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <Target className="h-4 w-4 text-emerald-400" />
              Predict the Next Over
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Exact bucket: <strong className="text-emerald-300">10 pts</strong> · Adjacent:{' '}
              <strong className="text-amber-300">3 pts</strong> · Locks on ball 1 of the over.
            </p>
          </div>
          {nextOver !== null && (
            <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-300">
              Inn {targetInnings} · Ov {nextOver}
            </span>
          )}
        </div>

        {!scorecard || nextOver === null ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-800 bg-pitch-900/70 p-3 text-xs text-slate-400">
            <Lock className="h-4 w-4 shrink-0 text-slate-500" />
            <span>No upcoming over open right now. Next match cycle will open automatically.</span>
          </div>
        ) : existingForNext ? (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3">
            <div className="flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                You predicted <strong className="font-mono">{existingForNext.bucket}</strong> runs for
                Inn {targetInnings}, Over {nextOver}.
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              <Clock className="h-3 w-3" /> Pending
            </span>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket">
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedBucket(b.value)}
                    className={`rounded-xl border px-2 py-3 text-center transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-inner shadow-emerald-500/20'
                        : 'border-slate-700/80 bg-pitch-900/80 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="font-mono text-base font-extrabold">{b.label}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{b.desc}</div>
                  </button>
                );
              })}
            </div>

            {feedback && (
              <p
                role={feedback.type === 'err' ? 'alert' : 'status'}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  feedback.type === 'ok'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                }`}
              >
                {feedback.text}
              </p>
            )}

            <button
              type="button"
              onClick={handleLockIn}
              disabled={submitting || (Boolean(user) && !selectedBucket)}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {!user
                ? 'Sign in to predict'
                : submitting
                  ? 'Locking prediction…'
                  : `Lock in Over ${nextOver} prediction`}
            </button>
          </div>
        )}
      </div>

      {/* Prediction history */}
      <div className="card-glass rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Your Predictions
          </h3>
          {user && predictions.length > 0 && (
            <div className="flex items-center gap-1.5 font-mono text-[10px]" aria-label="Your prediction summary">
              <span className="rounded-full bg-slate-800 px-2 py-0.5 font-bold text-white">
                {summary.points} pts
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                {summary.exact} exact
              </span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                {summary.near} near
              </span>
              {summary.pending > 0 && (
                <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-sky-300">
                  {summary.pending} live
                </span>
              )}
            </div>
          )}
        </div>
        {!user ? (
          <p className="mt-2 text-xs text-slate-500">Sign in to track your predictions and points.</p>
        ) : predictions.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No predictions yet. Pick a runs bucket for the next over to climb the leaderboard!
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {predictions.slice(0, 12).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-pitch-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-200">
                    Inn {p.innings} · Over {p.over}
                  </span>
                  <span className="ml-2 font-mono text-slate-400">
                    pick <strong className="text-white">{p.bucket}</strong>
                  </span>
                  {p.status === 'scored' && p.actualRuns !== null && (
                    <span className="ml-2 font-mono text-[11px] text-slate-400">
                      (actual {p.actualRuns} → {p.actualBucket})
                    </span>
                  )}
                </div>
                {p.status === 'pending' ? (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                    Pending
                  </span>
                ) : (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.points} pts
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
