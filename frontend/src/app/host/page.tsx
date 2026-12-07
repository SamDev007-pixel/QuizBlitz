'use client';

import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Plus, Play, Trash2, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/config';
import { clearAuthToken, getAuthHeaders, getAuthToken } from '@/lib/auth';

interface QuizSummary {
  id: string;
  title: string;
  _count?: {
    questions: number;
  };
}

export default function HostDashboard() {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const fetchData = useCallback(async () => {
    try {
      const token = getAuthToken();
      if (!token) {
        router.replace('/host/login');
        return;
      }

      const authRes = await fetch(`${API_URL}/auth/me`, {
        headers: getAuthHeaders(),
      });
      if (!authRes.ok) {
        clearAuthToken();
        router.replace('/host/login');
        return;
      }

      const quizRes = await fetch(`${API_URL}/quizzes`, {
        headers: getAuthHeaders(),
      });
      const quizData = await quizRes.json();
      setQuizzes(Array.isArray(quizData) ? quizData : []);
      setLoading(false);
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchData();
    });
  }, [fetchData]);

  const handleStartLive = async (quizId: string) => {
    try {
      const res = await fetch(`${API_URL}/quizzes/${quizId}/session`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        clearAuthToken();
        router.replace('/host/login');
        return;
      }
      const session = await res.json();
      if (session?.pin) {
        router.push(`/host/live/${session.pin}`);
      }
    } catch (err) {
      console.error('Failed to start session:', err);
    }
  };

  const handleDelete = async (e: React.MouseEvent, quizId: string) => {
    e.preventDefault();
    e.stopPropagation();

    if (!confirm('Are you sure you want to delete this quiz? Everything related to it will be purged.')) return;

    try {
      const res = await fetch(`${API_URL}/quizzes/${quizId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        clearAuthToken();
        router.replace('/host/login');
        return;
      }
      if (res.ok) {
        setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
      } else {
        console.error('Eviction rejected by server protocol');
        alert('Failed to delete: Session or data lock detected.');
      }
    } catch (err) {
      console.error('Eviction protocol failure:', err);
    }
  };

  const handleLogout = () => {
    clearAuthToken();
    router.push('/host/login');
  };

  return (
    <div className="h-screen w-full bg-[#0d131c] text-white/90 selection:bg-[#42B3FF]/30 flex flex-col overflow-hidden">
      {/* Streamlined Header */}
      <header className="w-full px-6 md:px-12 py-6 md:py-8 flex justify-between items-center bg-[#161D27]/70 border-b border-[#42B3FF]/10 shrink-0">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="SBG REC Logo"
            className="h-9 w-9 rounded-lg object-cover border border-[#42B3FF]/25"
          />
          <div className="flex flex-col items-start">
            <span className="text-[11px] font-black tracking-[0.05em] text-text-secondary uppercase">AWS REC</span>
            <span className="text-[22px] font-black tracking-tighter leading-none -mt-0.5 text-gradient uppercase">QUIZ BLITZ</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleLogout}
            className="h-10 md:h-11 px-3 md:px-4 rounded-lg bg-white/5 border border-white/10 text-text-secondary hover:text-white font-black text-[10px] md:text-xs uppercase flex items-center gap-2 transition-all"
          >
            <LogOut size={14} />
            <span className="hidden sm:inline">Logout</span>
          </button>
          <Link href="/host/create" className="h-10 md:h-11 px-4 md:px-6 rounded-lg bg-[#42B3FF] text-[#0b1118] font-black text-[10px] md:text-xs uppercase flex items-center gap-2 hover:bg-[#66c2ff] transition-all active:scale-95 shadow-lg shadow-[#42B3FF]/20">
            <Plus size={16} />
            <span className="hidden xs:inline">Create Quiz</span>
            <span className="xs:hidden">Create</span>
          </Link>
        </div>
      </header>

      {/* Simplified Library Content - Scrollable Workspace */}
      <main className="flex-1 overflow-y-auto p-6 md:p-12 custom-scrollbar">
        <div className="max-w-[1400px] mx-auto w-full h-full flex flex-col">
          <div className="mb-8 md:mb-10 shrink-0">
            <h1 className="text-2xl md:text-3xl font-black tracking-tighter text-white">My Library</h1>
            <p className="text-text-secondary text-sm font-medium opacity-50">Manage and launch live sessions</p>
          </div>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center border border-white/[0.05] border-dashed rounded-2xl min-h-[300px]">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="text-[10px] font-black uppercase tracking-widest text-text-secondary">Syncing Library...</p>
            </div>
          ) : (
            <div className="flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {quizzes.map((quiz) => (
                  <motion.div
                    key={quiz.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -5 }}
                    className="relative group bg-[#161D27] border border-[#42B3FF]/10 p-6 rounded-2xl hover:border-[#42B3FF]/40 transition-all duration-300 shadow-xl overflow-hidden"
                  >
                    {/* Thematic Glow Overlay */}
                    <div className="absolute -right-20 -bottom-20 w-40 h-40 bg-[#42B3FF]/10 blur-[60px] rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>

                    <div className="flex justify-between items-start mb-6 relative z-10">
                      <div className="flex items-center gap-2 px-3 py-1 bg-[#42B3FF]/10 border border-[#42B3FF]/25 rounded-full">
                        <div className="w-1 h-1 rounded-full bg-[#42B3FF] animate-pulse"></div>
                        <span className="text-[10px] font-black text-[#42B3FF] uppercase tracking-widest leading-none">
                          {quiz._count?.questions || 0} Questions
                        </span>
                      </div>
                      <button
                        onClick={(e) => handleDelete(e, quiz.id)}
                        className="p-2 text-white/20 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <div className="mb-10 relative z-10">
                      <h3 className="text-xl font-black text-white tracking-tighter mb-2 line-clamp-2">
                        {quiz.title}
                      </h3>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-white/40 tracking-tight">Multiple choice questions</span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleStartLive(quiz.id)}
                      className="relative z-10 w-full h-12 bg-white/5 border border-white/10 text-white font-black text-[11px] uppercase rounded-xl flex items-center justify-center gap-2 group/btn hover:bg-[#42B3FF] hover:border-[#42B3FF] hover:text-[#0b1118] transition-all duration-500"
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-[#42B3FF]/20 to-[#0ea5e9]/20 opacity-0 group-hover/btn:opacity-100 transition-opacity rounded-xl"></div>
                      <Play size={14} className="fill-current relative z-10" />
                      <span className="relative z-10">Launch quiz arena</span>
                    </button>
                  </motion.div>
                ))}

                {quizzes.length === 0 && (
                  <div className="col-span-full py-24 flex flex-col items-center justify-center border border-dashed border-white/[0.05] rounded-2xl">
                    <h3 className="text-xl font-black mb-2 tracking-tighter opacity-80">Library Empty</h3>
                    <p className="text-text-secondary text-[10px] mb-8 opacity-40 uppercase tracking-widest font-black">No entries detected</p>
                    <Link href="/host/create" className="inline-flex h-11 px-8 rounded-lg bg-[#42B3FF] text-[#0b1118] font-black text-xs uppercase items-center gap-2">
                      <Plus size={16} />
                      Add First Quiz
                    </Link>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
