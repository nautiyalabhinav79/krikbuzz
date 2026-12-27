import React, { useState } from 'react';
import { X, Lock, Mail, User, ShieldCheck, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApiError } from '../services/api';

export const AuthModal: React.FC = () => {
  const { authModalOpen, closeAuthModal, login, signup } = useApp();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await signup(name.trim(), email.trim(), password);
      }
      setPassword('');
      closeAuthModal();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Authentication failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-2xl relative">
        <button
          onClick={closeAuthModal}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 p-1.5 rounded-lg bg-[#17181D] text-[#9699A3] hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center space-x-2 mb-2">
          <ShieldCheck className="w-5 h-5 text-[#00B8C7]" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#00B8C7]">
            Krikbuzz Account
          </span>
        </div>
        <h2 id="auth-modal-title" className="text-xl font-black text-white mb-1">
          {mode === 'login' ? 'Sign In to Krikbuzz Live' : 'Create a Fan Account'}
        </h2>
        <p className="text-xs text-[#9699A3] mb-5">
          {mode === 'login'
            ? 'Access live predictions, fan chat, and role-protected controls.'
            : 'Public signups are created as Fan accounts. Admin access is server-enforced.'}
        </p>

        <div className="flex bg-[#17181D] p-1 rounded-xl border border-[#262830] mb-5">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${mode === 'login' ? 'bg-[#7057B8] text-white' : 'text-[#9699A3] hover:text-white'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); }}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${mode === 'signup' ? 'bg-[#7057B8] text-white' : 'text-[#9699A3] hover:text-white'}`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="mb-4 bg-[#E72B83]/15 border border-[#E72B83]/40 text-[#E72B83] rounded-xl p-3 text-xs flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#9699A3] mb-1">Full Name</label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 w-4 h-4 text-[#9699A3]" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full bg-[#17181D] border border-[#262830] rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-[#9699A3] focus:outline-none focus:border-[#7057B8]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-bold uppercase text-[#9699A3] mb-1">Email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 w-4 h-4 text-[#9699A3]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-[#17181D] border border-[#262830] rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-[#9699A3] focus:outline-none focus:border-[#7057B8]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-[#9699A3] mb-1">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 w-4 h-4 text-[#9699A3]" />
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Min 8 chars, letters & numbers' : 'Enter password'}
                className="w-full bg-[#17181D] border border-[#262830] rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-[#9699A3] focus:outline-none focus:border-[#7057B8]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#00B8C7] hover:bg-[#00B8C7]/85 disabled:opacity-60 text-black font-bold text-xs py-3 rounded-xl shadow-lg transition-all mt-2"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Fan Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
