import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { api } from './api';
import { useAuth } from './hooks/useAuth';
import { useMatchSocket } from './hooks/useMatchSocket';
import { useNotifications } from './hooks/useNotifications';
import { useOfflineScore } from './hooks/useOfflineScore';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { ScorecardView } from './components/ScorecardView';
import { PredictionsPanel } from './components/PredictionsPanel';
import { Leaderboard } from './components/Leaderboard';
import { ChatPanel } from './components/ChatPanel';
import { AskMatchPanel } from './components/AskMatchPanel';
import { AdminControls } from './components/AdminControls';
import { AuthModal } from './components/AuthModal';
import type { MatchSummary, Prediction, PredictionBucket } from './types';

type LeftTab = 'feed' | 'scorecard' | 'ask';
type MobileTab = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';

export default function App() {
  const { token, user, login, signup, logout } = useAuth();
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [leftTab, setLeftTab] = useState<LeftTab>('feed');
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [authOpen, setAuthOpen] = useState(false);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const notifications = useNotifications();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  }, []);

  const refreshPredictions = useCallback(async () => {
    if (!token) {
      setPredictions([]);
      return;
    }
    try {
      const res = await api.getPredictions(activeMatchId, token);
      setPredictions(res.predictions);
    } catch {
      // Ignore offline errors
    }
  }, [activeMatchId, token]);

  const ws = useMatchSocket({
    matchId: activeMatchId,
    onLiveWicket: (ball) => {
      notifications.notifyWicket(ball);
      showToast(`WICKET! ${ball.dismissedBatter || ball.batter} out (${ball.overLabel})`);
    },
    onPredictionsScored: (over, innings) => {
      refreshPredictions();
      showToast(`Over ${over} (Inn ${innings}) predictions scored!`);
    },
  });

  const { effectiveScorecard, isUsingCache } = useOfflineScore(activeMatchId, ws.scorecard);

  // Load match list
  useEffect(() => {
    api
      .listMatches()
      .then((res) => {
        setMatches(res.matches);
      })
      .catch(() => {});
  }, []);

  // Load initial chat & leaderboard whenever match changes
  useEffect(() => {
    api
      .getChat(activeMatchId)
      .then((res) => ws.setChat(res.messages))
      .catch(() => {});
    api
      .getLeaderboard(activeMatchId)
      .then((res) => ws.setLeaderboard(res.leaderboard))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMatchId]);

  useEffect(() => {
    refreshPredictions();
  }, [refreshPredictions]);

  const handlePredict = useCallback(
    async (innings: 1 | 2, over: number, bucket: PredictionBucket) => {
      if (!token) throw new Error('Please sign in first.');
      const res = await api.submitPrediction(activeMatchId, { innings, over, bucket }, token);
      setPredictions((prev) => [res.prediction, ...prev]);
    },
    [activeMatchId, token]
  );

  const handleSendChat = useCallback(
    async (text: string) => {
      if (!token) throw new Error('Please sign in first.');
      const res = await api.sendChat(activeMatchId, text, token);
      ws.appendChat(res.message);
    },
    [activeMatchId, token, ws]
  );

  const handleAsk = useCallback(
    (question: string) => api.askMatch(activeMatchId, question, token),
    [activeMatchId, token]
  );

  const handleSimulate = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!token) return;
      await api.simulate(activeMatchId, payload, token);
    },
    [activeMatchId, token]
  );

  return (
    <div className="min-h-screen pb-20 lg:pb-8">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-emerald-500 focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-slate-950"
      >
        Skip to live match centre
      </a>

      <Header
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={setActiveMatchId}
        connectionStatus={ws.status}
        latencyMs={ws.latencyMs}
        replayedCount={ws.replayedCount}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={logout}
        notificationsSupported={notifications.supported}
        notificationsEnabled={notifications.enabled}
        onToggleNotifications={async () => {
          const on = await notifications.toggle();
          showToast(on ? 'Wicket push notifications enabled!' : 'Wicket push notifications disabled.');
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-full border border-emerald-500/40 bg-pitch-900/95 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-2xl backdrop-blur-md lg:bottom-6"
        >
          {toast}
        </div>
      )}

      <main
        id="main-content"
        className="mx-auto max-w-7xl space-y-4 px-3 pt-4 sm:px-5"
      >
        {/* Error banner */}
        {ws.error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200"
          >
            {ws.error}
          </div>
        )}

        {/* Always-visible broadcast scoreboard */}
        <Scoreboard
          match={ws.match || matches.find((m) => m.id === activeMatchId) || null}
          scorecard={effectiveScorecard}
          isUsingCache={isUsingCache}
        />

        {/* Admin simulation bar */}
        {user?.role === 'admin' && (
          <AdminControls matchId={activeMatchId} onSimulate={handleSimulate} />
        )}

        {/* DESKTOP 2-COLUMN STADIUM GRID */}
        <div className="hidden gap-4 lg:grid lg:grid-cols-[1.35fr_0.95fr]">
          {/* Left column: Feed / Scorecard / Ask the Match */}
          <div className="space-y-3">
            <div className="flex gap-1.5 rounded-xl border border-slate-800 bg-pitch-900/70 p-1" role="tablist" aria-label="Match centre views">
              {(
                [
                  { id: 'feed', label: 'Ball-by-Ball', icon: Radio },
                  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
                  { id: 'ask', label: 'Ask the Match', icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = leftTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLeftTab(tab.id)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {leftTab === 'feed' && <BallFeed balls={ws.balls} summaries={ws.summaries} />}
            {leftTab === 'scorecard' && <ScorecardView scorecard={effectiveScorecard} />}
            {leftTab === 'ask' && <AskMatchPanel onAsk={handleAsk} />}
          </div>

          {/* Right column: Predictions + Leaderboard + Chat */}
          <div className="space-y-4">
            <PredictionsPanel
              scorecard={effectiveScorecard}
              predictions={predictions}
              user={user}
              onSubmit={handlePredict}
              onOpenAuth={() => setAuthOpen(true)}
            />
            <Leaderboard entries={ws.leaderboard} currentUserId={user?.id} />
            <ChatPanel
              messages={ws.chat}
              user={user}
              onSend={handleSendChat}
              onOpenAuth={() => setAuthOpen(true)}
            />
          </div>
        </div>

        {/* MOBILE SINGLE-COLUMN VIEW */}
        <div className="space-y-4 lg:hidden">
          {mobileTab === 'feed' && <BallFeed balls={ws.balls} summaries={ws.summaries} />}
          {mobileTab === 'scorecard' && <ScorecardView scorecard={effectiveScorecard} />}
          {mobileTab === 'predict' && (
            <div className="space-y-4">
              <PredictionsPanel
                scorecard={effectiveScorecard}
                predictions={predictions}
                user={user}
                onSubmit={handlePredict}
                onOpenAuth={() => setAuthOpen(true)}
              />
              <Leaderboard entries={ws.leaderboard} currentUserId={user?.id} />
            </div>
          )}
          {mobileTab === 'chat' && (
            <ChatPanel
              messages={ws.chat}
              user={user}
              onSend={handleSendChat}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {mobileTab === 'ask' && <AskMatchPanel onAsk={handleAsk} />}
        </div>
      </main>

      {/* Mobile bottom tab navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800/90 bg-pitch-950/95 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {(
            [
              { id: 'feed', label: 'Live', icon: Radio },
              { id: 'scorecard', label: 'Card', icon: ClipboardList },
              { id: 'predict', label: 'Predict', icon: Target },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'ask', label: 'Ask AI', icon: Sparkles },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'scale-110' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Floating trophy indicator when user has points on mobile */}
      {ws.leaderboard.length > 0 && mobileTab !== 'predict' && (
        <button
          type="button"
          onClick={() => setMobileTab('predict')}
          className="fixed bottom-16 right-3 z-20 inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-pitch-900/95 px-2.5 py-1.5 text-[10px] font-bold text-amber-300 shadow-lg lg:hidden"
        >
          <Trophy className="h-3 w-3" /> Board
        </button>
      )}

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onLogin={login}
        onSignup={signup}
      />
    </div>
  );
}
