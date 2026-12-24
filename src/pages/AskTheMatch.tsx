import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { AI_QUESTIONS } from '../data/mockData';
import { Sparkles, Send, Bot, User, CheckCircle2 } from 'lucide-react';

export const AskTheMatch: React.FC = () => {
  const { activeMatch } = useApp();
  const [messages, setMessages] = useState<Array<{ role: 'ai' | 'user'; text: string }>>([
    {
      role: 'ai',
      text: `Hello! I am your Gemini Cricket Intelligence Assistant grounded in ${activeMatch.team1.name} vs ${activeMatch.team2.name} live match data. Ask me anything about player stats, win probability, tactical matchups, or pitch conditions.`
    }
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const handleAsk = (queryText: string) => {
    if (!queryText.trim()) return;
    const userMsg = queryText;
    setInputQuery('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setIsThinking(true);

    setTimeout(() => {
      let aiReply = '';
      const qLower = userMsg.toLowerCase();
      if (qLower.includes('anchor') || qLower.includes('batting')) {
        aiReply = `For ${activeMatch.innings2.teamName}, Travis Head is anchoring the innings with 68* off 41 balls (SR: 165.8) alongside Steve Smith (32* off 21 balls). They have built an unbeaten 74-run partnership off 42 balls.`;
      } else if (qLower.includes('projected') || qLower.includes('score')) {
        aiReply = `Based on the current run rate of ${activeMatch.innings2.runRate} RPO and 28 balls remaining, the projected final score for Australia is 188-192 runs, which is comfortably above the target of 185.`;
      } else if (qLower.includes('bowling') || qLower.includes('yorker')) {
        aiReply = `Jasprit Bumrah is scheduled to bowl the 16th over. Expect heavy usage of wide yorkers and slower-bouncers to counter Travis Head's onslaught.`;
      } else {
        aiReply = `Analysis of "${userMsg}": Australia currently holds a 58% win probability with 43 required in 28 balls. The pitch at MCG remains true with slight evening dew assisting batters.`;
      }

      setMessages(prev => [...prev, { role: 'ai', text: aiReply }]);
      setIsThinking(false);
    }, 800);
  };

  return (
    <div className="p-6 h-[calc(100vh-4rem)] flex flex-col max-w-full">
      {/* Header */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 shadow-xl mb-4 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <Sparkles className="w-5 h-5 text-[#00B8C7]" />
          <div>
            <h1 className="text-base font-black text-white">Ask the Match — Gemini AI Assistant</h1>
            <p className="text-xs text-[#9699A3]">Grounded in real-time match data, ball-by-ball statistics & pitch telemetry</p>
          </div>
        </div>
      </div>

      {/* Preset Questions Chips */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-3 shrink-0">
        {AI_QUESTIONS.map(q => (
          <button
            key={q.id}
            onClick={() => handleAsk(q.question)}
            className="bg-[#202126] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] px-3.5 py-2 rounded-xl text-xs text-white font-medium whitespace-nowrap transition-all shadow"
          >
            💡 {q.question}
          </button>
        ))}
      </div>

      {/* Conversation Feed */}
      <div className="flex-1 bg-[#202126] border border-[#262830] rounded-2xl p-6 overflow-y-auto space-y-4 mb-4 shadow-xl">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex items-start space-x-3 p-4 rounded-xl border ${m.role === 'ai' ? 'bg-gradient-to-r from-[#7057B8]/20 to-[#262830] border-[#7057B8]/40' : 'bg-[#262830] border-[#262830] ml-auto max-w-xl'}`}>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${m.role === 'ai' ? 'bg-[#00B8C7] text-black font-bold' : 'bg-[#7057B8] text-white'}`}>
              {m.role === 'ai' ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
            </div>
            <div className="flex-1">
              <div className="text-[10px] font-bold text-[#9699A3] uppercase mb-1">{m.role === 'ai' ? 'Gemini Intelligence' : 'You'}</div>
              <p className="text-xs text-[#F2F2F4] leading-relaxed">{m.text}</p>
            </div>
          </div>
        ))}
        {isThinking && (
          <div className="flex items-center space-x-3 p-4 rounded-xl bg-[#262830] border border-[#262830] w-48">
            <div className="w-3 h-3 rounded-full bg-[#00B8C7] animate-ping" />
            <span className="text-xs text-[#9699A3] font-medium">Gemini analyzing stats...</span>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={(e) => { e.preventDefault(); handleAsk(inputQuery); }} className="bg-[#202126] border border-[#262830] rounded-2xl p-3 flex items-center space-x-3 shrink-0 shadow-xl">
        <input
          type="text"
          value={inputQuery}
          onChange={(e) => setInputQuery(e.target.value)}
          placeholder="Ask about win probability, player matchups, or tactical changes..."
          className="flex-1 bg-[#17181D] text-xs text-[#F2F2F4] placeholder-[#9699A3] px-4 py-3 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8]"
        />
        <button
          type="submit"
          className="bg-[#00B8C7] hover:bg-[#00B8C7]/80 text-black px-5 py-3 rounded-xl font-bold text-xs shadow-lg flex items-center space-x-2 transition-all"
        >
          <span>Ask AI</span>
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
