'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '@/hooks/useSocket';
import { Users, Timer, CheckCircle2, XCircle } from 'lucide-react';
import { SOCKET_URL } from '@/lib/config';

export default function GameRoom() {
  const { pin } = useParams();
  const searchParams = useSearchParams();
  const name = searchParams.get('name');
  
  const { socket } = useSocket(SOCKET_URL);
  const [gameState, setGameState] = useState<'LOBBY' | 'QUESTION' | 'RESULT' | 'LEADERBOARD' | 'FINISHED'>('LOBBY');
  const [players, setPlayers] = useState<{ id: string; name: string }[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<any>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [participantId, setParticipantId] = useState<string | null>(null);

  useEffect(() => {
    if (socket && name && pin) {
      socket.emit('joinRoom', { pin, name }, (response: any) => {
        if (response.status === 'ok') {
          setParticipantId(response.participantId);
        }
      });

      const onPlayerJoined = (player: any) => {
        setPlayers((prev) => {
          // Avoid duplicate players
          if (prev.find(p => p.id === player.id)) return prev;
          return [...prev, player];
        });
      };

      const onNextQuestion = (data: any) => {
        setCurrentQuestion(data.question);
        setGameState('QUESTION');
        setTimeLeft(data.question.timer);
        setSelectedOption(null);
        setIsCorrect(null);
      };

      const onAnswerProcessed = (data: any) => {
        setIsCorrect(data.correct);
        setGameState('RESULT');
      };

      socket.on('playerJoined', onPlayerJoined);
      socket.on('nextQuestion', onNextQuestion);
      socket.on('answerProcessed', onAnswerProcessed);

      return () => {
        socket.off('playerJoined', onPlayerJoined);
        socket.off('nextQuestion', onNextQuestion);
        socket.off('answerProcessed', onAnswerProcessed);
      };
    }
  }, [socket, name, pin]);

  useEffect(() => {
    if (gameState === 'QUESTION' && timeLeft > 0) {
      const timer = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [gameState, timeLeft]);

  const handleSelectOption = (optionId: string) => {
    if (selectedOption) return;
    setSelectedOption(optionId);
    socket?.emit('submitAnswer', {
      pin,
      participantId,
      optionId,
      timeTaken: (currentQuestion.timer - timeLeft) * 1000,
    });
  };

  return (
    <div className="h-screen w-full text-white selection:bg-primary/30 overflow-hidden relative bg-bg-deep flex flex-col">
      <AnimatePresence mode="wait">
        {gameState === 'LOBBY' && (
          <motion.main 
            key="lobby"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col items-center justify-center px-4 relative z-10"
          >
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-lg glass-card p-8 md:p-12 flex flex-col items-center border border-white/[0.05]"
            >
              {/* Institutional Branding - Internalized */}
              <div className="flex flex-col items-center mb-10 text-center">
                <span className="text-[10px] font-black font-heading tracking-[0.2em] text-text-secondary uppercase">AWS REC</span>
                <span className="text-2xl font-black font-heading tracking-tighter leading-none -mt-0.5 text-gradient uppercase whitespace-nowrap">QUIZ BLITZ</span>
              </div>

              <div className="text-center mb-10">
                 <h1 className="text-sm font-black mb-2 font-heading tracking-widest uppercase text-text-secondary opacity-60">Lobby Entrance</h1>
                 <div className="text-6xl md:text-7xl font-black tracking-tighter text-gradient leading-none mb-3">{pin}</div>
                 <div className="flex items-center justify-center gap-2 text-white/90">
                   <Users size={16} className="text-primary-light" />
                   <span className="text-lg font-black tracking-tighter">{players.length} Players joined</span>
                 </div>
              </div>

              <div className="w-full grid grid-cols-2 md:grid-cols-3 gap-3 mb-10 max-h-[180px] overflow-y-auto px-2 custom-scrollbar">
                {players.map((p) => (
                  <motion.div
                    key={p.id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-white/5 px-3 py-2.5 rounded-lg border border-white/5 font-black text-[11px] uppercase tracking-tighter text-center truncate"
                  >
                    {p.name}
                  </motion.div>
                ))}
              </div>

              <div className="w-full flex flex-col items-center gap-4">
                <div className="relative group">
                  <div className="w-10 h-10 rounded-full border-[3px] border-white/5 border-t-primary animate-spin"></div>
                  <div className="absolute inset-0 w-10 h-10 rounded-full border-[3px] border-transparent border-t-primary blur-sm animate-spin"></div>
                </div>
                <p className="text-[11px] text-white/80 uppercase tracking-[0.15em] font-black animate-pulse">Waiting for host to launch</p>
              </div>
            </motion.div>
          </motion.main>
        )}

        {gameState === 'QUESTION' && (
          <motion.main 
            key="question"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="flex-1 flex flex-col p-6 md:p-12 relative z-10"
          >
            {/* Question Header */}
            <div className="flex justify-between items-center mb-8">
              <div className="flex items-center gap-3 bg-white/5 px-5 py-3 rounded-2xl border border-white/[0.05] shadow-xl">
                <Timer size={20} className="text-primary-light animate-pulse" />
                <span className="text-2xl font-black font-heading tabular-nums text-gradient">{timeLeft}s</span>
              </div>
              <div className="text-[10px] font-black uppercase tracking-widest text-text-secondary bg-white/5 px-4 py-3 rounded-xl border border-white/[0.05]">
                Game Arena
              </div>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center max-w-5xl mx-auto w-full mb-12">
              <motion.h2
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-3xl md:text-5xl font-black text-center mb-12 font-heading tracking-tighter leading-[1.1] text-white/95"
              >
                {currentQuestion?.text}
              </motion.h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                {currentQuestion?.options.map((option: any, i: number) => (
                  <motion.button
                    key={option.id}
                    whileHover={!selectedOption ? { scale: 1.01, backgroundColor: 'rgba(255,255,255,0.08)' } : {}}
                    whileTap={!selectedOption ? { scale: 0.99 } : {}}
                    onClick={() => handleSelectOption(option.id)}
                    disabled={!!selectedOption}
                    className={`
                      relative overflow-hidden p-6 rounded-2xl text-xl font-black text-left transition-all border
                      ${selectedOption === option.id 
                        ? 'bg-[#6d28d9] border-[#7c3aed] shadow-lg shadow-purple-900/30 ring-2 ring-purple-500/20' 
                        : 'bg-white/5 border-white/[0.05] hover:border-white/10'}
                      ${!!selectedOption && selectedOption !== option.id ? 'opacity-40 grayscale-[0.5]' : ''}
                    `}
                  >
                    <div className="flex items-center gap-5 relative z-10">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-black shadow-inner
                        ${selectedOption === option.id ? 'bg-white/20' : 'bg-white/10'}`}>
                        {String.fromCharCode(65 + i)}
                      </div>
                      <span className="tracking-tighter">{option.text}</span>
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>

            {selectedOption && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-center pb-8"
              >
                <div className="inline-flex items-center gap-2 text-primary-light font-black uppercase text-[10px] tracking-widest bg-primary/10 px-6 py-3 rounded-full border border-primary/20">
                  <div className="w-2 h-2 rounded-full bg-primary animate-ping"></div>
                  Answer submitted. Analyzing results...
                </div>
              </motion.div>
            )}
          </motion.main>
        )}

        {gameState === 'RESULT' && (
          <motion.main 
            key="result"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`flex-1 flex flex-col items-center justify-center p-6 transition-colors duration-1000 ${isCorrect ? 'bg-emerald-600/90' : 'bg-rose-700/90'}`}
          >
            <motion.div
               initial={{ y: 20, opacity: 0 }}
               animate={{ y: 0, opacity: 1 }}
               className="glass-card p-12 md:p-20 flex flex-col items-center border-white/20 bg-black/20 shadow-2xl backdrop-blur-3xl"
            >
              <div className="relative mb-10">
                <motion.div 
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 12 }}
                  className="relative z-10"
                >
                  {isCorrect ? (
                    <CheckCircle2 size={120} className="text-white drop-shadow-lg" />
                  ) : (
                    <XCircle size={120} className="text-white drop-shadow-lg" />
                  )}
                </motion.div>
                <motion.div 
                  animate={{ scale: [1, 1.2, 1], opacity: [0.2, 0.4, 0.2] }}
                  transition={{ repeat: Infinity, duration: 2 }}
                  className="absolute inset-0 bg-white rounded-full blur-3xl"
                />
              </div>

              <h1 className="text-5xl md:text-7xl font-black text-white mb-4 font-heading tracking-tighter drop-shadow-lg">
                {isCorrect ? 'VALIDATED' : 'TERMINATED'}
              </h1>
              <div className="h-px w-24 bg-white/30 mb-8" />
              <p className="text-xl md:text-2xl font-black text-white/90 font-heading tracking-widest uppercase">
                {isCorrect ? '+1000 PERFORMANCE PTS' : 'CONNECTION FAILED'}
              </p>
            </motion.div>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
}
