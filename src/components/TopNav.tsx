import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Search, Bell, Coins, ChevronDown, CheckCircle2, LogIn, LogOut } from 'lucide-react';

export const TopNav: React.FC = () => {
  const {
    matches,
    activeMatch,
    activeMatchId,
    setActiveMatchId,
    userPoints,
    notificationsCount,
    user,
    openAuthModal,
    logout,
    wsStatus,
    apiConnected,
    wicketAlertsEnabled,
    toggleWicketAlerts,
  } = useApp();
  const [showMatchDropdown, setShowMatchDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <header className="h-16 bg-[#17181D] border-b border-[#262830] px-6 flex items-center justify-between shrink-0 select-none z-20">
      {/* Left: Brand + Match Selector */}
      <div className="flex items-center space-x-6">
        <div className="flex items-center space-x-2">
          <span className="text-xl font-black tracking-wider text-white font-mono">
            KRIK<span className="text-[#00B8C7]">BUZZ</span>
          </span>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#7057B8]/20 text-[#7057B8] border border-[#7057B8]/30 uppercase tracking-widest">
            Live AI
          </span>
        </div>

        <div className="h-6 w-[1px] bg-[#262830]" />

        {/* Match Switcher Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowMatchDropdown(!showMatchDropdown)}
            className="flex items-center space-x-3 bg-[#202126] hover:bg-[#262830] px-3.5 py-2 rounded-xl border border-[#262830] text-sm text-[#F2F2F4] transition-all"
          >
            <span className={`w-2.5 h-2.5 rounded-full ${wsStatus === 'live' ? 'bg-emerald-500 animate-ping' : apiConnected ? 'bg-amber-400' : 'bg-[#9699A3]'}`} />
            <span className="font-medium truncate max-w-[240px]">
              {activeMatch.team1.shortName} vs {activeMatch.team2.shortName} • {activeMatch.format}
            </span>
            <ChevronDown className="w-4 h-4 text-[#9699A3]" />
          </button>

          {showMatchDropdown && (
            <div className="absolute top-full mt-2 left-0 w-80 bg-[#202126] border border-[#262830] rounded-xl shadow-2xl py-2 z-50">
              <div className="px-3 py-1.5 text-xs font-semibold text-[#9699A3] uppercase tracking-wider">
                Select Active Match
              </div>
              {matches.map(m => (
                <button
                  key={m.id}
                  onClick={() => {
                    setActiveMatchId(m.id);
                    setShowMatchDropdown(false);
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-[#262830] flex items-center justify-between transition-colors ${m.id === activeMatchId ? 'bg-[#7057B8]/10 border-l-2 border-[#7057B8]' : ''}`}
                >
                  <div>
                    <div className="text-sm font-semibold text-[#F2F2F4] flex items-center space-x-2">
                      <span>{m.team1.flag} {m.team1.shortName}</span>
                      <span className="text-[#9699A3]">vs</span>
                      <span>{m.team2.flag} {m.team2.shortName}</span>
                    </div>
                    <div className="text-xs text-[#9699A3] mt-0.5">{m.series}</div>
                  </div>
                  {m.id === activeMatchId && <CheckCircle2 className="w-4 h-4 text-[#00B8C7]" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Middle: Search bar */}
      <div className="hidden md:flex items-center flex-1 max-w-md mx-8">
        <div className="relative w-full">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-[#9699A3]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search players, matches, venues or stats..."
            className="w-full bg-[#202126] text-sm text-[#F2F2F4] placeholder-[#9699A3] pl-10 pr-4 py-2 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8] transition-colors"
          />
        </div>
      </div>

      {/* Right: Points, Notifications & Profile */}
      <div className="flex items-center space-x-4">
        {/* Fan Points Badge */}
        <div className="hidden sm:flex items-center space-x-2 bg-[#202126] px-3 py-1.5 rounded-xl border border-[#262830]">
          <Coins className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold text-white font-mono">{userPoints.toLocaleString()} PTS</span>
        </div>

        {/* Wicket Push Notifications Toggle */}
        <button
          onClick={() => void toggleWicketAlerts()}
          title={wicketAlertsEnabled ? 'Wicket alerts ON (click to disable)' : 'Enable live wicket alerts'}
          aria-label={wicketAlertsEnabled ? 'Disable live wicket notifications' : 'Enable live wicket notifications'}
          aria-pressed={wicketAlertsEnabled}
          className={`relative p-2.5 rounded-xl border transition-colors ${wicketAlertsEnabled ? 'bg-[#7057B8]/25 border-[#7057B8] text-[#00B8C7]' : 'bg-[#202126] hover:bg-[#262830] border-[#262830] text-[#9699A3] hover:text-[#F2F2F4]'}`}
        >
          <Bell className="w-4 h-4" />
          {notificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#E72B83] text-[9px] font-bold text-white flex items-center justify-center animate-pulse">
              {notificationsCount}
            </span>
          )}
        </button>

        {/* User Profile / Auth */}
        <div className="flex items-center space-x-3 pl-2 border-l border-[#262830]">
          {user ? (
            <>
              <div className="w-9 h-9 rounded-xl overflow-hidden ring-1 ring-[#7057B8] bg-[#262830] flex items-center justify-center text-xs font-black text-white">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{user.name.slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div className="hidden lg:block text-left leading-tight">
                <div className="text-xs font-bold text-[#F2F2F4]">{user.name}</div>
                <div className="text-[10px] text-[#00B8C7] capitalize">{user.role}</div>
              </div>
              <button
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-xl bg-[#202126] hover:bg-[#E72B83]/20 border border-[#262830] text-[#9699A3] hover:text-[#E72B83] transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              onClick={openAuthModal}
              className="flex items-center space-x-2 bg-[#7057B8] hover:bg-[#7057B8]/85 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow transition-all"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
