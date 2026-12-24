import React from 'react';
import { NavLink } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Tv, 
  Target, 
  Trophy, 
  MessageSquare, 
  Sparkles, 
  ShieldAlert,
  Radio
} from 'lucide-react';

export const Sidebar: React.FC = () => {
  const navItems = [
    { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/match-centre', label: 'Match Centre', icon: Tv },
    { path: '/predictions', label: 'Predictions', icon: Target },
    { path: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { path: '/chat', label: 'Fan Chat', icon: MessageSquare },
    { path: '/ask-ai', label: 'Ask the Match', icon: Sparkles },
    { path: '/admin', label: 'Admin Panel', icon: ShieldAlert },
  ];

  return (
    <aside className="w-20 bg-[#17181D] border-r border-[#262830] flex flex-col items-center py-5 shrink-0 select-none z-30">
      {/* Logo mark */}
      <div className="mb-8 flex flex-col items-center group cursor-pointer">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#7057B8] to-[#00B8C7] flex items-center justify-center shadow-lg shadow-[#7057B8]/20 transition-transform group-hover:scale-105">
          <Radio className="w-6 h-6 text-white animate-pulse" />
        </div>
        <span className="text-[10px] font-bold text-[#F2F2F4] mt-1 tracking-wider uppercase">KrikLive</span>
      </div>

      {/* Nav items */}
      <nav className="flex-1 flex flex-col space-y-3 w-full px-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `
                flex flex-col items-center justify-center py-2.5 px-1 rounded-xl transition-all group relative
                ${isActive 
                  ? 'bg-[#7057B8] text-white shadow-md shadow-[#7057B8]/30 font-semibold' 
                  : 'text-[#9699A3] hover:text-[#F2F2F4] hover:bg-[#202126]'
                }
              `}
              title={item.label}
            >
              <Icon className="w-5 h-5 transition-transform group-hover:scale-110" />
              <span className="text-[10px] mt-1 tracking-tight text-center leading-tight">
                {item.label.split(' ')[0]}
              </span>
            </NavLink>
          );
        })}
      </nav>

      {/* Footer User Avatar */}
      <div className="mt-auto pt-4 border-t border-[#262830] flex flex-col items-center">
        <div className="w-10 h-10 rounded-full ring-2 ring-[#7057B8] overflow-hidden bg-[#262830]">
          <img 
            src="https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100" 
            alt="User profile" 
            className="w-full h-full object-cover"
          />
        </div>
        <span className="w-2 h-2 rounded-full bg-emerald-500 -mt-1 ring-2 ring-[#17181D]" />
      </div>
    </aside>
  );
};
