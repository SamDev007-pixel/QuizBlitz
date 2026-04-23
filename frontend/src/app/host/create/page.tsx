'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, CheckCircle2, ChevronLeft, Save, Timer, Award } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { API_URL } from '@/lib/config';

export default function CreateQuiz() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState([
    { text: '', timer: 20, points: 1000, options: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }] }
  ]);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  const addQuestion = () => {
    setQuestions([...questions, { text: '', timer: 20, points: 1000, options: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }] }]);
  };

  const removeQuestion = (index: number) => {
    if (questions.length > 1) {
      setQuestions(questions.filter((_, i) => i !== index));
    }
  };

  const addOption = (qIndex: number) => {
    if (questions[qIndex].options.length < 4) {
      const newQuestions = [...questions];
      newQuestions[qIndex].options.push({ text: '', isCorrect: false });
      setQuestions(newQuestions);
    }
  };

  const setCorrectOption = (qIndex: number, oIndex: number) => {
    const newQuestions = [...questions];
    newQuestions[qIndex].options.forEach((o, i) => o.isCorrect = i === oIndex);
    setQuestions(newQuestions);
  };

  const updateQuestion = (qIndex: number, field: string, value: any) => {
    const newQs = [...questions];
    (newQs[qIndex] as any)[field] = value;
    setQuestions(newQs);
  };

  const handleSave = async () => {
    if (!title) return alert('Please enter a quiz title');
    
    // Validate questions
    for (const q of questions) {
      if (!q.text) return alert('One of your questions is empty');
      if (q.options.some(o => !o.text)) return alert('Ensure all options have text');
    }

    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/quizzes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          hostId: 'admin-id', // We should resolve this in the backend for development
          questions
        })
      });

      if (response.ok) {
        router.push('/host');
      } else {
        const errorData = await response.json();
        alert(`Failed to save: ${errorData.message || 'Unknown error'}`);
      }
    } catch (err) {
      console.error('Failed to save quiz:', err);
      alert(`Network error: Could not reach the server. Ensure the backend is accessible at ${API_URL}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0a0a0b] text-white/90 selection:bg-primary/30 flex flex-col">
      {/* Streamlined Header */}
      <header className="w-full px-6 md:px-12 py-6 flex justify-between items-center border-b border-white/[0.05] shrink-0 sticky top-0 bg-[#0a0a0b] z-50">
        <Link href="/host" className="hidden md:flex items-center gap-2 text-text-secondary hover:text-white transition-all font-black text-[12px] uppercase tracking-[0.05em]">
          <ChevronLeft size={16} />
          Back
        </Link>
        <div className="flex flex-col items-center md:absolute md:left-1/2 md:-translate-x-1/2">
          <span className="text-[11px] font-black tracking-[0.05em] text-text-secondary uppercase">AWS REC</span>
          <span className="text-[22px] font-black tracking-tighter leading-none -mt-0.5 text-gradient uppercase">QUIZ BLITZ</span>
        </div>
        <button 
          onClick={handleSave} 
          disabled={saving}
          className="h-10 px-6 rounded-lg bg-[#6d28d9] text-white font-black text-xs uppercase flex items-center gap-2 hover:bg-[#5b21b6] transition-all shadow-lg shadow-purple-900/20 disabled:opacity-40 ml-auto md:ml-0"
        >
          {saving ? 'Saving...' : 'Save Quiz'}
        </button>
      </header>

      {/* Simplified Creator Content */}
      <main className="flex-1 p-6 md:p-12 max-w-[1000px] mx-auto w-full">
        {/* Title & Description Section */}
        <div className="mb-12 space-y-4">
          <input
            type="text"
            placeholder="Quiz Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="text-4xl font-black bg-transparent border-none outline-none w-full placeholder:text-white/20 tracking-tighter text-white"
          />
          <input
            type="text"
            placeholder="Add a short description..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="text-lg bg-transparent border-none outline-none w-full text-text-secondary placeholder:text-text-muted/40 font-medium"
          />
        </div>

        <div className="space-y-16">
          <AnimatePresence mode="popLayout">
            {questions.map((q, qIndex) => (
              <motion.div
                key={qIndex}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="relative group border-t border-white/[0.05] pt-12"
              >
                <div className="flex flex-col md:flex-row gap-8">
                  {/* Left: Metadata & Controls */}
                  <div className="w-full md:w-48 shrink-0 space-y-4">
                    <div className="text-[10px] font-black text-primary-light uppercase tracking-widest flex items-center gap-2">
                       Question {qIndex + 1}
                    </div>
                    <div className="space-y-2">
                       <label className="text-[10px] font-black text-text-secondary/40 uppercase block">Time Limit</label>
                       <select 
                          value={q.timer}
                          onChange={(e) => updateQuestion(qIndex, 'timer', parseInt(e.target.value))}
                          className="w-full bg-white/5 border border-white/5 p-2 rounded-lg text-xs font-black uppercase outline-none focus:border-primary/40"
                        >
                          {[5, 10, 20, 30, 60].map(t => <option key={t} value={t} className="bg-[#0a0a0b] text-white">{t}s</option>)}
                        </select>
                    </div>
                    <div className="space-y-2">
                       <label className="text-[10px] font-black text-text-secondary/40 uppercase block">Points</label>
                       <select 
                          value={q.points}
                          onChange={(e) => updateQuestion(qIndex, 'points', parseInt(e.target.value))}
                          className="w-full bg-white/5 border border-white/5 p-2 rounded-lg text-xs font-black uppercase outline-none focus:border-primary/40"
                        >
                          {[500, 1000, 1500, 2000].map(p => <option key={p} value={p} className="bg-[#0a0a0b] text-white">{p} pts</option>)}
                        </select>
                    </div>
                    {questions.length > 1 && (
                      <button 
                        onClick={() => removeQuestion(qIndex)}
                        className="h-8 px-3 rounded-lg text-[11px] font-black text-rose-500/60 hover:text-rose-500 hover:bg-rose-500/5 transition-all uppercase tracking-[0.1em] flex items-center gap-2 group/del w-fit pt-0 mt-4"
                      >
                        <Trash2 size={12} className="group-hover/del:scale-110 transition-transform" />
                        Delete Question
                      </button>
                    )}
                  </div>

                  {/* Right: Question & Options */}
                  <div className="flex-1 space-y-8">
                    <input
                      type="text"
                      placeholder="What is your question?"
                      value={q.text}
                      onChange={(e) => updateQuestion(qIndex, 'text', e.target.value)}
                      className="text-2xl font-black bg-transparent border-none outline-none w-full placeholder:text-white/20 tracking-tight text-white/90"
                    />
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {q.options.map((o, oIndex) => (
                        <div key={oIndex} className="relative">
                          <input
                            type="text"
                            placeholder={`Option ${oIndex + 1}`}
                            value={o.text}
                            onChange={(e) => {
                              const newQs = [...questions];
                              newQs[qIndex].options[oIndex].text = e.target.value;
                              setQuestions(newQs);
                            }}
                            className={`w-full bg-white/[0.02] border p-4 pr-12 outline-none transition-all font-bold text-sm rounded-lg
                              ${o.isCorrect ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-white/[0.05] focus:border-primary/40'}`}
                          />
                          <button
                            onClick={() => setCorrectOption(qIndex, oIndex)}
                            className={`absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center transition-all
                              ${o.isCorrect ? 'bg-emerald-500 text-white' : 'bg-white/5 text-white/20 hover:text-white/40'}`}
                          >
                            <CheckCircle2 size={14} />
                          </button>
                        </div>
                      ))}
                      {q.options.length < 4 && (
                        <button 
                          onClick={() => addOption(qIndex)}
                          className="h-14 border border-dashed border-white/[0.1] rounded-lg text-[10px] font-black uppercase text-text-secondary/80 hover:border-primary/60 hover:text-primary transition-all flex items-center justify-center gap-2"
                        >
                          <Plus size={14} className="opacity-80" />
                          Add Option
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          <button 
            onClick={addQuestion}
            className="w-full py-12 border border-dashed border-white/[0.1] rounded-xl text-[11px] font-black uppercase tracking-widest text-[#6d28d9] hover:bg-white/[0.01] hover:text-[#7c3aed] transition-all flex flex-col items-center justify-center gap-4 group"
          >
            <Plus size={24} className="text-primary-light group-hover:scale-110 transition-transform" />
            Add New Question
          </button>
        </div>
      </main>
    </div>
  );
}
