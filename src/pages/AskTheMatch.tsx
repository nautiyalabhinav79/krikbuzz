import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { AI_QUESTIONS } from '../data/mockData';
import { ApiError, matchApi } from '../services/api';
import { Sparkles, Send, Bot, User, ShieldAlert, Mic, MicOff, Volume2 } from 'lucide-react';

interface AskEntry {
  role: 'ai' | 'user';
  text: string;
  source?: 'groq' | 'gemini' | 'fallback';
  refused?: boolean;
}

export const AskTheMatch: React.FC = () => {
  const { activeMatch, activeMatchKey, apiConnected } = useApp();
  const [messages, setMessages] = useState<AskEntry[]>([
    {
      role: 'ai',
      text: `Hello! I am your Krikbuzz Live Match Assistant grounded strictly in ${activeMatch.team1.name} vs ${activeMatch.team2.name} stored match data. Ask about scores, batters, bowlers, run rates, partnerships, or win probability.`,
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const supportsVoice =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );

  const handleVoiceAsk = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition || isListening) return;
    const rec = new Recognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setIsListening(true);
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInputQuery(transcript);
        void handleAsk(transcript);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    rec.start();
  };

  const speakText = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  };

  useEffect(() => {
    setMessages([
      {
        role: 'ai',
        text: `Hello! I am your Krikbuzz Live Match Assistant grounded strictly in ${activeMatch.team1.name} vs ${activeMatch.team2.name} stored match data. Ask about scores, batters, bowlers, run rates, partnerships, or win probability.`,
      },
    ]);
  }, [activeMatch.id, activeMatch.team1.name, activeMatch.team2.name]);

  const handleAsk = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || isThinking) return;
    setInputQuery('');
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setIsThinking(true);

    if (!apiConnected) {
      const inn = activeMatch.currentInnings === 1 ? activeMatch.innings1 : activeMatch.innings2;
      setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          {
            role: 'ai',
            text: `Offline mode — stored snapshot for ${inn.teamName}: ${inn.score}/${inn.wickets} in ${inn.overs} overs (CRR: ${inn.runRate}). Connect backend for live grounded Groq Q&A.`,
            source: 'fallback',
          },
        ]);
        setIsThinking(false);
      }, 250);
      return;
    }

    try {
      const res = await matchApi.ask(activeMatchKey, trimmed);
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: res.answer,
          source: res.source,
          refused: res.refused,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: err instanceof ApiError ? err.message : 'Unable to reach Ask the Match service.',
          source: 'fallback',
          refused: true,
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 h-[calc(100dvh-4rem-4.5rem)] md:h-[calc(100dvh-4rem)] flex flex-col max-w-full min-w-0">
      {/* Header */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-3.5 sm:p-4 shadow-xl mb-3 sm:mb-4 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
          <Sparkles className="w-5 h-5 text-[#00B8C7] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-black text-white">Ask the Match — Groq AI Assistant</h1>
            <p className="text-[11px] sm:text-xs text-[#9699A3] truncate">Grounded strictly in stored match data &amp; ball-by-ball statistics</p>
          </div>
        </div>
      </div>

      {/* Preset Questions Chips */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-3 shrink-0">
        {AI_QUESTIONS.map((q) => (
          <button
            key={q.id}
            onClick={() => void handleAsk(q.question)}
            className="bg-[#202126] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] px-3.5 py-2 rounded-xl text-xs text-white font-medium whitespace-nowrap transition-all shadow"
          >
            💡 {q.question}
          </button>
        ))}
      </div>

      {/* Conversation Feed */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Ask the Match conversation"
        className="flex-1 min-h-0 bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 overflow-y-auto space-y-3 sm:space-y-4 mb-3 sm:mb-4 shadow-xl"
      >
        {messages.map((m, idx) => (
          <div key={idx} className={`flex items-start space-x-3 p-3.5 sm:p-4 rounded-xl border ${m.role === 'ai' ? 'bg-gradient-to-r from-[#7057B8]/20 to-[#262830] border-[#7057B8]/40' : 'bg-[#262830] border-[#262830] ml-auto max-w-xl'}`}>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${m.role === 'ai' ? 'bg-[#00B8C7] text-black font-bold' : 'bg-[#7057B8] text-white'}`}>
              {m.role === 'ai' ? (m.refused ? <ShieldAlert className="w-4 h-4" aria-hidden="true" /> : <Bot className="w-4 h-4" aria-hidden="true" />) : <User className="w-4 h-4" aria-hidden="true" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-[10px] font-bold text-[#9699A3] uppercase">{m.role === 'ai' ? 'Krikbuzz Intelligence' : 'You'}</span>
                {m.source && (
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#17181D] text-[#00B8C7]">
                    {m.source === 'groq' ? 'Groq Grounded' : m.source === 'gemini' ? 'Gemini Grounded' : 'DB Grounded Fallback'}
                  </span>
                )}
                {m.role === 'ai' && (
                  <button
                    type="button"
                    onClick={() => speakText(m.text)}
                    title="Read answer aloud"
                    aria-label="Read answer aloud"
                    className="p-1 text-[#9699A3] hover:text-[#00B8C7] transition-colors rounded"
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="text-xs text-[#F2F2F4] leading-relaxed break-words">{m.text}</p>
            </div>
          </div>
        ))}
        {isThinking && (
          <div role="status" className="flex items-center space-x-3 p-4 rounded-xl bg-[#262830] border border-[#262830] w-56">
            <div className="w-3 h-3 rounded-full bg-[#00B8C7] animate-ping" aria-hidden="true" />
            <span className="text-xs text-[#9699A3] font-medium">Analyzing stored match data...</span>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={(e) => { e.preventDefault(); void handleAsk(inputQuery); }} className="bg-[#202126] border border-[#262830] rounded-2xl p-2.5 sm:p-3 flex items-center space-x-2 sm:space-x-3 shrink-0 shadow-xl">
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={inputQuery}
          onChange={(e) => setInputQuery(e.target.value)}
          placeholder="Ask about win probability, scores, batters, or bowling figures..."
          className="flex-1 min-w-0 bg-[#17181D] text-xs text-[#F2F2F4] placeholder-[#9699A3] px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8]"
        />
        {supportsVoice && (
          <button
            type="button"
            onClick={handleVoiceAsk}
            title={isListening ? 'Listening...' : 'Voice Ask the Match'}
            aria-label={isListening ? 'Listening for question' : 'Ask by voice'}
            aria-pressed={isListening}
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center p-2.5 sm:p-3 rounded-xl border transition-all shrink-0 ${isListening ? 'bg-[#E72B83]/25 border-[#E72B83] text-[#E72B83] animate-pulse' : 'bg-[#17181D] hover:bg-[#262830] border-[#262830] text-[#00B8C7]'}`}
          >
            {isListening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
          </button>
        )}
        <button
          type="submit"
          disabled={isThinking}
          className="bg-[#00B8C7] hover:bg-[#00B8C7]/80 disabled:opacity-60 text-black px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs shadow-lg flex items-center space-x-1.5 sm:space-x-2 transition-all shrink-0"
        >
          <span>Ask AI</span>
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
};
