/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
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

export default function App() {
  return (
    <AppProvider>
      <Router>
        <div className="flex h-screen w-screen bg-[#17181D] text-[#F2F2F4] overflow-hidden font-sans">
          {/* Left Vertical Navigation Sidebar */}
          <Sidebar />

          {/* Main App Container */}
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <TopNav />

            {/* Content Area + Right Live Match Panel */}
            <div className="flex-1 flex overflow-hidden">
              <main className="flex-1 overflow-y-auto bg-[#17181D]">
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
