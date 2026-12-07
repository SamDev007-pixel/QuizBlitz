'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '@/hooks/useSocket';
import { Play, Users, ChevronLeft, QrCode, X, UserMinus, Timer, Award, Home, SkipForward, TrendingUp, AlertTriangle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { API_URL, SOCKET_URL } from '@/lib/config';
import { clearAuthToken, getAuthHeaders, getAuthToken } from '@/lib/auth';

interface Player {
  id: string;
  name: string;
}

interface StandingEntry {
  id?: string;
  name: string;
  score: number;
}

interface QuestionOption {
  id: string;
  text: string;
}

interface QuestionPayload {
  id?: string;
  text: string;
  timer: number;
  points?: number;
  options: QuestionOption[];
}

export default function HostLiveSession() {
  const params = useParams();
  const pin = Array.isArray(params.pin) ? params.pin[0] : params.pin;
  const router = useRouter();
  const { socket } = useSocket(SOCKET_URL);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      router.replace('/host/login');
      return;
    }
    fetch(`${API_URL}/auth/me`, { headers: getAuthHeaders() })
      .then((res) => {
        if (!res.ok) {
          clearAuthToken();
          router.replace('/host/login');
        }
      })
      .catch(() => {});
  }, [router]);

  // Game states: LOBBY -> QUESTION -> SHOW_ANSWER -> LEADERBOARD -> FINISHED | ERROR
  const [gameState, setGameState] = useState<'LOBBY' | 'QUESTION' | 'SHOW_ANSWER' | 'LEADERBOARD' | 'FINISHED' | 'ERROR'>('LOBBY');
  const [errorMessage, setErrorMessage] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [answerCount, setAnswerCount] = useState(0);
  const [leaderboard, setLeaderboard] = useState<StandingEntry[]>([]);
  const [isPlayersPanelOpen, setIsPlayersPanelOpen] = useState(false);

  // Quiz and Question details
  const [currentQuestion, setCurrentQuestion] = useState<QuestionPayload | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [correctOptionId, setCorrectOptionId] = useState<string | null>(null);
  const [questionStats, setQuestionStats] = useState<{ [optionId: string]: number }>({});
  const [nextQuestionAt, setNextQuestionAt] = useState<number | null>(null);
  const [leaderboardCountdown, setLeaderboardCountdown] = useState<number>(0);
  const [podium, setPodium] = useState<StandingEntry[]>([]);
  const [finalStandings, setFinalStandings] = useState<StandingEntry[]>([]);

  const [origin, setOrigin] = useState('');
  const [joinUrl, setJoinUrl] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && pin) {
      queueMicrotask(() => {
        setOrigin(window.location.origin);
        setJoinUrl(`${window.location.origin}/play?pin=${pin}`);
      });
    }
  }, [pin]);

  // Synchronized countdown against authoritative server deadline
  useEffect(() => {
    if (gameState !== 'QUESTION' || !deadline) return;

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimeLeft(remaining);
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 250);
    return () => clearInterval(interval);
  }, [gameState, deadline]);

  // Auto-advance countdown on LEADERBOARD state
  useEffect(() => {
    if (gameState !== 'LEADERBOARD' || !nextQuestionAt) return;

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((nextQuestionAt - Date.now()) / 1000));
      setLeaderboardCountdown(remaining);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 250);
    return () => clearInterval(interval);
  }, [gameState, nextQuestionAt]);

  useEffect(() => {
    if (!socket || !pin) return;

    socket.emit('hostJoin', { pin }, (response: {
      status: 'ok' | 'error';
      players?: Player[];
      error?: string;
    }) => {
      if (response && response.status === 'error') {
        setErrorMessage(response.error || 'Session not found');
        setGameState('ERROR');
      } else if (response && Array.isArray(response.players)) {
        setPlayers(response.players);
      }
    });

    const onError = (err: unknown) => {
      const msg =
        typeof err === 'string'
          ? err
          : (err as { message?: string; error?: string })?.message ||
            (err as { error?: string })?.error ||
            'Session error';
      setErrorMessage(msg);
      setGameState('ERROR');
    };

    const onPlayerJoined = (player: Player) => {
      setPlayers((prev) => {
        if (prev.find((p) => p.id === player.id)) return prev;
        return [...prev, player];
      });
    };

    const onPlayerLeft = (data: { playerId: string }) => {
      setPlayers((prev) => prev.filter((p) => p.id !== data.playerId));
    };

    const onPlayerKicked = (data: { playerId: string }) => {
      setPlayers((prev) => prev.filter((p) => p.id !== data.playerId));
    };

    const onAnswerReceived = (data: { count: number }) => {
      setAnswerCount(data.count);
    };

    const onNextQuestion = (data: {
      question: QuestionPayload;
      index: number;
      total: number;
      deadline?: number;
    }) => {
      setCurrentQuestion(data.question);
      setQuestionIndex(data.index);
      setTotalQuestions(data.total);
      setDeadline(data.deadline ?? Date.now() + data.question.timer * 1000);
      setTimeLeft(data.question.timer);
      setAnswerCount(0);
      setCorrectOptionId(null);
      setQuestionStats({});
      setGameState('QUESTION');
    };

    const onTimerTick = (data: { timeLeft: number; deadline?: number }) => {
      if (data.deadline) {
        setDeadline(data.deadline);
      }
      setTimeLeft(data.timeLeft);
    };

    const onQuestionEnded = (data: {
      correctOptionId: string | null;
      stats: { [optionId: string]: number };
      leaderboard: StandingEntry[];
    }) => {
      setCorrectOptionId(data.correctOptionId);
      setQuestionStats(data.stats || {});
      setLeaderboard(data.leaderboard || []);
      setGameState('SHOW_ANSWER');
    };

    const onShowLeaderboard = (data: {
      leaderboard: StandingEntry[];
      autoAdvanceSeconds?: number;
      nextQuestionAt?: number;
    }) => {
      setLeaderboard(data.leaderboard || []);
      const targetTime =
        data.nextQuestionAt ??
        (data.autoAdvanceSeconds ? Date.now() + data.autoAdvanceSeconds * 1000 : null);
      setNextQuestionAt(targetTime);
      setLeaderboardCountdown(data.autoAdvanceSeconds ?? 5);
      setGameState('LEADERBOARD');
    };

    const onGameFinished = (data: {
      podium?: StandingEntry[];
      standings?: StandingEntry[];
    }) => {
      const podiumList = data.podium || [];
      const allStandings = data.standings && data.standings.length > 0 ? data.standings : podiumList;
      setPodium(podiumList);
      setFinalStandings(allStandings);
      setGameState('FINISHED');
    };

    socket.on('error', onError);
    socket.on('playerJoined', onPlayerJoined);
    socket.on('playerLeft', onPlayerLeft);
    socket.on('playerKicked', onPlayerKicked);
    socket.on('answerReceived', onAnswerReceived);
    socket.on('nextQuestion', onNextQuestion);
    socket.on('timerTick', onTimerTick);
    socket.on('questionEnded', onQuestionEnded);
    socket.on('showLeaderboard', onShowLeaderboard);
    socket.on('gameFinished', onGameFinished);

    return () => {
      socket.off('error', onError);
      socket.off('playerJoined', onPlayerJoined);
      socket.off('playerLeft', onPlayerLeft);
      socket.off('playerKicked', onPlayerKicked);
      socket.off('answerReceived', onAnswerReceived);
      socket.off('nextQuestion', onNextQuestion);
      socket.off('timerTick', onTimerTick);
      socket.off('questionEnded', onQuestionEnded);
      socket.off('showLeaderboard', onShowLeaderboard);
      socket.off('gameFinished', onGameFinished);
    };
  }, [socket, pin]);

  const handleStart = () => {
    socket?.emit('startQuiz', { pin });
  };

  const handleKick = (playerId: string) => {
    socket?.emit('kickPlayer', { pin, playerId });
  };

  const handleEndPhaseEarly = () => {
    socket?.emit('endQuestion', { pin });
  };

  const handleShowLeaderboard = () => {
    socket?.emit('requestLeaderboard', { pin });
  };

  const handleNextQuestion = () => {
    socket?.emit('nextQuestionRequest', { pin });
  };

  const handleFinishGame = () => {
    socket?.emit('finishGameRequest', { pin });
  };

  return (
    <div className="h-screen w-full bg-[#0d131c] text-white/90 selection:bg-[#42B3FF]/30 flex flex-col overflow-hidden relative font-sans">
      {/* Background cyber meshes */}
      <div className="absolute inset-0 z-0 bg-mesh opacity-50" />
      <div className="absolute inset-0 z-0 bg-grid opacity-20" />

      {/* Universal Institutional Header (Pinned) */}
      <header className="w-full px-6 md:px-12 py-5 flex justify-between items-center border-b border-[#42B3FF]/10 shrink-0 sticky top-0 bg-[#161D27]/85 backdrop-blur-md z-50">
        <Link href="/host" className="hidden md:flex items-center gap-2 text-text-secondary hover:text-white transition-all font-black text-[11px] uppercase tracking-[0.1em]">
          <ChevronLeft size={14} />
          Dashboard
        </Link>
        <div className="flex items-center gap-3 md:absolute md:left-1/2 md:-translate-x-1/2">
          <img
            src="/logo.png"
            alt="SBG REC Logo"
            className="h-8 w-8 rounded-lg object-cover border border-[#42B3FF]/25"
          />
          <div className="flex flex-col items-start">
            <span className="text-[10px] font-black tracking-[0.2em] text-text-secondary uppercase block">AWS REC</span>
            <span className="text-lg md:text-xl font-black tracking-tighter text-gradient uppercase">QUIZ BLITZ</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setIsPlayersPanelOpen(true)}
            className="flex items-center gap-2 bg-white/5 hover:bg-white/10 px-4 py-2 rounded-xl border border-[#42B3FF]/15 transition-all active:scale-95 text-xs font-black text-white/80"
          >
            <Users size={14} className="text-[#42B3FF]" />
            <span className="tabular-nums font-heading">{players.length} PLAYERS</span>
          </button>
          {gameState === 'LOBBY' && (
            <button
              onClick={handleStart}
              disabled={players.length === 0}
              className="h-10 px-6 rounded-xl bg-[#42B3FF] disabled:opacity-40 disabled:cursor-not-allowed text-[#0b1118] font-black text-xs uppercase flex items-center gap-2 hover:bg-[#66c2ff] transition-all shadow-lg shadow-[#42B3FF]/20 active:scale-95"
            >
              <Play className="fill-current" size={14} />
              Start Game
            </button>
          )}
        </div>
      </header>

      {/* Main Mission Control Workspace */}
      <main className="flex-1 p-6 md:p-12 max-w-[1400px] mx-auto w-full overflow-y-auto custom-scrollbar flex flex-col justify-center relative z-10">
        <AnimatePresence mode="wait">
          {/* ERROR STATE */}
          {gameState === 'ERROR' && (
            <motion.div
              key="error"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col items-center justify-center text-center"
            >
              <div className="w-full max-w-md glass-card p-10 border border-rose-500/20 bg-[#161D27]/90 flex flex-col items-center">
                <AlertTriangle size={56} className="text-rose-500 mb-5" />
                <span className="text-[10px] font-black tracking-[0.25em] text-rose-400 uppercase mb-2">
                  SESSION ERROR
                </span>
                <h2 className="text-2xl font-black font-heading uppercase tracking-tight mb-3">
                  Unable to Load Session
                </h2>
                <p className="text-sm text-text-secondary mb-8">{errorMessage || 'Invalid PIN'}</p>
                <Link
                  href="/host"
                  className="h-12 w-full rounded-xl bg-[#42B3FF] text-[#0b1118] font-black text-xs uppercase flex items-center justify-center gap-2 hover:bg-[#66c2ff] transition-all"
                >
                  <Home size={14} />
                  Return to Dashboard
                </Link>
              </div>
            </motion.div>
          )}

          {/* 1. LOBBY STATE */}
          {gameState === 'LOBBY' && (
            <motion.div
              key="lobby"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="flex-1 flex flex-col overflow-hidden justify-center"
            >
              {/* Join Box & QR */}
              <div className="relative overflow-hidden rounded-[2rem] bg-[#161D27] border border-[#42B3FF]/15 shadow-2xl">
                <div className="relative p-10 md:p-16 flex flex-col md:flex-row items-center justify-between gap-12">
                  <div className="space-y-10 flex-1 flex flex-col justify-center">
                    <div className="space-y-3">
                      <span className="text-sm font-black text-[#42B3FF] tracking-[0.15em] uppercase">ACCESS URL</span>
                      <h2 className="text-2xl md:text-4xl font-black text-white tracking-tighter leading-tight font-heading break-all">
                        {origin ? `${origin}/play` : '/play'}
                      </h2>
                    </div>

                    <div className="space-y-3">
                      <span className="text-sm font-black text-[#42B3FF] tracking-[0.15em] uppercase">GAME ACCESS CODE</span>
                      <span className="text-6xl md:text-8xl font-black text-gradient tracking-widest font-heading leading-none drop-shadow-2xl">
                        {pin?.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 bg-white p-6 rounded-[2.5rem] shadow-2xl shadow-[#42B3FF]/15 hover:scale-[1.02] transition-transform duration-500 relative group">
                    <div className="absolute inset-0 bg-[#42B3FF]/10 blur-2xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
                    <div className="relative">
                      {joinUrl ? (
                        <QRCodeSVG value={joinUrl} size={180} level="H" fgColor="#161D27" />
                      ) : (
                        <div className="w-[180px] h-[180px] flex items-center justify-center">
                          <QrCode size={48} className="text-gray-100 animate-pulse" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Lobby Waiting Panel */}
              <div className="mt-8 text-center flex flex-col items-center justify-center p-8 border border-dashed border-[#42B3FF]/15 rounded-2xl bg-[#161D27]/40">
                {players.length === 0 ? (
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-8 h-8 rounded-full border-2 border-[#42B3FF] border-t-transparent animate-spin"></div>
                    <p className="text-xs uppercase font-black tracking-widest text-text-secondary opacity-70 animate-pulse">
                      Waiting for secure terminal connections...
                    </p>
                  </div>
                ) : (
                  <p className="text-xs uppercase font-black tracking-widest text-[#42B3FF] animate-pulse">
                    Ready to execute. Launch arena above.
                  </p>
                )}
              </div>
            </motion.div>
          )}

          {/* 2. ACTIVE QUESTION STATE */}
          {gameState === 'QUESTION' && (
            <motion.div
              key="question"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col justify-between"
            >
              {/* Question Info Bar */}
              <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-3 bg-[#161D27] px-5 py-3 rounded-2xl border border-[#42B3FF]/15">
                  <Timer size={18} className="text-[#42B3FF] animate-pulse" />
                  <span className="text-2xl font-black font-heading tabular-nums text-gradient">{timeLeft}s</span>
                </div>
                <div className="text-xs font-black uppercase tracking-widest text-[#42B3FF] bg-[#42B3FF]/10 px-4 py-3 rounded-xl border border-[#42B3FF]/25">
                  QUESTION {questionIndex + 1} OF {totalQuestions}
                </div>
              </div>

              {/* Central Question Display */}
              <div className="flex-1 flex flex-col items-center justify-center max-w-4xl mx-auto w-full my-6 text-center">
                <h1 className="text-3xl md:text-5xl font-black tracking-tighter leading-tight font-heading mb-12 text-white">
                  {currentQuestion?.text}
                </h1>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full text-left">
                  {currentQuestion?.options.map((opt, idx) => (
                    <div
                      key={opt.id}
                      className="bg-white/5 border border-white/5 p-5 rounded-2xl flex items-center gap-4 text-white/70"
                    >
                      <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-xs font-black">
                        {String.fromCharCode(65 + idx)}
                      </div>
                      <span className="text-lg font-black tracking-tight">{opt.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Telemetry Footer */}
              <div className="flex flex-col md:flex-row justify-between items-center gap-6 mt-6 pt-6 border-t border-white/[0.04]">
                <div className="flex items-center gap-4">
                  <span className="text-[64px] font-black leading-none text-gradient tabular-nums">{answerCount}</span>
                  <div className="flex flex-col">
                    <span className="text-xs font-black uppercase tracking-wider text-text-secondary">ANSWERS LOGGED</span>
                    <span className="text-[10px] font-bold text-text-muted">OUT OF {players.length} TOTAL CONNECTED TERMINALS</span>
                  </div>
                </div>

                <button
                  onClick={handleEndPhaseEarly}
                  className="h-12 px-8 rounded-xl bg-white/5 border border-white/10 text-xs font-black uppercase text-white/80 hover:bg-white/10 hover:text-white transition-all active:scale-95 flex items-center gap-2"
                >
                  <SkipForward size={14} />
                  End phase early
                </button>
              </div>
            </motion.div>
          )}

          {/* 3. SHOW ANSWER STATE (BAR CHART) */}
          {gameState === 'SHOW_ANSWER' && (
            <motion.div
              key="show_answer"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="flex-1 flex flex-col justify-between"
            >
              <div className="text-center mb-6">
                <span className="text-xs font-black tracking-[0.2em] text-[#10b981] uppercase block mb-1">TRANSMISSION EVALUATED</span>
                <h2 className="text-2xl md:text-3xl font-black text-white font-heading tracking-tighter leading-none">
                  {currentQuestion?.text || 'Option Statistical Analysis'}
                </h2>
              </div>

              {/* Bar Chart Display */}
              <div className="flex-1 flex flex-col md:flex-row items-stretch justify-center gap-6 md:gap-12 max-w-5xl mx-auto w-full my-6 min-h-[280px]">
                {currentQuestion?.options.map((opt, idx) => {
                  const selectionCount = questionStats[opt.id] || 0;
                  const totalSubmissions = Object.values(questionStats).reduce((a, b) => a + b, 0) || 1;
                  const percent = Math.round((selectionCount / totalSubmissions) * 100);
                  const isCorrect = opt.id === correctOptionId;

                  return (
                    <div key={opt.id} className="flex-1 flex flex-col justify-end items-center relative group min-w-[120px]">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${Math.max(52, percent * 2.2)}px` }}
                        transition={{ type: 'spring', damping: 15 }}
                        className={`w-full max-w-[80px] rounded-2xl relative shadow-2xl flex flex-col justify-between p-3.5
                          ${isCorrect
                            ? 'bg-gradient-to-t from-emerald-600 to-emerald-500 shadow-emerald-950/20'
                            : 'bg-white/5 border border-white/5'}`}
                      >
                        <span className="text-lg font-black text-center font-heading text-white">{percent}%</span>
                        <span className="text-xs font-black text-center text-white/60 tabular-nums leading-none mt-2">{selectionCount} ans</span>
                      </motion.div>

                      <div
                        className={`w-full mt-6 p-4 rounded-xl text-center border transition-all duration-300
                        ${isCorrect
                          ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-400'
                          : 'border-white/5 bg-white/[0.01] text-white/50'}`}
                      >
                        <div className="text-[10px] font-black uppercase mb-1">OPTION {String.fromCharCode(65 + idx)}</div>
                        <div className="text-sm font-black truncate max-w-[150px] mx-auto">{opt.text}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Show Leaderboard Controls */}
              <div className="flex justify-center mt-6 pt-6 border-t border-white/[0.04]">
                <button
                  onClick={handleShowLeaderboard}
                  className="h-14 px-12 rounded-xl bg-[#42B3FF] text-[#0b1118] font-black text-xs uppercase flex items-center justify-center gap-2 hover:bg-[#66c2ff] transition-all shadow-lg shadow-[#42B3FF]/25 active:scale-95 font-heading"
                >
                  <TrendingUp size={16} />
                  Show Leaderboard
                </button>
              </div>
            </motion.div>
          )}

          {/* 4. LEADERBOARD STATE */}
          {gameState === 'LEADERBOARD' && (
            <motion.div
              key="leaderboard"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col justify-between"
            >
              <div className="text-center mb-6">
                <span className="text-xs font-black tracking-[0.2em] text-[#42B3FF] uppercase block mb-1">SCORE MATRIX</span>
                <h2 className="text-2xl md:text-3xl font-black text-white font-heading tracking-tighter leading-none">Active Standings</h2>
              </div>

              {/* Scoring Board Table */}
              <div className="flex-1 max-w-2xl mx-auto w-full my-6 bg-white/[0.01] border border-white/5 rounded-3xl p-6 md:p-10 flex flex-col justify-center gap-3 overflow-y-auto custom-scrollbar">
                {leaderboard.length === 0 ? (
                  <div className="text-center text-white/40 uppercase tracking-widest text-xs py-12">No records logged yet.</div>
                ) : (
                  leaderboard.map((item, idx) => (
                    <motion.div
                      key={item.id || `${item.name}-${idx}`}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.08 }}
                      className="flex justify-between items-center p-4 bg-white/[0.02] border border-white/5 rounded-xl hover:bg-white/[0.04] transition-all"
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-heading text-xs font-black shadow-inner
                          ${idx === 0 ? 'bg-amber-500/20 border border-amber-500/30 text-amber-400' : ''}
                          ${idx === 1 ? 'bg-slate-400/20 border border-slate-400/30 text-slate-300' : ''}
                          ${idx === 2 ? 'bg-amber-700/20 border border-amber-700/30 text-amber-600' : ''}
                          ${idx > 2 ? 'bg-white/5 text-white/40' : ''}
                        `}
                        >
                          #{idx + 1}
                        </div>
                        <span className="font-black text-sm tracking-tight text-white/80">{item.name}</span>
                      </div>
                      <span className="font-heading font-black text-gradient tabular-nums text-sm">{item.score} PTS</span>
                    </motion.div>
                  ))
                )}
              </div>

              {/* Gameplay advancement footer */}
              <div className="flex flex-col items-center gap-3 mt-6 pt-6 border-t border-white/[0.04]">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#42B3FF]">
                  Auto-advancing in {leaderboardCountdown}s
                </span>
                {questionIndex < totalQuestions - 1 ? (
                  <button
                    onClick={handleNextQuestion}
                    className="h-14 px-12 rounded-xl bg-[#42B3FF] text-[#0b1118] font-black text-xs uppercase flex items-center justify-center gap-2 hover:bg-[#66c2ff] transition-all shadow-lg shadow-[#42B3FF]/25 active:scale-95 font-heading"
                  >
                    <SkipForward size={16} />
                    Next Question
                  </button>
                ) : (
                  <button
                    onClick={handleFinishGame}
                    className="h-14 px-12 rounded-xl bg-gradient-to-r from-[#42B3FF] to-[#0ea5e9] text-[#0b1118] font-black text-xs uppercase flex items-center justify-center gap-2 hover:opacity-95 transition-all shadow-lg shadow-[#42B3FF]/25 active:scale-95 font-heading"
                  >
                    <Award size={16} />
                    Finish Game
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {/* 5. FINISHED PODIUM STATE */}
          {gameState === 'FINISHED' && (
            <motion.div
              key="finished"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col justify-between items-center text-center"
            >
              <div className="mb-4">
                <span className="text-xs font-black tracking-[0.25em] text-[#42B3FF] uppercase block mb-1">CHAMPIONSHIP CONCLUDED</span>
                <h2 className="text-3xl md:text-5xl font-black text-white font-heading tracking-tighter leading-none">Championship Podium</h2>
              </div>

              {/* 3D-effect Podium representation */}
              <div className="flex items-end justify-center gap-6 md:gap-10 w-full max-w-3xl my-8 min-h-[280px]">
                {/* 2nd Place Bar */}
                {podium[1] && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: '200px', opacity: 1 }}
                    transition={{ type: 'spring', damping: 20, delay: 0.2 }}
                    className="flex-1 max-w-[150px] bg-white/[0.02] border border-white/5 rounded-t-[2rem] flex flex-col justify-end p-5 relative group"
                  >
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-12 flex flex-col items-center">
                      <div className="w-10 h-10 rounded-xl bg-slate-400/10 border border-slate-400/20 text-slate-300 flex items-center justify-center text-sm font-black mb-2 shadow-lg">2</div>
                      <span className="font-black text-sm tracking-tight text-white/80 max-w-[110px] truncate">{podium[1].name}</span>
                    </div>
                    <div className="text-center font-heading">
                      <span className="text-[28px] font-black text-slate-400 block leading-none">2nd</span>
                      <span className="text-[10px] uppercase font-black tracking-widest text-[#42B3FF] block mt-2">{podium[1].score} PTS</span>
                    </div>
                  </motion.div>
                )}

                {/* 1st Place Bar */}
                {podium[0] && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: '260px', opacity: 1 }}
                    transition={{ type: 'spring', damping: 20 }}
                    className="flex-1 max-w-[150px] bg-[#42B3FF]/10 border border-[#42B3FF]/35 rounded-t-[2.5rem] flex flex-col justify-end p-6 relative shadow-2xl shadow-[#42B3FF]/15 group"
                  >
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-16 flex flex-col items-center">
                      <Award size={36} className="text-amber-400 drop-shadow-[0_0_15px_rgba(251,191,36,0.5)] animate-bounce mb-2" />
                      <span className="font-black text-base tracking-tight text-white max-w-[120px] truncate">{podium[0].name}</span>
                    </div>
                    <div className="text-center font-heading">
                      <span className="text-[36px] font-black text-amber-400 block leading-none">1st</span>
                      <span className="text-[11px] uppercase font-black tracking-widest text-white/80 block mt-2">{podium[0].score} PTS</span>
                    </div>
                  </motion.div>
                )}

                {/* 3rd Place Bar */}
                {podium[2] && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: '170px', opacity: 1 }}
                    transition={{ type: 'spring', damping: 20, delay: 0.4 }}
                    className="flex-1 max-w-[150px] bg-white/[0.02] border border-white/5 rounded-t-[1.8rem] flex flex-col justify-end p-5 relative group"
                  >
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-12 flex flex-col items-center">
                      <div className="w-10 h-10 rounded-xl bg-amber-800/10 border border-amber-800/20 text-amber-700 flex items-center justify-center text-sm font-black mb-2 shadow-lg">3</div>
                      <span className="font-black text-sm tracking-tight text-white/80 max-w-[110px] truncate">{podium[2].name}</span>
                    </div>
                    <div className="text-center font-heading">
                      <span className="text-[24px] font-black text-amber-700 block leading-none">3rd</span>
                      <span className="text-[10px] uppercase font-black tracking-widest text-[#42B3FF] block mt-2">{podium[2].score} PTS</span>
                    </div>
                  </motion.div>
                )}
              </div>

              {/* Full Final Leaderboard */}
              {finalStandings.length > 0 ? (
                <div className="w-full max-w-xl bg-[#161D27]/60 border border-[#42B3FF]/10 rounded-2xl p-4 max-h-[180px] overflow-y-auto custom-scrollbar space-y-2 mb-6 text-left">
                  <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#42B3FF] px-2 pb-1">
                    Final Standings
                  </div>
                  {finalStandings.map((entry, idx) => (
                    <div
                      key={entry.id || `${entry.name}-${idx}`}
                      className="flex justify-between items-center px-3.5 py-2.5 rounded-xl bg-white/[0.02] border border-white/5"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-black font-heading text-[#42B3FF] w-6">#{idx + 1}</span>
                        <span className="text-xs font-black text-white/90">{entry.name}</span>
                      </div>
                      <span className="text-xs font-black font-heading text-gradient tabular-nums">{entry.score} PTS</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-white/40 uppercase tracking-widest text-xs">Registry Empty. No finishers recorded.</div>
              )}

              {/* Return to home button */}
              <div className="flex justify-center mt-2 pt-4 border-t border-white/[0.04] w-full max-w-xl">
                <Link
                  href="/host"
                  className="h-14 w-full rounded-xl bg-white/5 border border-white/10 text-white font-black text-xs uppercase flex items-center justify-center gap-2 hover:bg-[#42B3FF] hover:border-[#42B3FF] hover:text-[#0b1118] transition-all shadow-lg active:scale-95 font-heading"
                >
                  <Home size={14} />
                  Return to Dashboard
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Institutional Participant Directory Sidebar (Overlay) */}
      <AnimatePresence>
        {isPlayersPanelOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPlayersPanelOpen(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm z-[100] cursor-pointer"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute right-0 top-0 h-full w-full max-w-md bg-gradient-to-b from-[#161D27]/98 to-[#0d131c]/98 backdrop-blur-2xl border-l border-[#42B3FF]/15 z-[101] shadow-2xl flex flex-col"
            >
              <div className="p-8 flex justify-between items-center border-b border-white/5">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-[#42B3FF]/10 rounded-xl flex items-center justify-center border border-[#42B3FF]/25 shadow-inner">
                    <Users className="text-[#42B3FF]" size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black tracking-tight uppercase">Participant Directory</h3>
                    <p className="text-[10px] text-text-secondary font-black uppercase tracking-wider">{players.length} SECURE TERMINALS CONNECTED</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsPlayersPanelOpen(false)}
                  className="w-8 h-8 bg-white/5 rounded-full flex items-center justify-center hover:bg-white/10 transition-all text-white/40 hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar space-y-3">
                {players.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-12">
                    <div className="w-14 h-14 bg-white/5 rounded-full flex items-center justify-center mb-6 border border-white/5">
                      <Users size={20} className="text-white/10 animate-pulse" />
                    </div>
                    <h4 className="text-xs font-black uppercase tracking-widest text-white/20 mb-2">No Active Sessions</h4>
                    <p className="text-[10px] font-bold text-white/10 uppercase leading-relaxed">
                      Secure gateway terminals are awaiting connections from participant units.
                    </p>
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
                        <div className="w-10 h-10 bg-[#42B3FF]/10 rounded-xl border border-[#42B3FF]/25 flex items-center justify-center font-heading font-black text-[#42B3FF] text-xs uppercase shadow-inner">
                          {item.name.charAt(0)}
                        </div>
                        <span className="text-sm font-black tracking-tight text-white/80">{item.name}</span>
                      </div>
                      <button
                        onClick={() => handleKick(item.id)}
                        className="w-9 h-9 bg-red-500/10 border border-red-500/25 text-red-500 rounded-xl flex items-center justify-center opacity-80 group-hover:opacity-100 transition-all hover:bg-red-500 hover:text-white shadow-lg active:scale-90"
                        title="Disconnect Terminal"
                      >
                        <UserMinus size={14} />
                      </button>
                    </motion.div>
                  ))
                )}
              </div>

              <div className="p-8 border-t border-white/5">
                <p className="text-[9px] font-black uppercase tracking-widest text-[#42B3FF]/60 text-center">Security Protocols Enforced</p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
