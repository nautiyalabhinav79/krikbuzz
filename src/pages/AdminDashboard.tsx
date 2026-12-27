import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ApiError, matchApi } from '../services/api';
import { ShieldAlert, Play, Square, RefreshCw, Radio, CheckCircle2, AlertTriangle, Send, LogIn } from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const {
    activeMatch,
    activeMatchKey,
    simulateNextBall,
    resetMatch,
    broadcastToServer,
    sendChatMessage,
    apiConnected,
    user,
    openAuthModal,
    simulatorRunning,
    setSimulatorRunning,
    lastSeq,
  } = useApp();
  const [broadcastText, setBroadcastText] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');

  const showSuccess = (msg: string) => {
    setErrorNotice('');
    setSuccessNotice(msg);
    setTimeout(() => setSuccessNotice(''), 4000);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim()) return;
    setErrorNotice('');

    if (!apiConnected) {
      sendChatMessage(`[ADMIN BROADCAST]: ${broadcastText}`, 'System Admin');
      setBroadcastText('');
      showSuccess('Announcement broadcasted locally to chat!');
      return;
    }

    try {
      await broadcastToServer(broadcastText.trim());
      setBroadcastText('');
      showSuccess('Announcement successfully broadcasted to all live chat users!');
    } catch (err) {
      setErrorNotice(err instanceof ApiError ? err.message : 'Broadcast failed.');
    }
  };

  const handleToggleSimulator = async (action: 'start' | 'stop') => {
    setErrorNotice('');
    try {
      const res = await matchApi.simulate(activeMatchKey, { action, intervalMs: 2500 });
      setSimulatorRunning(Boolean(res.running));
      showSuccess(
        action === 'start'
          ? `Always-live simulator started for ${activeMatchKey} (~2.5s interval).`
          : `Simulator stopped for ${activeMatchKey}.`,
      );
    } catch (err) {
      setErrorNotice(err instanceof ApiError ? err.message : 'Simulator control failed.');
    }
  };

  const isAdmin = !apiConnected || user?.role === 'admin';

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-full min-w-0">
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <ShieldAlert className="w-5 h-5 text-[#E72B83]" />
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#E72B83]/20 text-[#E72B83] uppercase">Control Center</span>
            {apiConnected && (
              <span className="text-[10px] font-mono text-[#00B8C7] bg-[#17181D] px-2 py-0.5 rounded border border-[#262830]">
                {activeMatchKey} • seq #{lastSeq}
              </span>
            )}
          </div>
          <h1 className="text-2xl font-black text-white">Match & Moderator Control Panel</h1>
          <p className="text-xs text-[#9699A3] mt-1">Simulate live ball events, control the always-live demo feed, and broadcast announcements.</p>
        </div>

        {apiConnected && isAdmin && (
          <div className="flex items-center space-x-2">
            <button
              onClick={() => void handleToggleSimulator('start')}
              disabled={simulatorRunning}
              className="px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 border border-emerald-500/40 text-emerald-400 text-xs font-bold flex items-center space-x-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{simulatorRunning ? 'Running' : 'Start Auto'}</span>
            </button>
            <button
              onClick={() => void handleToggleSimulator('stop')}
              disabled={!simulatorRunning}
              className="px-4 py-2.5 rounded-xl bg-[#E72B83]/20 hover:bg-[#E72B83]/30 disabled:opacity-50 border border-[#E72B83]/40 text-[#E72B83] text-xs font-bold flex items-center space-x-1.5"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          </div>
        )}
      </div>

      {!isAdmin && (
        <div className="bg-[#202126] border border-[#E72B83]/40 rounded-2xl p-6 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-[#E72B83] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-white">Administrator Access Required</h3>
              <p className="text-xs text-[#9699A3] mt-1">
                Simulator controls and broadcast endpoints are strictly enforced on the server for <code className="text-[#00B8C7]">admin</code> accounts only.
                {user ? ` You are signed in as ${user.name} (${user.role}).` : ' Please sign in with an admin account.'}
              </p>
            </div>
          </div>
          {!user && (
            <button
              onClick={openAuthModal}
              className="bg-[#7057B8] hover:bg-[#7057B8]/85 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center space-x-2 shrink-0"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      )}

      {successNotice && (
        <div role="status" className="bg-emerald-500/20 border border-emerald-500/40 rounded-xl p-4 text-xs font-bold text-emerald-400 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{successNotice}</span>
        </div>
      )}

      {errorNotice && (
        <div role="alert" className="bg-[#E72B83]/20 border border-[#E72B83]/40 rounded-xl p-4 text-xs font-bold text-[#E72B83] flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorNotice}</span>
        </div>
      )}

      {/* Simulator Controls Grid */}
      <div className={`grid grid-cols-1 md:grid-cols-2 gap-6 ${!isAdmin ? 'opacity-50 pointer-events-none select-none' : ''}`}>
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">Ball-by-Ball Live Simulator</h3>
            <Radio className={`w-4 h-4 ${simulatorRunning ? 'text-emerald-400 animate-pulse' : 'text-[#00B8C7]'}`} aria-hidden="true" />
          </div>
          <p className="text-xs text-[#9699A3]">
            Trigger persisted score updates and commentary events for <span className="text-white font-semibold">{activeMatch.team1.shortName} vs {activeMatch.team2.shortName}</span>.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 pt-2">
            <button onClick={() => simulateNextBall(0, false, false)} className="bg-[#262830] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] p-3 rounded-xl font-bold text-xs text-white transition-all">Dot Ball (0)</button>
            <button onClick={() => simulateNextBall(1, false, false)} className="bg-[#262830] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] p-3 rounded-xl font-bold text-xs text-white transition-all">Single (1)</button>
            <button onClick={() => simulateNextBall(2, false, false)} className="bg-[#262830] hover:bg-[#7057B8]/20 border border-[#262830] hover:border-[#7057B8] p-3 rounded-xl font-bold text-xs text-white transition-all">Double (2)</button>
            <button onClick={() => simulateNextBall(4, false, false)} className="bg-[#00B8C7]/20 border border-[#00B8C7]/40 p-3 rounded-xl font-bold text-xs text-[#00B8C7] transition-all">Boundary (4)</button>
            <button onClick={() => simulateNextBall(6, false, true)} className="bg-purple-600/20 border border-purple-500/40 p-3 rounded-xl font-bold text-xs text-purple-300 transition-all">Maximum (6)</button>
            <button onClick={() => simulateNextBall(0, true, false)} className="bg-[#E72B83]/20 border border-[#E72B83]/40 p-3 rounded-xl font-bold text-xs text-[#E72B83] transition-all">Wicket (W)</button>
            <button onClick={() => simulateNextBall(0, false, false, 'wide', 1)} className="bg-[#17181D] hover:bg-[#262830] border border-[#262830] p-2.5 rounded-xl font-bold text-[11px] text-amber-300 transition-all">Wide (+1)</button>
            <button onClick={() => simulateNextBall(1, false, false, 'no_ball', 1)} className="bg-[#17181D] hover:bg-[#262830] border border-[#262830] p-2.5 rounded-xl font-bold text-[11px] text-amber-300 transition-all">No Ball</button>
            <button onClick={() => simulateNextBall(0, false, false, 'leg_bye', 1)} className="bg-[#17181D] hover:bg-[#262830] border border-[#262830] p-2.5 rounded-xl font-bold text-[11px] text-[#9699A3] transition-all">Leg Bye</button>
          </div>

          <div className="pt-4 border-t border-[#262830] flex flex-wrap justify-between items-center gap-3">
            <span className="text-xs text-[#9699A3]">Reset Match Scoreboard (preserves seq):</span>
            <button
              type="button"
              onClick={resetMatch}
              className="bg-[#262830] hover:bg-[#E72B83]/20 text-[#E72B83] border border-[#262830] px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset State</span>
            </button>
          </div>
        </div>

        {/* Broadcast System Announcement */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">Broadcast System Announcement</h3>
            <Send className="w-4 h-4 text-[#7057B8]" aria-hidden="true" />
          </div>
          <p className="text-xs text-[#9699A3]">Send priority notification messages directly to the live fan chat stream.</p>

          <form onSubmit={(e) => void handleBroadcast(e)} className="space-y-4">
            <label htmlFor="admin-broadcast-text" className="sr-only">
              Official announcement text
            </label>
            <textarea
              id="admin-broadcast-text"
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
