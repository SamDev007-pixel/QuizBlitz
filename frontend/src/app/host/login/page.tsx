'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Mail, Lock, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function HostLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const router = useRouter();

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    // In a real app, this hits /auth/login
    if (email === 'admin@quizblitz.com' && password === 'password123') {
       router.push('/host');
    } else {
       alert('Invalid credentials. Use admin@quizblitz.com / password123');
    }
  };

  return (
    <div className="h-screen w-full text-white selection:bg-primary/30 overflow-hidden relative bg-bg-deep flex flex-col">
      {/* Navbar - Consistent with Landing */}
      <nav className="absolute top-0 w-full z-50 px-4 md:px-6 py-4 flex justify-between items-center bg-bg-deep border-b border-white/[0.05] shadow-xl">
        <Link href="/" className="flex items-center">
          <div className="flex flex-col items-center -gap-1 text-center">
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
          className="w-full max-w-md glass-card p-6 md:p-10 flex flex-col items-center border border-white/[0.05]"
        >
          <img 
            src="/logo.png" 
            alt="AWS REC Logo" 
            className="h-20 md:h-28 w-auto mb-6 object-contain brightness-110 drop-shadow-primary"
          />
          
          <div className="text-center mb-8">
            <h1 className="text-xl md:text-2xl font-black mb-2 font-heading tracking-tight uppercase text-gradient">Admin Login</h1>
            <p className="text-xs md:text-sm text-text-secondary opacity-70">Exclusive access for system administrators only. Participants cannot create accounts.</p>
          </div>

          <form onSubmit={handleLogin} className="w-full space-y-4 md:space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-secondary px-1">Email Address</label>
              <div className="relative">
                <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  type="email"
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
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-bg-deep border border-white/[0.1] rounded-xl pl-12 pr-5 py-3.5 focus:border-primary outline-none transition-all placeholder:text-text-muted text-sm"
                />
              </div>
            </div>
            
            <button
              type="submit"
              className="w-full h-14 rounded-xl bg-[#6d28d9] text-white font-black text-base uppercase flex items-center justify-center transition-all hover:bg-[#5b21b6] active:scale-95 shadow-lg shadow-purple-900/20 mt-2"
            >
              Access Dashboard
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
