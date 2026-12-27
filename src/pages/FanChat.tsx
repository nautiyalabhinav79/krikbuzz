import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ApiError } from '../services/api';
import { MessageSquare, Send, ThumbsUp, Users, Trash2, AlertCircle, LogIn } from 'lucide-react';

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
    <div className="p-4 sm:p-6 h-[calc(100dvh-4rem-4.5rem)] md:h-[calc(100dvh-4rem)] flex flex-col xl:flex-row gap-4 sm:gap-6 max-w-full min-w-0">
      {/* Left Chat Main */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-3.5 sm:p-4 shadow-xl mb-3 sm:mb-4 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
            <MessageSquare className="w-5 h-5 text-[#00B8C7] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-white">Live Fan Arena Chat</h1>
              <p className="text-[11px] sm:text-xs text-[#9699A3] truncate">{activeMatch.team1.shortName} vs {activeMatch.team2.shortName} Match Stream • Max 5 msgs / 10s</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 flex items-center space-x-1.5 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" aria-hidden="true" />
            <span>{apiConnected ? `${onlineCount} Online` : 'Presence Offline'}</span>
          </span>
        </div>

        {error && (
          <div role="alert" className="mb-3 bg-[#E72B83]/15 border border-[#E72B83]/40 text-[#E72B83] rounded-xl px-4 py-2.5 text-xs flex items-center space-x-2 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Messages Feed */}
        <div
          role="log"
          aria-live="polite"
          aria-label="Live fan chat messages"
          className="flex-1 min-h-0 bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 overflow-y-auto space-y-3 sm:space-y-4 mb-3 sm:mb-4 shadow-xl"
        >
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
                    <span className="flex items-center space-x-1 text-[11px] text-[#9699A3]">
                      <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{msg.likes}</span>
                    </span>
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
          <form onSubmit={(e) => void handleSend(e)} className="bg-[#202126] border border-[#262830] rounded-2xl p-2.5 sm:p-3 flex items-center space-x-2 sm:space-x-3 shrink-0 shadow-xl">
            <label htmlFor="fan-chat-input" className="sr-only">
              Fan chat message
            </label>
            <input
              id="fan-chat-input"
              type="text"
              value={inputText}
              maxLength={500}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Share your thoughts or cheer for your team..."
              className="flex-1 min-w-0 bg-[#17181D] text-xs text-[#F2F2F4] placeholder-[#9699A3] px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border border-[#262830] focus:outline-none focus:border-[#7057B8]"
            />
            <button
              type="submit"
              disabled={sending}
              className="bg-[#7057B8] hover:bg-[#7057B8]/80 disabled:opacity-60 text-white px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs shadow-lg flex items-center space-x-1.5 sm:space-x-2 transition-all shrink-0"
            >
              <span>{sending ? 'Checking...' : 'Send'}</span>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
        )}
      </div>

      {/* Right Live Presence Panel (honest WebSocket presence only — no fabricated user list) */}
      <div className="w-full xl:w-72 bg-[#202126] border border-[#262830] rounded-2xl p-4 shadow-xl flex flex-col shrink-0">
        <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-[#262830]">
          <Users className="w-4 h-4 text-[#00B8C7]" aria-hidden="true" />
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">Live Room Presence</h3>
        </div>
        {apiConnected ? (
          <div className="space-y-2 text-xs">
            <div className="bg-[#262830] border border-[#262830] rounded-xl p-4">
              <div className="text-[10px] uppercase tracking-wider font-bold text-[#9699A3] mb-1">
                Connected Clients
              </div>
              <div className="text-2xl font-mono font-black text-[#00B8C7]">{onlineCount}</div>
              <div className="text-[11px] text-[#9699A3] mt-1">
                Live count synced via WebSocket room presence.
              </div>
            </div>
            <p className="text-[11px] text-[#9699A3] leading-relaxed px-1">
              Individual participant names are not exposed by the live presence stream.
            </p>
          </div>
        ) : (
          <div className="bg-[#262830] border border-[#262830] rounded-xl p-4 text-xs text-[#9699A3] leading-relaxed">
            Live presence is currently unavailable because the backend WebSocket connection is offline.
          </div>
        )}
      </div>
    </div>
  );
};
