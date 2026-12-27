import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  const navigate = useNavigate();
  const [showMatchDropdown, setShowMatchDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const matchDropdownRef = useRef<HTMLDivElement>(null);
  const matchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (matchDropdownRef.current && !matchDropdownRef.current.contains(e.target as Node)) {
        setShowMatchDropdown(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showMatchDropdown) {
          setShowMatchDropdown(false);
          matchTriggerRef.current?.focus();
        }
        if (searchFocused) {
          setSearchFocused(false);
        }
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showMatchDropdown, searchFocused]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const matchingMatches = trimmedQuery
    ? matches.filter((m) =>
        [
          m.title,
          m.series,
          m.venue,
          m.team1.name,
          m.team1.shortName,
          m.team2.name,
          m.team2.shortName,
          m.format,
        ].some((field) => field.toLowerCase().includes(trimmedQuery)),
      )
    : [];

  return (
    <header className="h-16 bg-[#17181D] border-b border-[#262830] px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0 select-none z-30 w-full max-w-full">
      {/* Left: Brand + Match Selector */}
      <div className="flex items-center space-x-2 sm:space-x-4 md:space-x-6 min-w-0">
        <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
          <span className="text-base sm:text-xl font-black tracking-wider text-white font-mono">
            KRIK<span className="text-[#00B8C7]">BUZZ</span>
          </span>
          <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#7057B8]/20 text-[#7057B8] border border-[#7057B8]/30 uppercase tracking-widest">
            Live AI
          </span>
        </div>

        <div className="hidden sm:block h-6 w-[1px] bg-[#262830] shrink-0" />

        {/* Match Switcher Dropdown */}
        <div className="relative min-w-0" ref={matchDropdownRef}>
          <button
            ref={matchTriggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={showMatchDropdown}
            aria-controls="active-match-menu"
            onClick={() => setShowMatchDropdown((prev) => !prev)}
            className="flex items-center space-x-1.5 sm:space-x-3 bg-[#202126] hover:bg-[#262830] px-2.5 sm:px-3.5 min-h-[38px] py-1.5 rounded-xl border border-[#262830] text-xs sm:text-sm text-[#F2F2F4] transition-all max-w-[148px] sm:max-w-[240px]"
          >
            <span
              className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0 ${wsStatus === 'live' ? 'bg-emerald-500 animate-ping' : apiConnected ? 'bg-amber-400' : 'bg-[#9699A3]'}`}
              aria-hidden="true"
            />
            <span className="font-medium truncate">
              {activeMatch.team1.shortName} vs {activeMatch.team2.shortName}
              <span className="hidden sm:inline"> • {activeMatch.format}</span>
            </span>
            <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9699A3] shrink-0" aria-hidden="true" />
          </button>

          {showMatchDropdown && (
            <div
              id="active-match-menu"
              role="menu"
              aria-label="Select active match"
              className="absolute top-full mt-2 left-0 w-[min(20rem,calc(100vw-1.5rem))] bg-[#202126] border border-[#262830] rounded-xl shadow-2xl py-2 z-50"
            >
              <div className="px-3 py-1.5 text-xs font-semibold text-[#9699A3] uppercase tracking-wider">
                Select Active Match
              </div>
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActiveMatchId(m.id);
                    setShowMatchDropdown(false);
                    matchTriggerRef.current?.focus();
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-[#262830] flex items-center justify-between transition-colors ${m.id === activeMatchId ? 'bg-[#7057B8]/10 border-l-2 border-[#7057B8]' : ''}`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-sm font-semibold text-[#F2F2F4] flex items-center space-x-2">
                      <span>{m.team1.flag} {m.team1.shortName}</span>
                      <span className="text-[#9699A3]">vs</span>
                      <span>{m.team2.flag} {m.team2.shortName}</span>
                    </div>
                    <div className="text-xs text-[#9699A3] mt-0.5 truncate">{m.series}</div>
                  </div>
                  {m.id === activeMatchId && <CheckCircle2 className="w-4 h-4 text-[#00B8C7] shrink-0" aria-hidden="true" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Middle: Functional Match Filter Search (filters loaded matches) */}
      <div className="hidden lg:flex items-center flex-1 max-w-md mx-4" ref={searchRef}>
        <div className="relative w-full">
          <label htmlFor="topnav-match-search" className="sr-only">
            Filter loaded matches by team, venue, or series
          </label>
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-[#9699A3]" aria-hidden="true" />
          <input
            id="topnav-match-search"
            type="search"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Find a match by team, venue or series..."
            className="w-full bg-[#202126] text-sm text-[#F2F2F4] placeholder-[#9699A3] pl-10 pr-4 py-2 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8] transition-colors"
          />
          {searchFocused && trimmedQuery.length > 0 && (
            <div
              role="listbox"
              aria-label="Matching matches"
              className="absolute top-full mt-2 left-0 right-0 bg-[#202126] border border-[#262830] rounded-xl shadow-2xl py-1.5 z-50"
            >
              {matchingMatches.length > 0 ? (
                matchingMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={m.id === activeMatchId}
                    onClick={() => {
                      setActiveMatchId(m.id);
                      setSearchQuery('');
                      setSearchFocused(false);
                      navigate('/match-centre');
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[#262830] transition-colors"
                  >
                    <div className="text-xs font-bold text-white">{m.title}</div>
                    <div className="text-[11px] text-[#9699A3] truncate">{m.venue} • {m.status.toUpperCase()}</div>
                  </button>
                ))
              ) : (
                <div className="px-4 py-2.5 text-xs text-[#9699A3]">
                  No loaded matches found for &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Points, Notifications & Profile */}
      <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
        {/* Fan Points Badge */}
        <div className="hidden sm:flex items-center space-x-2 bg-[#202126] px-3 py-1.5 rounded-xl border border-[#262830]">
          <Coins className="w-4 h-4 text-amber-400" aria-hidden="true" />
          <span className="text-xs font-bold text-white font-mono">{userPoints.toLocaleString()} PTS</span>
        </div>

        {/* Wicket Push Notifications Toggle */}
        <button
          type="button"
          onClick={() => void toggleWicketAlerts()}
          title={wicketAlertsEnabled ? 'Wicket alerts ON (click to disable)' : 'Enable live wicket alerts'}
          aria-label={wicketAlertsEnabled ? 'Disable live wicket notifications' : 'Enable live wicket notifications'}
          aria-pressed={wicketAlertsEnabled}
          className={`relative min-w-[38px] min-h-[38px] flex items-center justify-center p-2 rounded-xl border transition-colors ${wicketAlertsEnabled ? 'bg-[#7057B8]/25 border-[#7057B8] text-[#00B8C7]' : 'bg-[#202126] hover:bg-[#262830] border-[#262830] text-[#9699A3] hover:text-[#F2F2F4]'}`}
        >
          <Bell className="w-4 h-4" aria-hidden="true" />
          {notificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#E72B83] text-[9px] font-bold text-white flex items-center justify-center animate-pulse">
              {notificationsCount}
            </span>
          )}
        </button>

        {/* User Profile / Auth */}
        <div className="flex items-center space-x-2 pl-2 border-l border-[#262830]">
          {user ? (
            <>
              <div className="hidden sm:flex w-9 h-9 rounded-xl overflow-hidden ring-1 ring-[#7057B8] bg-[#262830] items-center justify-center text-xs font-black text-white">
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
              <div className="hidden xl:block text-left leading-tight">
                <div className="text-xs font-bold text-[#F2F2F4]">{user.name}</div>
                <div className="text-[10px] text-[#00B8C7] capitalize">{user.role}</div>
              </div>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                className="min-w-[38px] min-h-[38px] flex items-center justify-center p-2 rounded-xl bg-[#202126] hover:bg-[#E72B83]/20 border border-[#262830] text-[#9699A3] hover:text-[#E72B83] transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              aria-label="Sign in"
              className="flex items-center space-x-1.5 sm:space-x-2 bg-[#7057B8] hover:bg-[#7057B8]/85 min-h-[38px] px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow transition-all"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
