'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { API_URL } from '@/lib/config';
import { setAuthToken } from '@/lib/auth';

export default function HostLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.accessToken) {
        const message = Array.isArray(data.message)
          ? data.message.join(', ')
          : data.message || 'Invalid credentials';
        setError(message);
        return;
      }

      setAuthToken(data.accessToken);
      router.push('/host');
    } catch (err) {
      console.error('Login failed:', err);
      setError('Unable to reach authentication server');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-screen w-full text-white selection:bg-primary/30 overflow-hidden relative bg-bg-deep flex flex-col">
      {/* Navbar - Consistent with Landing */}
      <nav className="absolute top-0 w-full z-50 px-4 md:px-6 py-4 flex justify-between items-center bg-[#161D27]/85 backdrop-blur-md border-b border-[#42B3FF]/10 shadow-xl">
        <Link href="/" className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="SBG REC Logo"
            className="h-9 w-9 rounded-lg object-cover border border-[#42B3FF]/25"
          />
          <div className="flex flex-col items-start -gap-1">
            <span className="text-[10px] md:text-xs font-black font-heading tracking-[0.2em] text-text-secondary uppercase">AWS REC</span>
            <span className="text-xl md:text-2xl font-black font-heading tracking-tighter leading-none -mt-0.5 text-gradient uppercase whitespace-nowrap">QUIZ BLITZ</span>
          </div>
        </Link>
        <Link href="/play" className="text-xs md:text-sm font-medium text-text-secondary hover:text-white transition-colors">
          Participant Entry
        </Link>
      </nav>

      {/* Login Box - Perfectly Centered Viewport */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 relative z-10 pt-12 pb-24">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md glass-card p-6 md:p-10 flex flex-col items-center border border-[#42B3FF]/15"
        >
          <img
            src="/logo.png"
            alt="AWS REC Logo"
            className="h-20 md:h-28 w-auto mb-6 rounded-2xl object-contain border border-[#42B3FF]/25 shadow-[0_0_30px_rgba(66,179,255,0.2)]"
          />

          <div className="text-center mb-8">
            <h1 className="text-xl md:text-2xl font-black mb-2 font-heading tracking-tight uppercase text-gradient">Admin Login</h1>
            <p className="text-xs md:text-sm text-text-secondary opacity-70">Exclusive access for system administrators only. Participants cannot create accounts.</p>
          </div>

          <form onSubmit={handleLogin} className="w-full space-y-4 md:space-y-6">
            {error && (
              <div className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300 text-center">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-secondary px-1">Email Address</label>
              <div className="relative">
                <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  type="email"
                  required
                  placeholder="admin@quizblitz.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-bg-deep border border-white/[0.1] rounded-xl pl-12 pr-5 py-3.5 focus:border-primary outline-none transition-all placeholder:text-text-muted text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-secondary px-1">Password</label>
              <div className="relative">
                <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-bg-deep border border-white/[0.1] rounded-xl pl-12 pr-5 py-3.5 focus:border-primary outline-none transition-all placeholder:text-text-muted text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-14 rounded-xl bg-[#42B3FF] text-[#0b1118] font-black text-base uppercase flex items-center justify-center transition-all hover:bg-[#66c2ff] active:scale-95 shadow-lg shadow-[#42B3FF]/20 mt-2 disabled:opacity-50"
            >
              {submitting ? 'Authenticating...' : 'Access Dashboard'}
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
