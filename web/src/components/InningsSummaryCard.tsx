import { Sparkles, X } from 'lucide-react';
import type { InningsSummary } from '../types';

interface InningsSummaryCardProps {
  summary: InningsSummary;
  onDismiss?: () => void;
}

export function InningsSummaryCard({ summary, onDismiss }: InningsSummaryCardProps) {
  return (
    <article
      className="rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/60 via-pitch-900 to-pitch-900 p-4 shadow-lg"
      aria-label={`Innings ${summary.innings} AI summary`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Innings {summary.innings} Wrap · {summary.battingTeam}
            </h3>
            <p className="text-[10px] text-slate-400">AI Highlights · {summary.source}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss innings summary"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <p className="mt-2.5 text-sm font-medium text-slate-100">{summary.summary}</p>

      <ul className="mt-3 space-y-1.5">
        {summary.highlights.map((h, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
              {i + 1}
            </span>
            <span>{h}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
