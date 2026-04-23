'use client';

import { motion } from 'framer-motion';
import { Play, Plus, BarChart3, Zap, Globe } from 'lucide-react';
import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="h-screen w-full text-white selection:bg-primary/30 overflow-hidden relative bg-bg-deep">
      {/* Navbar */}
      <nav className="absolute top-0 w-full z-50 px-4 md:px-6 py-4 flex justify-between items-center bg-bg-deep border-b border-white/[0.05] shadow-xl">
        <div className="flex items-center">
          <div className="flex flex-col items-center -gap-1">
            <span className="text-[10px] md:text-xs font-black font-heading tracking-[0.2em] text-text-secondary uppercase">AWS REC</span>
            <span className="text-xl md:text-2xl font-black font-heading tracking-tighter leading-none -mt-0.5 text-gradient uppercase whitespace-nowrap">QUIZ BLITZ</span>
          </div>
        </div>
        <div className="flex items-center gap-4 md:gap-6">
          <Link href="/host/login" className="text-xs md:text-sm font-medium text-text-secondary hover:text-white transition-colors">
            Admin Login
          </Link>
          <div className="hidden md:block">
            <Link href="/play" className="btn-premium px-4 py-2 text-xs uppercase tracking-widest font-black transition-all">
              Join Game
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section - Balanced Center Viewport */}
      <main className="h-full w-full flex flex-col items-center justify-center px-4 md:px-6 relative z-10 pt-4 md:pt-2 pb-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="w-full max-w-4xl flex flex-col items-center text-center"
        >
          <div className="flex flex-col items-center gap-2 md:gap-4 mb-4 md:mb-6">
            <img 
              src="/logo.png" 
              alt="AWS REC Logo" 
              className="h-28 sm:h-32 md:h-36 lg:h-32 xl:h-44 w-auto object-contain brightness-110 drop-shadow-primary"
            />
            <span className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-black tracking-tighter font-heading text-gradient leading-[0.8] md:leading-none">
              QUIZ BLITZ
            </span>
          </div>
          
          <p className="max-w-xl text-text-secondary text-sm md:text-base mb-4 md:mb-6 leading-relaxed opacity-70">
            Official high-performance arena for real-time competition. 
            Supporting <span className="text-white font-bold">200+ concurrent participants</span> with zero-latency interaction, 
            live telemetry, and institutional-grade stability.
          </p>

          <div className="flex justify-center w-full">
            <Link href="/play" className="px-8 md:px-12 h-12 md:h-14 rounded-xl bg-[#6d28d9] text-white font-black text-sm md:text-base uppercase flex items-center justify-center transition-all hover:bg-[#5b21b6] active:scale-95 shadow-lg shadow-purple-900/40">
              ENTER GAME PIN
            </Link>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
