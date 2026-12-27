import React from 'react';
import { useApp } from '../context/AppContext';
import { STANDINGS_DATA } from '../data/mockData';
import { 
  Trophy, 
  TrendingUp, 
  Users, 
  Activity, 
  Flame, 
  ShieldCheck, 
  ArrowUpRight, 
  Clock, 
  MapPin,
  Play
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from 'recharts';
import { useNavigate } from 'react-router-dom';

export const Dashboard: React.FC = () => {
  const { activeMatch, activeMatchId, matches, setActiveMatchId, apiError, matchesLoading, refreshMatches } = useApp();
  const navigate = useNavigate();
  const currInn = activeMatch.currentInnings === 1 ? activeMatch.innings1 : activeMatch.innings2;
  const activePartnership = currInn.partnerships[currInn.partnerships.length - 1];

  if (matchesLoading) {
    return (
      <div className="p-4 sm:p-6 space-y-6 max-w-full" role="status" aria-label="Loading match dashboard">
        <span className="sr-only">Loading matches and live scores...</span>
        <div className="h-36 rounded-2xl bg-[#202126] border border-[#262830] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="h-28 rounded-2xl bg-[#202126] border border-[#262830] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-2xl bg-[#202126] border border-[#262830] animate-pulse" />
          <div className="h-80 rounded-2xl bg-[#202126] border border-[#262830] animate-pulse" />
        </div>
      </div>
    );
  }

  // Transform overHistory for Recharts
  const chartData = currInn.overHistory.length > 0 ? currInn.overHistory : [
    { over: 1, runs: 8, wickets: 0, teamTotal: 8 },
    { over: 2, runs: 12, wickets: 0, teamTotal: 20 },
    { over: 3, runs: 7, wickets: 1, teamTotal: 27 },
    { over: 4, runs: 14, wickets: 0, teamTotal: 41 },
    { over: 5, runs: 9, wickets: 0, teamTotal: 50 },
    { over: 6, runs: 11, wickets: 1, teamTotal: 61 },
    { over: 7, runs: 8, wickets: 0, teamTotal: 69 },
    { over: 8, runs: 10, wickets: 0, teamTotal: 79 },
    { over: 9, runs: 13, wickets: 1, teamTotal: 92 },
    { over: 10, runs: 9, wickets: 0, teamTotal: 101 },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-full min-w-0">
      {apiError && (
        <div role="alert" className="bg-amber-500/15 border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs text-amber-300 font-medium flex flex-wrap items-center justify-between gap-2">
          <span>{apiError}</span>
          <button
            type="button"
            onClick={() => void refreshMatches()}
            className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold transition-colors"
          >
            Retry
          </button>
        </div>
      )}
      {/* Top Banner / Hero Card */}
      <div className="bg-gradient-to-r from-[#202126] via-[#262830] to-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-full bg-gradient-to-l from-[#7057B8]/20 to-transparent pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between relative z-10 gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold bg-[#E72B83]/20 text-[#E72B83] border border-[#E72B83]/30 flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-[#E72B83] animate-ping" aria-hidden="true" />
                <span>FEATURED LIVE MATCH</span>
              </span>
              <span className="text-xs text-[#9699A3] flex items-center space-x-1 min-w-0">
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{activeMatch.venue}</span>
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-wide mb-1">
              {activeMatch.team1.name} vs {activeMatch.team2.name}
            </h1>
            <p className="text-xs sm:text-sm text-[#9699A3]">{activeMatch.series}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => navigate('/match-centre')}
              className="bg-[#7057B8] hover:bg-[#7057B8]/80 text-white px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-lg shadow-[#7057B8]/30 transition-all flex items-center space-x-2"
            >
              <Play className="w-4 h-4 fill-white" aria-hidden="true" />
              <span>Match Centre</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/ask-ai')}
              className="bg-[#202126] hover:bg-[#262830] text-[#00B8C7] border border-[#00B8C7]/30 px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all"
            >
              Ask AI Insights
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#9699A3] uppercase tracking-wider">Current Score</span>
            <Activity className="w-5 h-5 text-[#00B8C7]" />
          </div>
          <div className="text-2xl font-black text-white font-mono">
            {currInn.score}/{currInn.wickets} <span className="text-xs text-[#9699A3] font-normal">({currInn.overs} ov)</span>
          </div>
          <div className="text-xs text-emerald-400 mt-2 flex items-center space-x-1 font-medium">
            <span>Run Rate: {currInn.runRate} RPO</span>
          </div>
        </div>

        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#9699A3] uppercase tracking-wider">Win Probability</span>
            <TrendingUp className="w-5 h-5 text-[#7057B8]" />
          </div>
          <div className="text-2xl font-black text-white font-mono">
            {activeMatch.team1.shortName}: {activeMatch.winProbability.team1}%
          </div>
          <div className="text-xs text-[#00B8C7] mt-2 font-medium">
            {activeMatch.team2.shortName}: {activeMatch.winProbability.team2}% chance
          </div>
        </div>

        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#9699A3] uppercase tracking-wider">Active Partnership</span>
            <Flame className="w-5 h-5 text-[#E72B83]" />
          </div>
          <div className="text-2xl font-black text-white font-mono">
            {activePartnership ? activePartnership.runs : 0} <span className="text-xs text-[#9699A3] font-normal">runs ({activePartnership ? activePartnership.balls : 0} balls)</span>
          </div>
          <div className="text-xs text-[#9699A3] mt-2">
            {activePartnership ? `${activePartnership.batter1} & ${activePartnership.batter2}` : 'Awaiting first ball'}
          </div>
        </div>

        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#9699A3] uppercase tracking-wider">Series Standings (Demo)</span>
            <Trophy className="w-5 h-5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="text-2xl font-black text-white font-mono">
            1st <span className="text-xs text-[#9699A3] font-normal">of 8 Teams</span>
          </div>
          <div className="text-xs text-emerald-400 mt-2 font-medium">
            Sample NRR: +1.420 (Demo data)
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Runs Per Over Chart (Recharts) */}
        <div className="lg:col-span-2 bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Runs Per Over Progression</h3>
              <p className="text-xs text-[#9699A3]">Comparison of over-by-over scoring rate</p>
            </div>
            <div className="flex items-center space-x-2">
              <span className="w-3 h-3 rounded bg-[#00B8C7]" />
              <span className="text-xs text-[#F2F2F4]">Runs Scored</span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRuns" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00B8C7" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#00B8C7" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#262830" />
                <XAxis dataKey="over" stroke="#9699A3" fontSize={11} />
                <YAxis stroke="#9699A3" fontSize={11} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#262830', borderColor: '#262830', borderRadius: '12px', color: '#fff' }}
                  formatter={(value: any) => [`${value} Runs`, 'Over Runs']}
                />
                <Area type="monotone" dataKey="runs" stroke="#00B8C7" strokeWidth={3} fillOpacity={1} fill="url(#colorRuns)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Series Standings Mini Table (clearly marked demo data) */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col min-w-0">
          <div className="flex items-center justify-between mb-4 gap-2">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Points Table</h3>
              <span className="text-[10px] text-amber-300/80 uppercase font-semibold">Demo standings data</span>
            </div>
            <button type="button" onClick={() => navigate('/leaderboard')} className="text-xs text-[#00B8C7] hover:underline flex items-center space-x-1 shrink-0">
              <span>View all</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-3 flex-1 overflow-y-auto">
            {STANDINGS_DATA.slice(0, 5).map((row) => (
              <div key={row.pos} className="flex items-center justify-between py-2 border-b border-[#262830] last:border-0 text-xs">
                <div className="flex items-center space-x-3">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold font-mono ${row.pos === 1 ? 'bg-amber-400 text-black' : row.pos <= 2 ? 'bg-[#7057B8] text-white' : 'bg-[#262830] text-[#9699A3]'}`}>
                    {row.pos}
                  </span>
                  <span className="font-semibold text-white">{row.team}</span>
                </div>
                <div className="flex items-center space-x-4 font-mono">
                  <span className="text-[#9699A3]">P: {row.p}</span>
                  <span className="text-white font-bold">{row.pts} PTS</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Matches List */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Other Matches in Series</h3>
        {matches.length === 0 ? (
          <div className="text-xs text-[#9699A3] italic py-4">No matches available right now.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === activeMatchId}
                onClick={() => setActiveMatchId(m.id)}
                className={`w-full text-left bg-[#262830] border rounded-xl p-4 cursor-pointer transition-all hover:border-[#7057B8] ${m.id === activeMatchId ? 'border-[#7057B8] shadow-lg shadow-[#7057B8]/20' : 'border-[#262830]'}`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#17181D] text-[#9699A3] uppercase">
                    {m.format} • {m.status.toUpperCase()}
                  </span>
                  <span className="text-xs text-[#00B8C7] font-semibold shrink-0">{m.team1.shortName} vs {m.team2.shortName}</span>
                </div>
                <div className="text-xs font-bold text-white truncate mb-1">{m.series}</div>
                <div className="text-xs text-[#9699A3] truncate">{m.summary}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
