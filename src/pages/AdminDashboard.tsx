import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShieldAlert, Play, RefreshCw, Radio, Users, CheckCircle2, AlertTriangle, Send } from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const { matches, activeMatchId, setActiveMatchId, simulateNextBall, resetMatch, sendChatMessage } = useApp();
  const [broadcastText, setBroadcastText] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  const handleBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim()) return;
    sendChatMessage(`[ADMIN BROADCAST]: ${broadcastText}`, 'System Admin');
    setBroadcastText('');
    setSuccessNotice('Announcement successfully broadcasted to all live chat users!');
    setTimeout(() => setSuccessNotice(''), 4000);
  };

  return (
    <div className="p-6 space-y-6 overflow-y-auto max-w-full">
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <ShieldAlert className="w-5 h-5 text-[#E72B83]" />
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#E72B83]/20 text-[#E72B83] uppercase">Control Center</span>
          </div>
          <h1 className="text-2xl font-black text-white">Match & Moderator Control Panel</h1>
          <p className="text-xs text-[#9699A3] mt-1">Simulate live ball events, manage active matches, and broadcast announcements.</p>
        </div>
      </div>

      {successNotice && (
        <div className="bg-emerald-500/20 border border-emerald-500/40 rounded-xl p-4 text-xs font-bold text-emerald-400 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Simulator Controls Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">Ball-by-Ball Live Simulator</h3>
            <Radio className="w-4 h-4 text-[#00B8C7] animate-pulse" />
          </div>
          <p className="text-xs text-[#9699A3]">Trigger real-time score updates and commentary events for the active match.</p>
          
          <div className="grid grid-cols-3 gap-3 pt-2">
            <button
              onClick={() => simulateNextBall(0, false, false)}
              className="bg-[#262830] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] p-3 rounded-xl font-bold text-xs text-white transition-all"
            >
              Dot Ball (0)
            </button>
            <button
              onClick={() => simulateNextBall(1, false, false)}
              className="bg-[#262830] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] p-3 rounded-xl font-bold text-xs text-white transition-all"
            >
              Single (1)
            </button>
            <button
              onClick={() => simulateNextBall(2, false, false)}
              className="bg-[#262830] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] p-3 rounded-xl font-bold text-xs text-white transition-all"
            >
              Double (2)
            </button>
            <button
              onClick={() => simulateNextBall(4, false, false)}
              className="bg-[#00B8C7]/20 border border-[#00B8C7]/40 p-3 rounded-xl font-bold text-xs text-[#00B8C7] transition-all"
            >
              Boundary (4)
            </button>
            <button
              onClick={() => simulateNextBall(6, false, true)}
              className="bg-purple-600/20 border border-purple-500/40 p-3 rounded-xl font-bold text-xs text-purple-300 transition-all"
            >
              Maximum (6)
            </button>
            <button
              onClick={() => simulateNextBall(0, true, false)}
              className="bg-[#E72B83]/20 border border-[#E72B83]/40 p-3 rounded-xl font-bold text-xs text-[#E72B83] transition-all"
            >
              Wicket (W)
            </button>
          </div>

          <div className="pt-4 border-t border-[#262830] flex justify-between items-center">
            <span className="text-xs text-[#9699A3]">Reset Match Scoreboard:</span>
            <button
              onClick={resetMatch}
              className="bg-[#262830] hover:bg-[#E72B83]/20 text-[#E72B83] border border-[#262830] px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset State</span>
            </button>
          </div>
        </div>

        {/* Broadcast System Announcement */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">Broadcast System Announcement</h3>
            <Send className="w-4 h-4 text-[#7057B8]" />
          </div>
          <p className="text-xs text-[#9699A3]">Send priority notification messages directly to the live fan chat stream.</p>
          
          <form onSubmit={handleBroadcast} className="space-y-4">
            <textarea
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value)}
              placeholder="Enter official tournament announcement or weather update..."
              className="w-full bg-[#17181D] text-xs text-white placeholder-[#9699A3] p-3.5 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8] h-28 resize-none"
            />
            <button
              type="submit"
              className="w-full bg-[#7057B8] hover:bg-[#7057B8]/80 text-white py-3 rounded-xl font-bold text-xs shadow-lg transition-all"
            >
              Broadcast Announcement
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
