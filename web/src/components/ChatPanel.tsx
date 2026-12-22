import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, Shield, ShieldAlert } from 'lucide-react';
import { ApiError } from '../api';
import type { ChatMessage, User } from '../types';

interface ChatPanelProps {
  messages: ChatMessage[];
  user: User | null;
  onSend: (text: string) => Promise<void>;
  onOpenAuth: () => void;
}

export function ChatPanel({ messages, user, onSend, onOpenAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ type: 'moderated' | 'rate' | 'error'; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;
    setSending(true);
    setNotice(null);
    try {
      await onSend(clean);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setNotice({ type: 'moderated', text: err.message });
        } else if (err.status === 429) {
          setNotice({ type: 'rate', text: err.message });
        } else {
          setNotice({ type: 'error', text: err.message });
        }
      } else {
        setNotice({ type: 'error', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className="card-glass flex h-[430px] flex-col overflow-hidden rounded-2xl"
      aria-label="Live fan chat"
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          Fan Chat
        </h2>
        <span className="text-[10px] font-medium text-slate-400">
          AI moderated · 5 msgs / 10s
        </span>
      </div>

      {/* Messages */}
      <div
        className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto px-3 py-3"
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <MessageSquare className="mb-2 h-6 w-6 text-slate-700" />
            <p>No messages yet.</p>
            <p className="mt-0.5">Cheer your team — keep it clean!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.userId === user?.id;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className={`font-semibold ${isMe ? 'text-emerald-300' : 'text-slate-300'}`}>
                    {m.userName}
                  </span>
                  {m.userRole === 'admin' && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                      <Shield className="h-2.5 w-2.5" /> ADMIN
                    </span>
                  )}
                  <time dateTime={m.createdAt} className="text-slate-500">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
                <p
                  className={`max-w-[85%] break-words rounded-2xl px-3 py-1.5 text-xs leading-relaxed ${
                    isMe
                      ? 'rounded-tr-sm bg-emerald-600/30 text-emerald-50 border border-emerald-500/30'
                      : 'rounded-tl-sm bg-slate-800/90 text-slate-100 border border-slate-700/60'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Moderation / rate limit alert */}
      {notice && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
            notice.type === 'moderated'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-800/80 bg-pitch-900/70 p-2.5"
      >
        <label htmlFor="chat-input" className="sr-only">
          Send a chat message
        </label>
        <input
          id="chat-input"
          type="text"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something to the stadium…' : 'Sign in to join fan chat'}
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-pitch-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label={user ? 'Send message' : 'Sign in to chat'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-45"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
