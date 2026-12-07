'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '@/hooks/useSocket';
import { Users, Timer, CheckCircle2, XCircle, Award, Home, AlertTriangle, ShieldAlert } from 'lucide-react';
import { SOCKET_URL } from '@/lib/config';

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

export default function GameRoom() {
  const params = useParams();
  const pin = Array.isArray(params.pin) ? params.pin[0] : params.pin;
  const searchParams = useSearchParams();
  const name = searchParams.get('name');
  const router = useRouter();

  const { socket } = useSocket(SOCKET_URL);

  // Game states: LOBBY -> QUESTION -> RESULT -> LEADERBOARD -> FINISHED | ERROR | KICKED
  const [gameState, setGameState] = useState<
    'LOBBY' | 'QUESTION' | 'RESULT' | 'LEADERBOARD' | 'FINISHED' | 'ERROR' | 'KICKED'
  >('LOBBY');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<QuestionPayload | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [submissionNote, setSubmissionNote] = useState<string | null>(null);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const participantIdRef = useRef<string | null>(null);

  // Personalized score/grading states
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [pointsEarned, setPointsEarned] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [playerRank, setPlayerRank] = useState<number | undefined>(undefined);
  const [correctOptionId, setCorrectOptionId] = useState<string | null>(null);

  // Scoreboard & auto-advance states
  const [leaderboard, setLeaderboard] = useState<StandingEntry[]>([]);
  const [nextQuestionAt, setNextQuestionAt] = useState<number | null>(null);
  const [leaderboardCountdown, setLeaderboardCountdown] = useState<number>(0);
  const [isLastQuestion, setIsLastQuestion] = useState(false);
  const [standings, setStandings] = useState<StandingEntry[]>([]);

  // Redirect to join form if visited directly without a player name
  useEffect(() => {
    if (pin && !name) {
      router.replace(`/play?pin=${encodeURIComponent(pin)}`);
    }
  }, [pin, name, router]);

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

  // Auto-advance countdown on LEADERBOARD screen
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
    if (!socket || !name || !pin) return;

    socket.emit('joinRoom', { pin, name }, (response: {
      status: 'ok' | 'error';
      participantId?: string;
      players?: Player[];
      error?: string;
      message?: string;
    }) => {
      if (response && response.status === 'ok') {
        const pId = response.participantId || null;
        participantIdRef.current = pId;
        setParticipantId(pId);
        if (Array.isArray(response.players)) {
          setPlayers(response.players);
        }
      } else if (response && response.status === 'error') {
        setErrorMessage(response.error || response.message || 'Unable to join game');
        setGameState('ERROR');
      }
    });

    const onError = (err: unknown) => {
      const msg =
        typeof err === 'string'
          ? err
          : (err as { message?: string; error?: string })?.message ||
            (err as { error?: string })?.error ||
            'Connection error';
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
      if (participantIdRef.current && data.playerId === participantIdRef.current) {
        setGameState('KICKED');
      }
    };

    const onKicked = () => {
      setGameState('KICKED');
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
      setSelectedOption(null);
      setSubmissionNote(null);
      setIsCorrect(null);
      setPointsEarned(0);
      setCorrectOptionId(null);
      setGameState('QUESTION');
    };

    const onTimerTick = (data: { timeLeft: number; deadline?: number }) => {
      if (data.deadline) {
        setDeadline(data.deadline);
      }
      setTimeLeft(data.timeLeft);
    };

    const onAnswerProcessed = (data: { status?: string; error?: string }) => {
      if (data?.error) {
        setSubmissionNote(data.error);
      } else {
        setSubmissionNote('Submission logged. Syncing evaluation files...');
      }
    };

    const onQuestionResult = (data: {
      correct: boolean;
      pointsEarned: number;
      totalScore: number;
      rank?: number;
      correctOptionId: string | null;
      leaderboard?: StandingEntry[];
    }) => {
      setIsCorrect(data.correct);
      setPointsEarned(data.pointsEarned);
      setTotalScore(data.totalScore);
      setPlayerRank(data.rank);
      setCorrectOptionId(data.correctOptionId);
      if (Array.isArray(data.leaderboard)) {
        setLeaderboard(data.leaderboard);
      }
      setGameState('RESULT');
    };

    const onShowLeaderboard = (data: {
      leaderboard: StandingEntry[];
      autoAdvanceSeconds?: number;
      nextQuestionAt?: number;
      isLastQuestion?: boolean;
    }) => {
      setLeaderboard(data.leaderboard || []);
      const targetTime =
        data.nextQuestionAt ??
        (data.autoAdvanceSeconds ? Date.now() + data.autoAdvanceSeconds * 1000 : null);
      setNextQuestionAt(targetTime);
      setLeaderboardCountdown(data.autoAdvanceSeconds ?? 5);
      setIsLastQuestion(Boolean(data.isLastQuestion));
      setGameState('LEADERBOARD');
    };

    const onGameFinished = (data: {
      podium?: StandingEntry[];
      standings?: StandingEntry[];
    }) => {
      const finalList = data.standings && data.standings.length > 0
        ? data.standings
        : data.podium || [];
      setStandings(finalList);
      if (participantIdRef.current) {
        const idx = finalList.findIndex((s) => s.id === participantIdRef.current);
        if (idx !== -1) {
          setPlayerRank(idx + 1);
          setTotalScore(finalList[idx].score);
        }
      }
      setGameState('FINISHED');
    };

    socket.on('error', onError);
    socket.on('playerJoined', onPlayerJoined);
    socket.on('playerLeft', onPlayerLeft);
    socket.on('playerKicked', onPlayerKicked);
    socket.on('kicked', onKicked);
    socket.on('nextQuestion', onNextQuestion);
    socket.on('timerTick', onTimerTick);
    socket.on('answerProcessed', onAnswerProcessed);
    socket.on('questionResult', onQuestionResult);
    socket.on('showLeaderboard', onShowLeaderboard);
    socket.on('gameFinished', onGameFinished);

    return () => {
      socket.off('error', onError);
      socket.off('playerJoined', onPlayerJoined);
      socket.off('playerLeft', onPlayerLeft);
      socket.off('playerKicked', onPlayerKicked);
      socket.off('kicked', onKicked);
      socket.off('nextQuestion', onNextQuestion);
      socket.off('timerTick', onTimerTick);
      socket.off('answerProcessed', onAnswerProcessed);
      socket.off('questionResult', onQuestionResult);
      socket.off('showLeaderboard', onShowLeaderboard);
      socket.off('gameFinished', onGameFinished);
    };
  }, [socket, name, pin]);

  const handleSelectOption = (optionId: string) => {
    if (selectedOption || timeLeft <= 0 || !currentQuestion) return;

    setSelectedOption(optionId);
    socket?.emit('submitAnswer', {
      pin,
      participantId,
      optionId,
    });
  };

  const correctOptionText = currentQuestion?.options.find(
    (o) => o.id === correctOptionId,
  )?.text;

  return (
    <div className="h-screen w-full text-white selection:bg-[#42B3FF]/30 overflow-hidden relative bg-[#0d131c] flex flex-col font-sans">
      {/* Background cyber meshes */}
      <div className="absolute inset-0 z-0 bg-mesh opacity-50" />
      <div className="absolute inset-0 z-0 bg-grid opacity-20" />

      <AnimatePresence mode="wait">
        {/* ERROR STATE */}
        {gameState === 'ERROR' && (
          <motion.main
            key="error"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col items-center justify-center p-6 relative z-10 text-center"
          >
            <div className="w-full max-w-md glass-card p-8 md:p-10 flex flex-col items-center border border-rose-500/20 bg-[#161D27]/90 shadow-2xl">
              <AlertTriangle size={56} className="text-rose-500 mb-5" />
              <span className="text-[10px] font-black tracking-[0.25em] text-rose-400 uppercase mb-2">
                ACCESS DENIED
              </span>
              <h1 className="text-2xl font-black font-heading uppercase tracking-tight mb-3">
                Unable to Join Session
              </h1>
              <p className="text-sm text-text-secondary mb-8">
                {errorMessage || 'Invalid game PIN or session unavailable.'}
              </p>
              <button
                onClick={() => router.push('/play')}
                className="h-12 w-full rounded-xl bg-[#42B3FF] hover:bg-[#66c2ff] text-[#0b1118] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 font-heading"
              >
                <Home size={14} />
                Return to Arena Entrance
              </button>
            </div>
          </motion.main>
        )}

        {/* KICKED STATE */}
        {gameState === 'KICKED' && (
          <motion.main
            key="kicked"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col items-center justify-center p-6 relative z-10 text-center"
          >
            <div className="w-full max-w-md glass-card p-8 md:p-10 flex flex-col items-center border border-amber-500/20 bg-[#161D27]/90 shadow-2xl">
              <ShieldAlert size={56} className="text-amber-400 mb-5" />
              <span className="text-[10px] font-black tracking-[0.25em] text-amber-400 uppercase mb-2">
                TERMINAL DISCONNECTED
              </span>
              <h1 className="text-2xl font-black font-heading uppercase tracking-tight mb-3">
                Removed by Host
              </h1>
              <p className="text-sm text-text-secondary mb-8">
                You have been removed from session {pin} by the host.
              </p>
              <button
                onClick={() => router.push('/play')}
                className="h-12 w-full rounded-xl bg-[#42B3FF] hover:bg-[#66c2ff] text-[#0b1118] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 font-heading"
              >
                <Home size={14} />
                Back to Join Page
              </button>
            </div>
          </motion.main>
        )}

        {/* 1. LOBBY PHASE */}
        {gameState === 'LOBBY' && (
          <motion.main
            key="lobby"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col items-center justify-center px-4 relative z-10"
          >
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-md glass-card p-8 md:p-10 flex flex-col items-center border border-[#42B3FF]/15 bg-[#161D27]/80 shadow-2xl backdrop-blur-xl"
            >
              {/* Institutional Branding */}
              <div className="flex flex-col items-center mb-8 text-center">
                <img
                  src="/logo.png"
                  alt="AWS REC Logo"
                  className="h-12 w-12 rounded-xl object-cover border border-[#42B3FF]/25 mb-2.5 shadow-[0_0_20px_rgba(66,179,255,0.18)]"
                />
                <span className="text-[9px] font-black font-heading tracking-[0.25em] text-text-secondary uppercase">AWS REC</span>
                <span className="text-xl md:text-2xl font-black font-heading tracking-tighter leading-none -mt-0.5 text-gradient uppercase">QUIZ BLITZ</span>
              </div>

              <div className="text-center mb-8">
                <h1 className="text-xs font-black mb-1.5 font-heading tracking-widest uppercase text-text-secondary opacity-60">Session Registry</h1>
                <div className="text-5xl md:text-6xl font-black tracking-widest text-gradient font-heading leading-none mb-4">{pin}</div>
                <div className="flex items-center justify-center gap-2 text-white/80 bg-white/5 px-4 py-2 rounded-xl border border-[#42B3FF]/15">
                  <Users size={14} className="text-[#42B3FF]" />
                  <span className="text-xs font-black tracking-wider font-heading uppercase">{players.length} Players connected</span>
                </div>
              </div>

              {/* Lobby connected player tags */}
              <div className="w-full grid grid-cols-2 gap-2.5 mb-8 max-h-[140px] overflow-y-auto px-1 custom-scrollbar">
                {players.map((p) => (
                  <motion.div
                    key={p.id}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className={`px-3 py-2 rounded-xl border font-black text-[10px] uppercase tracking-wider text-center truncate ${
                      p.id === participantId
                        ? 'bg-[#42B3FF]/20 border-[#42B3FF]/45 text-white'
                        : 'bg-white/5 border-white/5 text-white/70'
                    }`}
                  >
                    {p.name}
                  </motion.div>
                ))}
              </div>

              {/* Waiting spinner */}
              <div className="w-full flex flex-col items-center gap-3">
                <div className="relative group">
                  <div className="w-8 h-8 rounded-full border-[3px] border-white/5 border-t-[#42B3FF] animate-spin"></div>
                  <div className="absolute inset-0 w-8 h-8 rounded-full border-[3px] border-transparent border-t-[#42B3FF] blur-sm animate-spin"></div>
                </div>
                <p className="text-[10px] text-white/60 uppercase tracking-[0.2em] font-black animate-pulse text-center">
                  Awaiting terminal sync from host mainframe
                </p>
              </div>
            </motion.div>
          </motion.main>
        )}

        {/* 2. QUESTION ACTIVE PHASE */}
        {gameState === 'QUESTION' && (
          <motion.main
            key="question"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="flex-1 flex flex-col p-6 md:p-10 relative z-10"
          >
            {/* Header Status Bar */}
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3 bg-[#161D27] px-5 py-3 rounded-2xl border border-[#42B3FF]/15 shadow-xl">
                <Timer size={16} className="text-[#42B3FF] animate-pulse" />
                <span className="text-xl md:text-2xl font-black font-heading tabular-nums text-gradient">{timeLeft}s</span>
              </div>
              <div className="text-[9px] font-black uppercase tracking-widest text-[#42B3FF] bg-[#42B3FF]/10 px-4 py-2.5 rounded-xl border border-[#42B3FF]/25 shadow-inner font-heading">
                QUESTION {questionIndex + 1} OF {totalQuestions || 1}
              </div>
            </div>

            {/* Question Text and Grids */}
            <div className="flex-1 flex flex-col items-center justify-center max-w-4xl mx-auto w-full my-6">
              <motion.h2
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-2xl md:text-4xl font-black text-center mb-10 font-heading tracking-tighter leading-tight text-white"
              >
                {currentQuestion?.text}
              </motion.h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                {currentQuestion?.options.map((option, i) => {
                  const isSelected = selectedOption === option.id;
                  const isDisabled = !!selectedOption || timeLeft <= 0;

                  return (
                    <motion.button
                      key={option.id}
                      whileHover={!isDisabled ? { scale: 1.01, backgroundColor: 'rgba(255,255,255,0.06)' } : {}}
                      whileTap={!isDisabled ? { scale: 0.99 } : {}}
                      onClick={() => handleSelectOption(option.id)}
                      disabled={isDisabled}
                      className={`
                        relative overflow-hidden p-5 rounded-2xl text-lg font-black text-left transition-all border
                        ${isSelected
                          ? 'bg-[#42B3FF] border-[#7dd3fc] text-[#0b1118] shadow-lg shadow-[#42B3FF]/25'
                          : 'bg-[#161D27]/80 border-[#42B3FF]/10 hover:border-[#42B3FF]/30'}
                        ${isDisabled && !isSelected ? 'opacity-40 grayscale-[0.3]' : ''}
                      `}
                    >
                      <div className="flex items-center gap-4 relative z-10">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black
                          ${isSelected ? 'bg-white/20' : 'bg-white/10'}`}
                        >
                          {String.fromCharCode(65 + i)}
                        </div>
                        <span className="tracking-tight">{option.text}</span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Answer submitted/Waiting overlay */}
            <div className="h-10 text-center flex items-center justify-center mb-4">
              {selectedOption ? (
                <motion.div
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="inline-flex items-center gap-2.5 text-[#42B3FF] font-black uppercase text-[10px] tracking-widest bg-[#42B3FF]/10 px-6 py-3 rounded-full border border-[#42B3FF]/25 shadow-inner"
                >
                  <div className="w-1.5 h-1.5 rounded-full bg-[#42B3FF] animate-ping"></div>
                  {submissionNote || 'Submission logged. Syncing evaluation files...'}
                </motion.div>
              ) : timeLeft <= 0 ? (
                <div className="inline-flex items-center gap-2 text-red-500 font-black uppercase text-[10px] tracking-widest bg-red-500/10 px-6 py-3 rounded-full border border-red-500/25">
                  Time expired. Inactive transmission phase.
                </div>
              ) : null}
            </div>
          </motion.main>
        )}

        {/* 3. GRADING RESULT PHASE */}
        {gameState === 'RESULT' && (
          <motion.main
            key="result"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className={`flex-1 flex flex-col items-center justify-center p-6 transition-colors duration-1000 relative z-10
              ${isCorrect ? 'bg-emerald-950/20' : 'bg-rose-950/20'}`}
          >
            <motion.div
              initial={{ y: 15, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="glass-card p-10 md:p-14 flex flex-col items-center border-[#42B3FF]/15 bg-[#161D27]/85 shadow-2xl max-w-md w-full relative overflow-hidden text-center"
            >
              {/* Dynamic Glow aura in card */}
              <div
                className={`absolute -inset-20 blur-3xl opacity-10 rounded-full
                ${isCorrect ? 'bg-emerald-500' : 'bg-rose-500'}`}
              />

              <div className="relative mb-6">
                <motion.div
                  initial={{ scale: 0, rotate: -15 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 12 }}
                  className="relative z-10"
                >
                  {isCorrect ? (
                    <CheckCircle2 size={72} className="text-emerald-500 drop-shadow-[0_0_15px_rgba(16,185,129,0.3)]" />
                  ) : (
                    <XCircle size={72} className="text-rose-500 drop-shadow-[0_0_15px_rgba(239,68,68,0.3)]" />
                  )}
                </motion.div>
              </div>

              <h1 className="text-3xl md:text-4xl font-black mb-2 font-heading tracking-tighter uppercase text-white drop-shadow-md">
                {isCorrect ? 'CORRECT' : 'INCORRECT'}
              </h1>

              <div className="h-[1px] w-16 bg-white/10 mb-5" />

              <p className="text-lg md:text-xl font-heading font-black tracking-wider uppercase mb-4">
                {isCorrect ? `+${pointsEarned} PTS` : '+0 PTS'}
              </p>

              {!isCorrect && correctOptionText && (
                <div className="w-full mb-5 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-300">
                  Correct answer: {correctOptionText}
                </div>
              )}

              {/* Status details */}
              <div className="grid grid-cols-2 gap-4 w-full bg-white/[0.02] border border-white/5 rounded-2xl p-4 mb-6">
                <div className="text-center border-r border-white/5">
                  <div className="text-[9px] font-black uppercase text-text-secondary/50 tracking-wider mb-1">CURRENT RANK</div>
                  <div className="text-base font-black font-heading text-gradient uppercase tabular-nums">#{playerRank || '-'}</div>
                </div>
                <div className="text-center">
                  <div className="text-[9px] font-black uppercase text-text-secondary/50 tracking-wider mb-1">TOTAL POINTS</div>
                  <div className="text-base font-black font-heading text-gradient uppercase tabular-nums">{totalScore} PTS</div>
                </div>
              </div>

              <p className="text-[9px] font-black tracking-[0.2em] text-[#42B3FF] uppercase animate-pulse">
                Loading standings...
              </p>
            </motion.div>
          </motion.main>
        )}

        {/* 4. SCOREBOARD LEADERBOARD PHASE */}
        {gameState === 'LEADERBOARD' && (
          <motion.main
            key="leaderboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col items-center justify-center p-6 relative z-10"
          >
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-md glass-card p-6 md:p-10 flex flex-col border border-[#42B3FF]/15 bg-[#161D27]/85 shadow-2xl"
            >
              <div className="text-center mb-6 shrink-0">
                <span className="text-[9px] font-black tracking-[0.25em] text-[#42B3FF] uppercase block mb-1">MAIN MATRIX</span>
                <h2 className="text-xl md:text-2xl font-black text-white font-heading tracking-tighter leading-none">Scoring Registry</h2>
              </div>

              {/* Leaderboard table */}
              <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2.5 pr-1 max-h-[240px] mb-6">
                {leaderboard.map((item, idx) => {
                  const isCurrentPlayer = item.id
                    ? item.id === participantId
                    : item.name === name;

                  return (
                    <div
                      key={item.id || `${item.name}-${idx}`}
                      className={`flex justify-between items-center p-3.5 rounded-xl border transition-all duration-300
                        ${isCurrentPlayer
                          ? 'bg-[#42B3FF]/15 border-[#42B3FF]/45 text-white font-black'
                          : 'bg-white/[0.01] border-white/5 text-white/70'}`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center font-heading text-[10px] font-black
                          ${idx === 0 ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : ''}
                          ${idx === 1 ? 'bg-slate-400/20 text-slate-300 border border-slate-400/30' : ''}
                          ${idx === 2 ? 'bg-amber-700/20 text-amber-600 border border-amber-700/30' : ''}
                          ${idx > 2 ? 'bg-white/5 text-white/40' : ''}
                        `}
                        >
                          #{idx + 1}
                        </div>
                        <span className="text-xs font-black tracking-tight">{item.name}</span>
                      </div>
                      <span className="font-heading font-black tabular-nums text-xs">{item.score} PTS</span>
                    </div>
                  );
                })}
              </div>

              {/* Personal Rank Highlight Badge if NOT in top 5 */}
              {!leaderboard.some((item) => (item.id ? item.id === participantId : item.name === name)) && (
                <div className="w-full bg-[#42B3FF]/10 border border-[#42B3FF]/25 rounded-2xl p-4 text-center mb-6 shadow-inner relative overflow-hidden">
                  <div className="absolute inset-0 bg-[#42B3FF]/5 blur-md" />
                  <div className="relative flex justify-between items-center">
                    <span className="text-[10px] font-black uppercase text-[#42B3FF] tracking-widest font-heading">YOUR STANDING:</span>
                    <span className="text-xs font-black font-heading text-gradient tabular-nums">#{playerRank || '-'} - {name} ({totalScore} PTS)</span>
                  </div>
                </div>
              )}

              <p className="text-[10px] font-black tracking-[0.2em] text-[#42B3FF] uppercase text-center shrink-0">
                {isLastQuestion ? 'Final podium' : 'Next question'} in {leaderboardCountdown}s...
              </p>
            </motion.div>
          </motion.main>
        )}

        {/* 5. FINISHED PODIUM CHAMPIONSHIP PHASE */}
        {gameState === 'FINISHED' && (
          <motion.main
            key="finished"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col items-center justify-center p-6 relative z-10 text-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-md glass-card p-8 md:p-10 flex flex-col items-center border border-[#42B3FF]/15 bg-[#161D27]/85 shadow-2xl"
            >
              <div className="relative mb-4">
                <Award size={56} className="text-amber-400 drop-shadow-[0_0_15px_rgba(251,191,36,0.4)] animate-bounce" />
              </div>

              <span className="text-[9px] font-black tracking-[0.25em] text-[#42B3FF] uppercase block mb-1">CHAMPIONSHIP TERMINATED</span>

              <h1 className="text-2xl md:text-3xl font-black mb-3 font-heading tracking-tighter uppercase text-white leading-tight">
                {playerRank && playerRank <= 3 ? 'PODIUM FINISHER' : 'ARENA FINISHED'}
              </h1>

              <div className="h-[1px] w-16 bg-white/10 mb-5" />

              {/* Personal standing summary */}
              <div className="w-full bg-white/[0.02] border border-white/5 rounded-2xl p-4 mb-5">
                <div className="text-[10px] font-black uppercase text-text-secondary/50 tracking-wider mb-2">YOUR SCORE SUMMARY</div>

                <div className="grid grid-cols-2 gap-4 mt-1">
                  <div className="text-center border-r border-white/5">
                    <div className="text-[9px] font-black uppercase text-text-secondary/40 tracking-wider">FINAL RANK</div>
                    <div className="text-xl font-black font-heading text-gradient uppercase tabular-nums mt-1">#{playerRank || '-'}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-[9px] font-black uppercase text-text-secondary/40 tracking-wider">ACCUMULATED</div>
                    <div className="text-xl font-black font-heading text-gradient uppercase tabular-nums mt-1">{totalScore} PTS</div>
                  </div>
                </div>
              </div>

              {/* Final Standings List from gameFinished */}
              {standings.length > 0 && (
                <div className="w-full space-y-2 max-h-[180px] overflow-y-auto custom-scrollbar pr-1 mb-6 text-left">
                  {standings.map((entry, idx) => {
                    const isSelf = entry.id
                      ? entry.id === participantId
                      : entry.name === name;
                    return (
                      <div
                        key={entry.id || `${entry.name}-${idx}`}
                        className={`flex justify-between items-center px-3.5 py-2.5 rounded-xl border ${
                          isSelf
                            ? 'bg-[#42B3FF]/15 border-[#42B3FF]/45 text-white'
                            : 'bg-white/[0.02] border-white/5 text-white/75'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] font-black font-heading text-[#42B3FF] w-6">#{idx + 1}</span>
                          <span className="text-xs font-black truncate max-w-[150px]">{entry.name}</span>
                        </div>
                        <span className="text-xs font-black font-heading tabular-nums">{entry.score} PTS</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Exit Button */}
              <button
                onClick={() => router.push('/')}
                className="h-12 w-full rounded-xl bg-white/5 border border-white/10 text-white font-black text-xs uppercase flex items-center justify-center gap-2 hover:bg-[#42B3FF] hover:border-[#42B3FF] hover:text-[#0b1118] transition-all shadow-lg active:scale-95 font-heading"
              >
                <Home size={14} />
                Exit Arena Mainframe
              </button>
            </motion.div>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
}
