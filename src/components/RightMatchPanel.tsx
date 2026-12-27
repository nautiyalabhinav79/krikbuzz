import React from 'react';
import { useApp } from '../context/AppContext';
import { Activity, Zap, TrendingUp, Shield, Award } from 'lucide-react';

export const RightMatchPanel: React.FC = () => {
  const { activeMatch, simulateNextBall, user, wsStatus, lastSeq, apiConnected, openAuthModal } = useApp();
  const currInn = activeMatch.currentInnings === 1 ? activeMatch.innings1 : activeMatch.innings2;
  const statusLabel = apiConnected
    ? wsStatus === 'live'
      ? 'LIVE'
      : wsStatus === 'replaying'
      ? 'REPLAY'
      : 'SYNC'
    : 'DEMO';

  return (
    <aside className="w-80 bg-[#17181D] border-l border-[#262830] flex flex-col p-4 shrink-0 overflow-y-auto select-none hidden xl:flex">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <Activity className="w-4 h-4 text-[#00B8C7]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F2F2F4]">Live Match Centre</h3>
        </div>
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center space-x-1 ${wsStatus === 'live' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/20 text-amber-400 border-amber-500/30'}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${wsStatus === 'live' ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
          <span>{statusLabel}</span>
        </span>
      </div>

      {/* Main Scorecard Card */}
      <div className="bg-[#202126] border border-[#262830] rounded-xl p-4 mb-4 shadow-xl">
        <div className="text-xs text-[#9699A3] mb-2">{activeMatch.series}</div>
        
        {/* Teams & Scores */}
        <div className="space-y-3 mb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="text-lg">{activeMatch.team1.flag}</span>
              <span className="text-sm font-bold text-[#F2F2F4]">{activeMatch.team1.name}</span>
            </div>
            <span className="text-sm font-mono font-bold text-white">
              {activeMatch.currentInnings === 1 ? `${activeMatch.innings1.score}/${activeMatch.innings1.wickets}` : activeMatch.innings1.score}
              <span className="text-xs text-[#9699A3] ml-1">({activeMatch.innings1.overs})</span>
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="text-lg">{activeMatch.team2.flag}</span>
              <span className="text-sm font-bold text-[#F2F2F4]">{activeMatch.team2.name}</span>
            </div>
            <span className="text-sm font-mono font-bold text-[#00B8C7]">
              {activeMatch.currentInnings === 2 ? `${activeMatch.innings2.score}/${activeMatch.innings2.wickets}` : 'Yet to bat'}
              {activeMatch.currentInnings === 2 && <span className="text-xs text-[#9699A3] ml-1">({activeMatch.innings2.overs})</span>}
            </span>
          </div>
        </div>

        {/* Win Probability Bar */}
        <div className="mb-4">
          <div className="flex justify-between text-[11px] font-medium text-[#9699A3] mb-1">
            <span>{activeMatch.team1.shortName} ({activeMatch.winProbability.team1}%)</span>
            <span>{activeMatch.team2.shortName} ({activeMatch.winProbability.team2}%)</span>
          </div>
          <div className="h-2 w-full bg-[#262830] rounded-full overflow-hidden flex">
            <div 
              className="bg-[#7057B8] h-full transition-all duration-500" 
              style={{ width: `${activeMatch.winProbability.team1}%` }} 
            />
            <div 
              className="bg-[#00B8C7] h-full transition-all duration-500" 
              style={{ width: `${activeMatch.winProbability.team2}%` }} 
            />
          </div>
        </div>

        {/* Status / Run Rate */}
        <div className="bg-[#262830] rounded-lg p-2.5 text-xs text-[#F2F2F4] space-y-1">
          <div className="flex justify-between">
            <span className="text-[#9699A3]">Run Rate:</span>
            <span className="font-mono font-bold text-white">{currInn.runRate} RPO</span>
          </div>
          {currInn.requiredRunRate && (
            <div className="flex justify-between">
              <span className="text-[#9699A3]">Req. RR:</span>
              <span className="font-mono font-bold text-[#E72B83]">{currInn.requiredRunRate} RPO</span>
            </div>
          )}
        </div>
      </div>

      {/* Recent 6 Balls Timeline */}
      <div className="bg-[#202126] border border-[#262830] rounded-xl p-4 mb-4">
        <div className="text-xs font-semibold text-[#9699A3] uppercase tracking-wider mb-3 flex items-center justify-between">
          <span>Recent 6 Balls</span>
          <Zap className="w-3.5 h-3.5 text-amber-400" />
        </div>
        <div className="flex items-center space-x-2">
          {currInn.recentBalls.slice(0, 6).map((b, i) => (
            <div 
              key={i}
              className={`w-9 h-9 rounded-lg flex items-center justify-center font-mono font-bold text-xs shadow-md ${
                b.isWicket 
                  ? 'bg-[#E72B83] text-white animate-pulse' 
                  : b.isSix 
                  ? 'bg-purple-600 text-white' 
                  : b.isBoundary 
                  ? 'bg-[#00B8C7] text-black font-extrabold' 
                  : 'bg-[#262830] text-[#F2F2F4]'
              }`}
              title={b.commentary}
            >
              {b.isWicket ? 'W' : b.isSix ? '6' : b.runs}
            </div>
          ))}
          {currInn.recentBalls.length === 0 && (
            <div className="text-xs text-[#9699A3] italic py-2">No ball events yet</div>
          )}
        </div>
      </div>

      {/* AI Match Insight Card */}
      <div className="bg-gradient-to-br from-[#7057B8]/20 to-[#202126] border border-[#7057B8]/40 rounded-xl p-4 mb-4">
        <div className="flex items-center space-x-2 mb-2">
          <Award className="w-4 h-4 text-[#00B8C7]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-white">Gemini Match Insight</h4>
        </div>
        <p className="text-xs text-[#F2F2F4] leading-relaxed">
          {activeMatch.aiInsight}
        </p>
      </div>

      {/* Quick Match Simulator Action (Admin-enforced on server) */}
      <div className="mt-auto bg-[#202126] border border-[#262830] rounded-xl p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[#9699A3] uppercase tracking-wider">Quick Simulator</span>
          {apiConnected && (
            <span className="text-[10px] font-mono text-[#00B8C7]">seq #{lastSeq}</span>
          )}
        </div>
        {!apiConnected || user?.role === 'admin' ? (
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => simulateNextBall(1, false, false)}
              className="bg-[#262830] hover:bg-[#7057B8]/30 py-2 rounded-lg text-xs font-bold text-white border border-[#262830] transition-colors"
            >
              +1 Run
            </button>
            <button
              onClick={() => simulateNextBall(4, false, false)}
              className="bg-[#00B8C7]/20 hover:bg-[#00B8C7]/30 py-2 rounded-lg text-xs font-bold text-[#00B8C7] border border-[#00B8C7]/40 transition-colors"
            >
              4 Runs
            </button>
            <button
              onClick={() => simulateNextBall(6, false, true)}
              className="bg-purple-600/20 hover:bg-purple-600/30 py-2 rounded-lg text-xs font-bold text-purple-300 border border-purple-500/40 transition-colors"
            >
              6 Runs
            </button>
            <button
              onClick={() => simulateNextBall(0, true, false)}
              className="col-span-3 bg-[#E72B83]/20 hover:bg-[#E72B83]/30 py-2 rounded-lg text-xs font-bold text-[#E72B83] border border-[#E72B83]/40 transition-colors mt-1"
            >
              ⚡ Simulate Wicket Fall
            </button>
          </div>
        ) : (
          <div className="text-[11px] text-[#9699A3] leading-relaxed">
            Admin-only scoring controls.{' '}
            {!user && (
              <button onClick={openAuthModal} className="text-[#00B8C7] hover:underline font-semibold">
                Sign in as admin
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
