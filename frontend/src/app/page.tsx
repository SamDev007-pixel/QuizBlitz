'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="h-screen w-full text-white selection:bg-[#42B3FF]/30 overflow-hidden relative bg-[#0d131c]">
      {/* Navbar */}
      <nav className="absolute top-0 w-full z-50 px-4 md:px-8 py-4 flex justify-between items-center bg-[#161D27]/90 backdrop-blur-md border-b border-[#42B3FF]/15 shadow-xl">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="SBG REC Logo"
            className="h-9 w-9 rounded-lg object-cover border border-[#42B3FF]/25"
          />
          <div className="flex flex-col items-start">
            <span className="text-[10px] md:text-xs font-black font-heading tracking-[0.2em] text-text-secondary uppercase">AWS REC</span>
            <span className="text-xl md:text-2xl font-black font-heading tracking-tighter leading-none -mt-0.5 text-gradient uppercase whitespace-nowrap">QUIZ BLITZ</span>
          </div>
        </div>
        <div className="flex items-center gap-4 md:gap-6">
          <Link href="/host/login" className="text-xs md:text-sm font-semibold text-text-secondary hover:text-[#42B3FF] transition-colors">
            Admin Login
          </Link>
          <div className="hidden md:block">
            <Link href="/play" className="btn-premium px-5 py-2.5 text-xs uppercase tracking-widest font-black">
              Join Game
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section - Balanced Center Viewport */}
      <main className="h-full w-full flex flex-col items-center justify-center px-4 md:px-6 relative z-10 pt-8 pb-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="w-full max-w-4xl flex flex-col items-center text-center"
        >
          <div className="flex flex-col items-center gap-4 md:gap-6 mb-5 md:mb-7">
            <div className="p-2 rounded-3xl bg-[#161D27] border border-[#42B3FF]/25 shadow-[0_0_50px_rgba(66,179,255,0.18)]">
              <img
                src="/logo.png"
                alt="AWS REC Logo"
                className="h-24 sm:h-28 md:h-32 xl:h-36 w-auto rounded-2xl object-contain"
              />
            </div>
            <span className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-black tracking-tighter font-heading text-gradient leading-[0.85] md:leading-none">
              QUIZ BLITZ
            </span>
          </div>

          <p className="max-w-xl text-text-secondary text-sm md:text-base mb-6 md:mb-8 leading-relaxed">
            Official high-performance arena for real-time competition.
            Supporting <span className="text-white font-bold">200+ concurrent participants</span> with zero-latency interaction,
            live telemetry, and institutional-grade stability.
          </p>

          <div className="flex justify-center w-full">
            <Link
              href="/play"
              className="btn-premium px-8 md:px-12 h-12 md:h-14 text-sm md:text-base uppercase tracking-wider font-black"
            >
              ENTER GAME PIN
            </Link>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
