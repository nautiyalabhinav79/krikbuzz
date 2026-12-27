import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ApiError } from '../services/api';
import { MessageSquare, Send, ThumbsUp, Users, Trash2, AlertCircle, LogIn } from 'lucide-react';

const ONLINE_PARTICIPANTS = [
  { name: 'Robart Alex', role: 'Writer, Editor', avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100' },
  { name: 'Anthony Gomes', role: 'Designer', avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100' },
  { name: 'Robarto Thuan', role: 'UX Designer', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100' },
  { name: 'Mogen Polshin', role: 'UI Designer', avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100' },
  { name: 'Shawon Rox', role: 'Writer, Editor', avatar: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=100' },
  { name: 'Jonathan Doe', role: 'UX Engineer', avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100' },
];

export const FanChat: React.FC = () => {
  const {
    chatMessages,
    sendChatMessage,
    submitChatToServer,
    deleteChatOnServer,
    activeMatch,
    apiConnected,
    user,
    openAuthModal,
    onlineCount,
  } = useApp();
  const [inputText, setInputText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || sending) return;
    setError('');

    if (!apiConnected) {
      sendChatMessage(inputText.trim());
      setInputText('');
      return;
    }

    if (!user) {
      openAuthModal();
      return;
    }

    setSending(true);
    try {
      await submitChatToServer(inputText.trim());
      setInputText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError(`Blocked by moderation (HTTP 422): ${err.message}`);
        } else if (err.status === 429) {
          setError(`Rate limit reached (HTTP 429): ${err.message}`);
        } else {
          setError(err.message);
        }
      } else {
        setError('Unable to send message.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await deleteChatOnServer(messageId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete message.');
    }
  };

  return (
    <div className="p-6 h-[calc(100vh-4rem)] flex flex-col xl:flex-row gap-6 max-w-full">
      {/* Left Chat Main */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 shadow-xl mb-4 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <MessageSquare className="w-5 h-5 text-[#00B8C7]" />
            <div>
              <h1 className="text-base font-black text-white">Live Fan Arena Chat</h1>
              <p className="text-xs text-[#9699A3]">{activeMatch.team1.shortName} vs {activeMatch.team2.shortName} Match Stream • Max 5 msgs / 10s</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>{apiConnected ? `${onlineCount} Online` : '1,420 Fans Online'}</span>
          </span>
        </div>

        {error && (
          <div className="mb-3 bg-[#E72B83]/15 border border-[#E72B83]/40 text-[#E72B83] rounded-xl px-4 py-2.5 text-xs flex items-center space-x-2 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 bg-[#202126] border border-[#262830] rounded-2xl p-6 overflow-y-auto space-y-4 mb-4 shadow-xl">
          {chatMessages.length === 0 ? (
            <div className="text-xs text-[#9699A3] italic text-center py-8">
              No messages in this match room yet. Start the conversation!
            </div>
          ) : (
            chatMessages.map((msg) => (
              <div key={msg.id} className={`flex items-start space-x-3 p-4 rounded-xl border ${msg.type === 'broadcast' ? 'bg-[#7057B8]/20 border-[#7057B8]/50' : msg.isAi ? 'bg-gradient-to-r from-[#7057B8]/20 to-[#262830] border-[#7057B8]/40' : 'bg-[#262830] border-[#262830]'}`}>
                <img
                  src={msg.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100'}
                  alt={msg.user}
                  className="w-10 h-10 rounded-xl object-cover ring-1 ring-[#7057B8] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-bold text-white">{msg.user}</span>
                      {msg.badge && (
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded uppercase ${msg.isAi ? 'bg-[#00B8C7]/20 text-[#00B8C7]' : msg.badge === 'Admin' ? 'bg-[#E72B83]/20 text-[#E72B83]' : 'bg-[#7057B8]/20 text-[#7057B8]'}`}>
                          {msg.badge}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] text-[#9699A3] font-mono">{msg.timestamp}</span>
                      {apiConnected && user?.role === 'admin' && (
                        <button
                          onClick={() => void handleDelete(msg.id)}
                          title="Delete message"
                          aria-label="Delete message"
                          className="p-1 rounded text-[#9699A3] hover:text-[#E72B83] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#F2F2F4] leading-relaxed break-words">{msg.text}</p>

                  <div className="flex items-center space-x-4 mt-3">
                    <button className="flex items-center space-x-1 text-[11px] text-[#9699A3] hover:text-white transition-colors">
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{msg.likes}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Input Form */}
        {apiConnected && !user ? (
          <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 flex items-center justify-between shrink-0 shadow-xl">
            <span className="text-xs text-[#9699A3]">Sign in to post moderated messages in live fan chat.</span>
            <button
              onClick={openAuthModal}
              className="bg-[#7057B8] hover:bg-[#7057B8]/85 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center space-x-2"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSend(e)} className="bg-[#202126] border border-[#262830] rounded-2xl p-3 flex items-center space-x-3 shrink-0 shadow-xl">
            <input
              type="text"
              value={inputText}
              maxLength={500}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Share your thoughts or cheer for your team..."
              className="flex-1 bg-[#17181D] text-xs text-[#F2F2F4] placeholder-[#9699A3] px-4 py-3 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8]"
            />
            <button
              type="submit"
              disabled={sending}
              className="bg-[#7057B8] hover:bg-[#7057B8]/80 disabled:opacity-60 text-white px-5 py-3 rounded-xl font-bold text-xs shadow-lg flex items-center space-x-2 transition-all"
            >
              <span>{sending ? 'Checking...' : 'Send'}</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>

      {/* Right Online Participants Panel */}
      <div className="w-full xl:w-72 bg-[#202126] border border-[#262830] rounded-2xl p-4 shadow-xl flex flex-col shrink-0">
        <div className="flex items-center space-x-2 mb-4 pb-3 border-b border-[#262830]">
          <Users className="w-4 h-4 text-[#00B8C7]" />
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">Online Participants</h3>
        </div>
        <div className="space-y-3 overflow-y-auto flex-1">
          {ONLINE_PARTICIPANTS.map((p, idx) => (
            <div key={idx} className="flex items-center space-x-3 p-2 rounded-xl hover:bg-[#262830] transition-colors">
              <div className="relative">
                <img src={p.avatar} alt={p.name} className="w-9 h-9 rounded-xl object-cover ring-1 ring-[#7057B8]" />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#202126]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold text-white truncate">{p.name}</div>
                <div className="text-[10px] text-[#9699A3] truncate">{p.role}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
