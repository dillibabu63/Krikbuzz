import { useState } from 'react';
import { FastForward, Play, RotateCcw, Shield } from 'lucide-react';
import { ApiError } from '../api';

interface AdminControlsProps {
  matchId: string;
  onSimulate: (payload: Record<string, unknown>) => Promise<void>;
}

const ACTIONS: { label: string; payload: Record<string, unknown>; cls: string }[] = [
  { label: 'Auto Ball', payload: {}, cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40' },
  { label: '0', payload: { runs: 0 }, cls: 'bg-slate-800 text-slate-200 border-slate-700' },
  { label: '1', payload: { runs: 1 }, cls: 'bg-sky-500/20 text-sky-200 border-sky-500/40' },
  { label: '4', payload: { runs: 4 }, cls: 'bg-emerald-600/30 text-emerald-200 border-emerald-400/50' },
  { label: '6', payload: { runs: 6 }, cls: 'bg-purple-600/30 text-purple-200 border-purple-400/50' },
  { label: 'W', payload: { isWicket: true, dismissalType: 'bowled' }, cls: 'bg-rose-600/30 text-rose-200 border-rose-400/50' },
  { label: 'WD', payload: { extraType: 'WD', extras: 1 }, cls: 'bg-amber-500/20 text-amber-200 border-amber-400/40' },
  { label: 'NB', payload: { extraType: 'NB', extras: 1 }, cls: 'bg-amber-500/20 text-amber-200 border-amber-400/40' },
];

export function AdminControls({ matchId, onSimulate }: AdminControlsProps) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function trigger(payload: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    try {
      await onSimulate(payload);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Simulation failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="card-glass rounded-2xl border-amber-500/30 p-3.5"
      aria-label="Admin simulation controls"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Shield className="h-3.5 w-3.5" />
          Admin Deck · {matchId}
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({ count: 6 })}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
          >
            <FastForward className="h-3 w-3" /> +1 Over
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({ action: 'reset' })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-pitch-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" /> New Cycle
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {ACTIONS.map((a) => (
          <button
            key={a.label}
            type="button"
            disabled={busy}
            onClick={() => trigger(a.payload)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition hover:brightness-125 disabled:opacity-50 ${a.cls}`}
          >
            {a.label === 'Auto Ball' && <Play className="h-3 w-3" />}
            {a.label}
          </button>
        ))}
      </div>

      {err && <p className="mt-2 text-xs text-rose-300">{err}</p>}
    </section>
  );
}
