'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Zap, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function JoinPage() {
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const router = useRouter();

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin && name) {
      router.push(`/play/${pin}?name=${encodeURIComponent(name)}`);
    }
  };

  return (
    <div className="h-screen w-full text-white selection:bg-primary/30 overflow-hidden relative bg-bg-deep flex flex-col">
      {/* Join Box - Perfectly Centered Viewport */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 relative z-10 pt-16 pb-24 md:pb-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-sm glass-card p-6 md:p-10 flex flex-col items-center border border-white/[0.05]"
        >
          {/* Institutional Branding - Internalized */}
          <div className="flex flex-col items-center mb-8 text-center">
            <span className="text-[10px] font-black font-heading tracking-[0.2em] text-text-secondary uppercase">AWS REC</span>
            <span className="text-2xl font-black font-heading tracking-tighter leading-none -mt-0.5 text-gradient uppercase whitespace-nowrap">QUIZ BLITZ</span>
          </div>
          
          <div className="text-center mb-8">
            <h1 className="text-xl md:text-2xl font-black mb-1 font-heading tracking-tighter leading-none uppercase text-white/90">Join Game</h1>
            <p className="text-[10px] text-text-secondary opacity-60 uppercase tracking-widest font-black">Arena Entrance</p>
          </div>

          <form onSubmit={handleJoin} className="w-full space-y-4 md:space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-secondary px-1">Game Pin</label>
              <input
                type="text"
                placeholder="000000"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full bg-bg-deep border border-white/[0.1] rounded-xl px-5 py-3 text-center text-2xl font-black tracking-[0.3em] focus:border-primary outline-none transition-all placeholder:text-text-muted/30"
                maxLength={6}
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-secondary px-1">Participant Name</label>
              <input
                type="text"
                placeholder="YOUR NAME"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-bg-deep border border-white/[0.1] rounded-xl px-5 py-3 text-center text-base font-black focus:border-primary outline-none transition-all placeholder:text-text-muted/30 uppercase"
              />
            </div>
            
            <button
              type="submit"
              disabled={!pin || !name}
              className="w-full h-14 rounded-xl bg-[#6d28d9] text-white font-black text-base uppercase flex items-center justify-center transition-all hover:bg-[#5b21b6] active:scale-95 shadow-lg shadow-purple-900/20 mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Enter Game
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
