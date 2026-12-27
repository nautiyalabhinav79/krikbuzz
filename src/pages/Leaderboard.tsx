import React, { useEffect, useState } from 'react';
import { INITIAL_LEADERBOARD } from '../data/mockData';
import { useApp } from '../context/AppContext';
import { leaderboardApi } from '../services/api';
import { LeaderboardUser } from '../types';
import { Trophy, Award, Medal, Star, Filter, ArrowUpDown, ChevronLeft, ChevronRight, User } from 'lucide-react';

export const Leaderboard: React.FC = () => {
  const { matches, apiConnected, user, predictionVersion } = useApp();
  const [timeFilter, setTimeFilter] = useState<'weekly' | 'monthly' | 'alltime'>('alltime');
  const [matchFilter, setMatchFilter] = useState<string>('overall'); // 'overall' or matchId
  const [sortBy, setSortBy] = useState<'points' | 'accuracy' | 'correctPredictions'>('points');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [serverEntries, setServerEntries] = useState<LeaderboardUser[] | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [retryTick, setRetryTick] = useState<number>(0);
  const pageSize = 6;

  useEffect(() => {
    if (!apiConnected) {
      setServerEntries(null);
      setError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    const req =
      matchFilter === 'overall'
        ? leaderboardApi.global(timeFilter, 100)
        : leaderboardApi.byMatch(matchFilter, 100);
    req
      .then((res) => {
        if (cancelled) return;
        setServerEntries(
          res.leaderboard.map((u) => ({
            ...u,
            isCurrentUser: user ? u.userId === user.id : false,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setServerEntries([]);
          setError('Unable to load leaderboard from server.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiConnected, matchFilter, timeFilter, user, predictionVersion, retryTick]);

  const baseList = apiConnected && serverEntries !== null ? serverEntries : INITIAL_LEADERBOARD;

  // Filter logic (only needed for offline mock list)
  let filtered =
    apiConnected && serverEntries !== null
      ? [...baseList]
      : baseList.filter((u) => {
          if (timeFilter !== 'alltime' && u.timeframe && u.timeframe !== timeFilter) {
            return false;
          }
          if (matchFilter !== 'overall' && u.matchId && u.matchId !== matchFilter) {
            return false;
          }
          return true;
        });

  // Sorting logic
  filtered.sort((a, b) => {
    if (sortBy === 'points') return b.points - a.points;
    if (sortBy === 'accuracy') return b.accuracy - a.accuracy;
    return b.correctPredictions - a.correctPredictions;
  });

  // Re-assign ranks based on sorted position
  const rankedUsers: LeaderboardUser[] = filtered.map((u, idx) => ({
    ...u,
    rank: idx + 1,
  }));

  // Find current user
  const currentUser = rankedUsers.find((u) => u.isCurrentUser) || (user ? {
    rank: rankedUsers.length + 1,
    name: user.name,
    avatar: user.avatarUrl || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100',
    points: user.points,
    accuracy: user.stats.accuracyPct,
    correctPredictions: user.stats.exactMatches,
    badge: user.badge,
    isCurrentUser: true,
  } : {
    rank: 0,
    name: 'Guest Fan',
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100',
    points: 0,
    accuracy: 0,
    correctPredictions: 0,
    badge: 'Sign in to rank',
    isCurrentUser: true,
  });

  // Top 3 for Podium (from the full filtered list)
  const top3 = rankedUsers.slice(0, 3);
  const tableUsers = rankedUsers.slice(3);

  // Pagination for table users
  const totalPages = Math.max(1, Math.ceil(tableUsers.length / pageSize));
  const paginatedUsers = tableUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-full min-w-0">
      {/* Top Header */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <Trophy className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-amber-400/20 text-amber-400 uppercase tracking-wider">
              {apiConnected ? 'Global Standings & Rankings' : 'Demo Standings & Rankings'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">Prediction Grandmaster Leaderboard</h1>
          <p className="text-xs text-[#9699A3] mt-1">Top cricket analysts and predictor champions across the world.</p>
        </div>

        {/* Time Filters */}
        <div role="group" aria-label="Leaderboard timeframe" className="flex flex-wrap items-center bg-[#17181D] p-1 rounded-xl border border-[#262830] self-start md:self-auto">
          {(['weekly', 'monthly', 'alltime'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              aria-pressed={timeFilter === tf}
              onClick={() => { setTimeFilter(tf); setCurrentPage(1); }}
              className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-bold capitalize transition-all ${timeFilter === tf ? 'bg-[#7057B8] text-white shadow' : 'text-[#9699A3] hover:text-white'}`}
            >
              {tf === 'alltime' ? 'All-Time' : tf}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-[#E72B83]/15 border border-[#E72B83]/40 text-[#E72B83] rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="px-3 py-1 rounded-lg bg-[#E72B83]/20 hover:bg-[#E72B83]/30 font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Your Rank Card & Match Filter */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Your Rank Card */}
        <div className="bg-gradient-to-br from-[#7057B8]/20 to-[#202126] border border-[#7057B8]/40 rounded-2xl p-4 sm:p-6 shadow-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-4">
            <img src={currentUser.avatar} alt={currentUser.name} className="w-14 h-14 rounded-2xl object-cover ring-2 ring-[#7057B8]" />
            <div>
              <div className="text-[10px] text-[#00B8C7] uppercase tracking-wider font-bold">Your Standing</div>
              <div className="text-lg font-black text-white">{currentUser.name}</div>
              <div className="text-xs text-[#9699A3]">Global Rank <span className="text-white font-bold">#{currentUser.rank}</span></div>
            </div>
          </div>
          <div className="text-right font-mono">
            <div className="text-xl font-black text-amber-400">{currentUser.points.toLocaleString()} PTS</div>
            <div className="text-xs text-[#00B8C7]">{currentUser.accuracy}% Accuracy ({currentUser.correctPredictions} correct)</div>
          </div>
        </div>

        {/* Match Filter & Sorting Controls */}
        <div className="lg:col-span-2 bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-full sm:w-auto flex-1">
            <label htmlFor="lb-match-filter" className="block text-[10px] text-[#9699A3] uppercase font-bold mb-1">Match Filter</label>
            <select
              id="lb-match-filter"
              value={matchFilter}
              onChange={(e) => { setMatchFilter(e.target.value); setCurrentPage(1); }}
              className="w-full bg-[#17181D] text-xs text-white px-3.5 py-2.5 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8]"
            >
              <option value="overall">Overall Leaderboard (All Matches)</option>
              {matches.map((m) => (
                <option key={m.id} value={m.slug || m.id}>{m.team1.shortName} vs {m.team2.shortName} • {m.series}</option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-auto flex-1">
            <label htmlFor="lb-sort-by" className="block text-[10px] text-[#9699A3] uppercase font-bold mb-1">Sort By</label>
            <select
              id="lb-sort-by"
              value={sortBy}
              onChange={(e) => { setSortBy(e.target.value as 'points' | 'accuracy' | 'correctPredictions'); setCurrentPage(1); }}
              className="w-full bg-[#17181D] text-xs text-white px-3.5 py-2.5 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8]"
            >
              <option value="points">Total Points (High to Low)</option>
              <option value="accuracy">Prediction Accuracy (%)</option>
              <option value="correctPredictions">Correct Predictions</option>
            </select>
          </div>
        </div>
      </div>

      {/* Top Three Podium */}
      {top3.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* 2nd Place */}
          {top3[1] && (
            <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl flex flex-col items-center text-center relative order-2 md:order-1">
              <div className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-300 text-black font-black font-mono flex items-center justify-center text-xs">
                #2
              </div>
              <img src={top3[1].avatar} alt={top3[1].name} className="w-20 h-20 rounded-2xl object-cover ring-4 ring-slate-300 mb-4 shadow-lg" />
              <h3 className="text-base font-bold text-white mb-1">{top3[1].name}</h3>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded bg-[#7057B8]/20 text-[#7057B8] uppercase mb-3">
                {top3[1].badge}
              </span>
              <div className="text-lg font-black text-amber-400 font-mono">{top3[1].points.toLocaleString()} PTS</div>
              <div className="text-xs text-[#00B8C7] mt-1">{top3[1].accuracy}% Accuracy</div>
            </div>
          )}

          {/* 1st Place */}
          {top3[0] && (
            <div className="bg-gradient-to-b from-amber-500/20 to-[#202126] border border-amber-500/40 rounded-2xl p-6 shadow-2xl flex flex-col items-center text-center relative order-1 md:order-2 transform md:-translate-y-3">
              <div className="absolute top-4 right-4 w-9 h-9 rounded-full bg-amber-400 text-black font-black font-mono flex items-center justify-center text-sm shadow">
                👑 #1
              </div>
              <img src={top3[0].avatar} alt={top3[0].name} className="w-24 h-24 rounded-2xl object-cover ring-4 ring-amber-400 mb-4 shadow-xl" />
              <h3 className="text-lg font-black text-white mb-1">{top3[0].name}</h3>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded bg-amber-400/20 text-amber-400 uppercase mb-3">
                {top3[0].badge}
              </span>
              <div className="text-xl font-black text-amber-400 font-mono">{top3[0].points.toLocaleString()} PTS</div>
              <div className="text-xs text-[#00B8C7] mt-1">{top3[0].accuracy}% Accuracy</div>
            </div>
          )}

          {/* 3rd Place */}
          {top3[2] && (
            <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl flex flex-col items-center text-center relative order-3">
              <div className="absolute top-4 right-4 w-8 h-8 rounded-full bg-amber-700 text-white font-black font-mono flex items-center justify-center text-xs">
                #3
              </div>
              <img src={top3[2].avatar} alt={top3[2].name} className="w-20 h-20 rounded-2xl object-cover ring-4 ring-amber-700 mb-4 shadow-lg" />
              <h3 className="text-base font-bold text-white mb-1">{top3[2].name}</h3>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded bg-[#7057B8]/20 text-[#7057B8] uppercase mb-3">
                {top3[2].badge}
              </span>
              <div className="text-lg font-black text-amber-400 font-mono">{top3[2].points.toLocaleString()} PTS</div>
              <div className="text-xs text-[#00B8C7] mt-1">{top3[2].accuracy}% Accuracy</div>
            </div>
          )}
        </div>
      )}

      {/* Remaining Players Table */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl overflow-hidden">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Rankings Table</h3>
        
        {loading ? (
          <div role="status" className="py-12 text-center text-xs text-[#9699A3]">Loading rankings...</div>
        ) : paginatedUsers.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-xs">
              <caption className="sr-only">Prediction leaderboard rankings</caption>
              <thead>
                <tr className="border-b border-[#262830] text-[#9699A3]">
                  <th scope="col" className="pb-3 font-semibold">RANK</th>
                  <th scope="col" className="pb-3 font-semibold">USER &amp; BADGE</th>
                  <th scope="col" className="pb-3 font-semibold text-right">ACCURACY</th>
                  <th scope="col" className="pb-3 font-semibold text-right">CORRECT</th>
                  <th scope="col" className="pb-3 font-semibold text-right">POINTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262830]">
                {paginatedUsers.map((user) => (
                  <tr key={user.rank} className={`hover:bg-[#262830]/50 transition-colors ${user.isCurrentUser ? 'bg-[#7057B8]/15 border-l-2 border-[#7057B8]' : ''}`}>
                    <td className="py-4 font-mono font-bold text-sm">
                      <span className="w-8 h-8 rounded-full bg-[#17181D] text-[#9699A3] flex items-center justify-center">
                        #{user.rank}
                      </span>
                    </td>
                    <td className="py-4">
                      <div className="flex items-center space-x-3">
                        <img src={user.avatar} alt={user.name} className="w-10 h-10 rounded-xl object-cover ring-1 ring-[#7057B8]" />
                        <div>
                          <div className="text-sm font-bold text-white flex items-center space-x-2">
                            <span>{user.name}</span>
                            {user.isCurrentUser && <span className="text-[9px] bg-[#00B8C7]/20 text-[#00B8C7] px-1.5 py-0.5 rounded font-bold">YOU</span>}
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#7057B8]/20 text-[#7057B8] uppercase">
                            {user.badge}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 text-right font-mono font-bold text-[#00B8C7]">{user.accuracy}%</td>
                    <td className="py-4 text-right font-mono text-[#9699A3]">{user.correctPredictions}</td>
                    <td className="py-4 text-right font-mono font-bold text-white text-sm">{user.points.toLocaleString()} PTS</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-[#9699A3] italic">
            No leaderboard entries found for the selected filter combination.
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 mt-4 border-t border-[#262830] text-xs">
            <span className="text-[#9699A3]">
              Showing page {currentPage} of {totalPages}
            </span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center p-2 rounded-lg bg-[#17181D] hover:bg-[#262830] disabled:opacity-40 disabled:cursor-not-allowed border border-[#262830] text-white transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center p-2 rounded-lg bg-[#17181D] hover:bg-[#262830] disabled:opacity-40 disabled:cursor-not-allowed border border-[#262830] text-white transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
