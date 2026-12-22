import { Bell, BellOff, LogIn, LogOut, Radio, Shield, Wifi, WifiOff } from 'lucide-react';
import type { ConnectionState } from '../hooks/useMatchSocket';
import type { MatchSummary, User } from '../types';

interface HeaderProps {
  matches: MatchSummary[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
  connectionStatus: ConnectionState;
  latencyMs: number | null;
  replayedCount: number;
  user: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  notificationsSupported: boolean;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
}

export function Header({
  matches,
  activeMatchId,
  onSelectMatch,
  connectionStatus,
  latencyMs,
  replayedCount,
  user,
  onOpenAuth,
  onLogout,
  notificationsSupported,
  notificationsEnabled,
  onToggleNotifications,
}: HeaderProps) {
  const statusBadge = {
    live: { label: 'LIVE', dot: 'bg-emerald-400 animate-pulse-live', cls: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' },
    connecting: { label: 'CONNECTING', dot: 'bg-amber-400 animate-pulse', cls: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
    reconnecting: { label: 'CATCHING UP', dot: 'bg-amber-400 animate-pulse', cls: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
    offline: { label: 'OFFLINE', dot: 'bg-rose-400', cls: 'text-rose-300 border-rose-500/30 bg-rose-500/10' },
  }[connectionStatus];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-pitch-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-950/60">
            <Radio className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider ${statusBadge.cls}`}
                role="status"
                aria-live="polite"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusBadge.dot}`} />
                {statusBadge.label}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              {connectionStatus === 'offline' ? (
                <span className="inline-flex items-center gap-1 text-rose-300">
                  <WifiOff className="h-3 w-3" /> Cached scorecard
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Wifi className="h-3 w-3 text-emerald-400" />
                  {latencyMs !== null ? `${latencyMs}ms` : 'Synced'}
                  {replayedCount > 0 ? ` · +${replayedCount} replayed` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Match selector + actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {matches.length > 1 && (
            <label className="hidden sm:block">
              <span className="sr-only">Select match</span>
              <select
                value={activeMatchId}
                onChange={(e) => onSelectMatch(e.target.value)}
                className="rounded-lg border border-slate-700/80 bg-pitch-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortTitle} {m.autoSimulate ? '●' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {notificationsSupported && (
            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label={notificationsEnabled ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
              title={notificationsEnabled ? 'Wicket alerts ON' : 'Enable wicket push alerts'}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                notificationsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700/80 bg-pitch-900 text-slate-400 hover:text-white'
              }`}
            >
              {notificationsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-pitch-900 px-2.5 py-1.5 text-xs sm:flex">
                {user.role === 'admin' && (
                  <Shield className="h-3.5 w-3.5 text-amber-400" aria-label="Admin" />
                )}
                <span className="max-w-[110px] truncate font-medium text-slate-200">{user.name}</span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="flex h-8 items-center gap-1 rounded-lg border border-slate-700/80 bg-pitch-900 px-2.5 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile match switcher */}
      {matches.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 sm:hidden">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMatch(m.id)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                m.id === activeMatchId
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-pitch-900 text-slate-400'
              }`}
            >
              {m.shortTitle}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
