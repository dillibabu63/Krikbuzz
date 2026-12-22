import { Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '../types';

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  currentUserId?: string;
}

export function Leaderboard({ entries, currentUserId }: LeaderboardProps) {
  return (
    <section className="card-glass rounded-2xl p-4" aria-label="Prediction leaderboard">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Trophy className="h-4 w-4 text-amber-400" />
          Live Leaderboard
        </h2>
        <span className="text-[11px] text-slate-400">{entries.length} fans</span>
      </div>

      {entries.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
          No predictions scored yet. Lock in the next over to claim #1!
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="pb-2 pr-2">#</th>
                <th className="pb-2 pr-2">Fan</th>
                <th className="pb-2 px-1 text-center" title="Exact hits (10 pts)">Exact</th>
                <th className="pb-2 px-1 text-center" title="Adjacent hits (3 pts)">Near</th>
                <th className="pb-2 pl-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {entries.map((entry) => {
                const isMe = entry.userId === currentUserId;
                return (
                  <tr
                    key={entry.userId}
                    className={isMe ? 'bg-emerald-500/10 text-emerald-100' : 'text-slate-200'}
                  >
                    <td className="py-2.5 pr-2 font-mono font-bold">
                      {entry.rank <= 3 ? (
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full ${
                            entry.rank === 1
                              ? 'bg-amber-500/20 text-amber-300'
                              : entry.rank === 2
                                ? 'bg-slate-400/20 text-slate-200'
                                : 'bg-orange-500/20 text-orange-300'
                          }`}
                        >
                          <Medal className="h-3 w-3" />
                        </span>
                      ) : (
                        entry.rank
                      )}
                    </td>
                    <td className="max-w-[130px] truncate py-2.5 pr-2 font-medium">
                      {entry.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold text-emerald-300">
                          YOU
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-1 text-center font-mono text-emerald-400">
                      {entry.exactHits}
                    </td>
                    <td className="py-2.5 px-1 text-center font-mono text-amber-300">
                      {entry.adjacentHits}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono text-sm font-extrabold text-white">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
