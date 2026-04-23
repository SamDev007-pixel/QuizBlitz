'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '@/hooks/useSocket';
import { Play, Users, BarChart2, ChevronLeft, QrCode, X, UserMinus } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { SOCKET_URL } from '@/lib/config';

export default function HostLiveSession() {
  const { pin } = useParams();
  const { socket } = useSocket(SOCKET_URL);
  const [players, setPlayers] = useState<{ id: string; name: string }[]>([]);
  const [gameState, setGameState] = useState<'LOBBY' | 'IN_PROGRESS' | 'FINISHED'>('LOBBY');
  const [answerCount, setAnswerCount] = useState(0);
  const [leaderboard, setLeaderboard] = useState<{ name: string; score: number }[]>([]);
  const [isPlayersPanelOpen, setIsPlayersPanelOpen] = useState(false);

  useEffect(() => {
    if (socket && pin) {
      // Connect as host
      socket.emit('hostJoin', { pin });

      const onPlayerJoined = (player: any) => {
        setPlayers((prev) => {
          if (prev.find(p => p.id === player.id)) return prev;
          return [...prev, player];
        });
      };

      const onAnswerReceived = (data: any) => {
        setAnswerCount(data.count);
      };

      const onLeaderboardUpdate = (data: any) => {
        setLeaderboard(data);
      };

      socket.on('playerJoined', onPlayerJoined);
      socket.on('answerReceived', onAnswerReceived);
      socket.on('leaderboardUpdate', onLeaderboardUpdate);

      return () => {
        socket.off('playerJoined', onPlayerJoined);
        socket.off('answerReceived', onAnswerReceived);
        socket.off('leaderboardUpdate', onLeaderboardUpdate);
      };
    }
  }, [socket, pin]);

  const [joinUrl, setJoinUrl] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setJoinUrl(`${window.location.origin}/play?pin=${pin}`);
    }
  }, [pin]);

  const handleStart = () => {
    socket?.emit('startQuiz', { pin });
    setGameState('IN_PROGRESS');
  };

  const handleKick = (playerId: string) => {
    socket?.emit('kickPlayer', { pin, playerId });
    setPlayers(prev => prev.filter(p => p.id !== playerId));
  };

  return (
    <div className="h-screen w-full bg-[#0a0a0b] text-white/90 selection:bg-primary/30 flex flex-col overflow-hidden font-sans relative">
      {/* Universal Institutional Header (Pinned) */}
      <header className="w-full px-6 md:px-12 py-6 flex justify-between items-center border-b border-white/[0.05] shrink-0 sticky top-0 bg-[#0a0a0b] z-50">
        <Link href="/host" className="hidden md:flex items-center gap-2 text-text-secondary hover:text-white transition-all font-black text-[12px] uppercase tracking-[0.05em]">
          <ChevronLeft size={16} />
          Dashboard
        </Link>
        <div className="flex flex-col items-center md:absolute md:left-1/2 md:-translate-x-1/2">
          <span className="text-[11px] font-black tracking-[0.05em] text-text-secondary uppercase text-center block">AWS REC</span>
          <span className="text-xl font-black tracking-tight text-gradient uppercase">QUIZ BLITZ</span>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setIsPlayersPanelOpen(true)}
            className="flex items-center gap-2 bg-white/5 px-3 py-1.5 rounded-lg border border-white/5 hover:bg-white/10 transition-all active:scale-95"
          >
            <Users size={14} className="text-[#6d28d9]" />
            <span className="text-xs font-black tabular-nums">{players.length}</span>
          </button>
          {gameState === 'LOBBY' && (
            <button 
              onClick={handleStart}
              className="h-9 px-6 rounded-lg bg-[#6d28d9] text-white font-black text-[10px] uppercase flex items-center gap-2 hover:bg-[#5b21b6] transition-all shadow-lg shadow-purple-900/20 active:scale-95"
            >
              <Play className="fill-white" size={14} />
              Start Game
            </button>
          )}
        </div>
      </header>

      {/* Main Mission Control Workspace */}
      <main className="flex-1 p-6 md:p-12 max-w-[1400px] mx-auto w-full overflow-hidden flex flex-col">
        {gameState === 'LOBBY' ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            
            {/* Themed Mission Access Card (Luna System) */}
            <div className="mb-12 relative overflow-hidden rounded-[2.5rem] bg-[#0f0f12] border border-white/5 shadow-2xl">
               <div className="relative p-12 md:p-20 flex flex-col md:flex-row items-center justify-between gap-16">
                  <div className="space-y-16 flex-1 flex flex-col justify-center">
                     <div className="space-y-4">
                        <div className="flex flex-col gap-3 items-start">
                           <span className="text-xl md:text-2xl font-bold text-white/50 tracking-tight">Join at</span>
                           <h2 className="text-4xl md:text-5xl font-black text-gradient tracking-tighter leading-tight">
                             quizblitz.host/join
                           </h2>
                        </div>
                     </div>

                     <div className="space-y-4">
                        <div className="flex flex-col gap-3 items-start">
                           <span className="text-xl md:text-2xl font-bold text-white/50 tracking-tight">Enter game pin</span>
                           <span className="text-6xl md:text-8xl font-black text-gradient tracking-[0.02em] font-heading leading-none drop-shadow-2xl">
                             {pin?.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")}
                           </span>
                        </div>
                     </div>
                  </div>

                  <div className="shrink-0 bg-white p-7 rounded-[3rem] shadow-2xl shadow-purple-900/40 hover:scale-[1.02] transition-transform duration-700 relative group">
                    <div className="absolute inset-0 bg-[#6d28d9]/10 blur-xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
                    <div className="relative">
                      {joinUrl ? (
                        <QRCodeSVG value={joinUrl} size={220} level="H" fgColor="#0a0a0b" />
                      ) : (
                        <div className="w-[220px] h-[220px] flex items-center justify-center">
                          <QrCode size={48} className="text-gray-100 animate-pulse" />
                        </div>
                      )}
                    </div>
                  </div>
               </div>
            </div>

            {/* Verification Workspace (Minimized Directory Placeholder) */}
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              {/* Directory logic moved to side-panel for extreme minimalism */}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 flex-1 overflow-hidden">
             {/* Clinical Transmission View */}
            <div className="lg:col-span-2 flex flex-col overflow-hidden border border-white/5 rounded-3xl p-10 bg-white/[0.01]">
               <div className="flex justify-between items-center mb-10 shrink-0">
                  <div className="flex items-center gap-3 px-4 py-1.5 bg-[#6d28d9]/10 rounded-full border border-[#6d28d9]/20 shadow-lg shadow-purple-900/10">
                     <div className="w-1.5 h-1.5 rounded-full bg-[#6d28d9] animate-pulse"></div>
                     <span className="text-[11px] font-bold text-[#6d28d9] tracking-tight">Active Transmission</span>
                  </div>
                  <div className="h-px bg-white/5 flex-1 mx-6"></div>
               </div>
               <div className="flex-1 flex flex-col items-center justify-center gap-8">
                  <span className="text-[120px] font-black tabular-nums text-white leading-none drop-shadow-[0_0_50px_rgba(109,40,217,0.1)]">{answerCount}</span>
                  <p className="text-sm font-bold text-white/40 tracking-tight">Answers received</p>
               </div>
               <div className="flex justify-center mt-10 shrink-0">
                  <button className="h-10 px-8 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold text-white/60 tracking-tight hover:text-white hover:bg-white/10 transition-all active:scale-95">
                    End phase early
                  </button>
               </div>
            </div>

            {/* Clinical Point Matrix */}
            <div className="flex flex-col overflow-hidden border border-white/5 rounded-3xl p-10 bg-white/[0.01]">
              <h3 className="text-sm font-bold mb-10 text-white/30 tracking-tight shrink-0">Live point matrix</h3>
              <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-2">
                <AnimatePresence mode="popLayout">
                  {leaderboard.map((item, pos) => (
                    <motion.div 
                      key={item.name}
                      layout
                      initial={{ opacity: 0, x: 5 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex justify-between items-center p-3.5 bg-white/[0.01] rounded-lg border border-white/[0.02]"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-[9px] font-black text-text-secondary/30 w-4">#{pos + 1}</span>
                        <span className="font-bold text-[12px] text-white/70 tracking-tight">{item.name}</span>
                      </div>
                      <span className="font-black text-[#6d28d9] tabular-nums text-xs">{item.score}</span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Institutional Participant Directory (Overlay) */}
      <AnimatePresence>
        {isPlayersPanelOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPlayersPanelOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[100]"
            />
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute right-0 top-0 h-full w-full max-w-md bg-gradient-to-b from-[#1a1a1f]/95 to-[#0a0a0b]/95 backdrop-blur-2xl border-l border-white/10 z-[101] shadow-2xl shadow-purple-900/20 flex flex-col"
            >
              <div className="p-8 flex justify-between items-center border-b border-white/5">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-[#6d28d9]/20 rounded-xl flex items-center justify-center border border-[#6d28d9]/20">
                    <Users className="text-[#6d28d9]" size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold tracking-tight">Participant directory</h3>
                    <p className="text-[11px] text-white/40 font-bold tracking-tight">{players.length} Active terminals</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsPlayersPanelOpen(false)}
                  className="w-10 h-10 bg-white/5 rounded-full flex items-center justify-center hover:bg-white/10 transition-all text-white/40 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar space-y-3">
                {players.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-12">
                    <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mb-6">
                      <Users size={24} className="text-white/10" />
                    </div>
                    <h4 className="text-xs font-black uppercase tracking-widest text-white/20 mb-2">Registry Empty</h4>
                    <p className="text-[10px] font-bold text-white/10 uppercase leading-relaxed">No secure terminal connections have been established yet.</p>
                  </div>
                ) : (
                  players.map((item) => (
                    <motion.div 
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 bg-white/[0.02] border border-white/5 rounded-2xl flex justify-between items-center hover:bg-white/[0.04] transition-all group"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-[#6d28d9]/10 rounded-xl border border-[#6d28d9]/20 flex items-center justify-center font-black text-[#6d28d9] text-xs uppercase">
                          {item.name.charAt(0)}
                        </div>
                        <span className="text-sm font-bold tracking-tight text-white/80">{item.name}</span>
                      </div>
                      <button 
                        onClick={() => handleKick(item.id)}
                        className="w-9 h-9 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500 hover:text-white"
                        title="Evict Participant"
                      >
                        <UserMinus size={16} />
                      </button>
                    </motion.div>
                  ))
                )}
              </div>

              <div className="p-8 border-t border-white/5">
                <p className="text-[9px] font-bold uppercase tracking-widest text-[#6d28d9]/60 text-center">Session Security Protocols Enforced</p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
