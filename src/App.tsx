/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { TopNav } from './components/TopNav';
import { RightMatchPanel } from './components/RightMatchPanel';
import { AuthModal } from './components/AuthModal';

import { Dashboard } from './pages/Dashboard';
import { MatchCentre } from './pages/MatchCentre';
import { Predictions } from './pages/Predictions';
import { Leaderboard } from './pages/Leaderboard';
import { FanChat } from './pages/FanChat';
import { AskTheMatch } from './pages/AskTheMatch';
import { AdminDashboard } from './pages/AdminDashboard';

const LiveScoreAnnouncer: React.FC = () => {
  const { activeMatch, apiConnected } = useApp();
  if (!apiConnected) return null;
  const inn = activeMatch.currentInnings === 1 ? activeMatch.innings1 : activeMatch.innings2;
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {`${inn.teamName} ${inn.score} for ${inn.wickets} after ${inn.overs} overs`}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <Router>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#00B8C7] focus:text-black focus:font-bold focus:text-xs focus:shadow-lg"
        >
          Skip to main content
        </a>
        <LiveScoreAnnouncer />
        <div className="flex h-[100dvh] w-full max-w-full bg-[#17181D] text-[#F2F2F4] overflow-hidden font-sans">
          {/* Desktop Vertical Sidebar + Mobile Bottom Navigation */}
          <Sidebar />

          {/* Main App Container */}
          <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
            <TopNav />

            {/* Content Area + Right Live Match Panel */}
            <div className="flex-1 min-w-0 flex overflow-hidden">
              <main
                id="main-content"
                tabIndex={-1}
                className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-[#17181D] pb-20 md:pb-0 focus:outline-none"
              >
                <Routes>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/match-centre" element={<MatchCentre />} />
                  <Route path="/predictions" element={<Predictions />} />
                  <Route path="/leaderboard" element={<Leaderboard />} />
                  <Route path="/chat" element={<FanChat />} />
                  <Route path="/ask-ai" element={<AskTheMatch />} />
                  <Route path="/admin" element={<AdminDashboard />} />
                </Routes>
              </main>

              {/* Right Live Match Centre Quick Panel */}
              <RightMatchPanel />
            </div>
          </div>
        </div>
        <AuthModal />
      </Router>
    </AppProvider>
  );
}
