import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, ShieldCheck, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { ApiError } from '../api';
import type { AskResponse } from '../types';

interface AskMatchPanelProps {
  onAsk: (question: string) => Promise<AskResponse>;
}

interface QAEntry {
  id: number;
  question: string;
  answer: string;
  refused: boolean;
  source: string;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What is the current run rate?',
  'How many sixes and fours?',
  'What is the target and RRR?',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AskMatchPanel({ onAsk }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<QAEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  const speechCtor =
    typeof window !== 'undefined'
      ? (window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).SpeechRecognition ||
        (window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).webkitSpeechRecognition
      : undefined;

  async function submitQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await onAsk(clean);
      setHistory((prev) => [
        {
          id: Date.now(),
          question: clean,
          answer: res.answer,
          refused: res.refused,
          source: res.source,
        },
        ...prev.slice(0, 9),
      ]);
      setQuestion('');

      if (speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuestion(question);
  }

  // Bonus: Voice "Ask the match" via Web Speech API
  function toggleVoice() {
    if (!speechCtor) {
      setError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    setError(null);
    const rec = new speechCtor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setError('Could not capture voice. Check microphone permissions.');
    };
    rec.onend = () => {
      setListening(false);
    };
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <section className="card-glass rounded-2xl p-4" aria-label="Ask the match AI assistant">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            Ask the Match
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Strictly grounded in stored ball-by-ball stats · Never invents numbers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSpeakReplies((v) => !v)}
          aria-label={speakReplies ? 'Mute spoken answers' : 'Read answers aloud'}
          title={speakReplies ? 'Voice reply ON' : 'Voice reply OFF'}
          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
            speakReplies
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700/80 bg-pitch-900 text-slate-400 hover:text-white'
          }`}
        >
          {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. Who is the top scorer?"
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-pitch-900 px-3 py-2.5 text-xs text-white placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
          title={listening ? 'Listening… click to stop' : 'Voice Ask the Match'}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
            listening
              ? 'animate-pulse border-rose-400 bg-rose-500/20 text-rose-300'
              : 'border-slate-700 bg-pitch-900 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="h-10 shrink-0 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-45"
        >
          {loading ? '…' : 'Ask'}
        </button>
      </form>

      {listening && (
        <p className="mt-2 text-[11px] font-medium text-rose-300" role="status">
          Listening… speak your question now.
        </p>
      )}

      {error && (
        <p className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200" role="alert">
          {error}
        </p>
      )}

      {/* Suggestion chips */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(s)}
            className="rounded-full border border-slate-700/80 bg-pitch-900/70 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-200"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Answer history */}
      <div className="mt-4 space-y-2.5" aria-live="polite">
        {history.map((item) => (
          <div
            key={item.id}
            className={`rounded-xl border p-3 text-xs ${
              item.refused
                ? 'border-amber-500/35 bg-amber-950/20'
                : 'border-slate-800 bg-pitch-900/70'
            }`}
          >
            <div className="font-semibold text-slate-300">Q: {item.question}</div>
            <p className="mt-1.5 leading-relaxed text-white">{item.answer}</p>
            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              <span>{item.refused ? 'Guardrail refusal' : 'Verified from stored balls'}</span>
              <span>· {item.source}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
