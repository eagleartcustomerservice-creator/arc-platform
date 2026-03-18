'use client';

import { useState } from 'react';

const COURSES = [
  { id: '1', title: 'Art Authentication Fundamentals', instructor: 'Dr. Sarah Mitchell', difficulty: 'Beginner', lessons: 12, duration: '4.5h', rating: 4.8, enrolled: 1240, progress: 0, category: 'Authentication' },
  { id: '2', title: 'Color Theory for Digital Reproduction', instructor: 'James Liu', difficulty: 'Intermediate', lessons: 8, duration: '3h', rating: 4.7, enrolled: 680, progress: 65, category: 'Techniques' },
  { id: '3', title: 'Collecting 101: Building Your First Portfolio', instructor: 'Elena Vasquez', difficulty: 'Beginner', lessons: 10, duration: '3.5h', rating: 4.9, enrolled: 2100, progress: 0, category: 'Collecting' },
  { id: '4', title: 'Advanced Printmaking Techniques', instructor: 'Mira Okafor', difficulty: 'Advanced', lessons: 15, duration: '6h', rating: 4.6, enrolled: 340, progress: 0, category: 'Techniques' },
  { id: '5', title: 'ARC Trust Protocol Deep Dive', instructor: 'Marcus Webb', difficulty: 'Intermediate', lessons: 6, duration: '2.5h', rating: 4.5, enrolled: 890, progress: 100, category: 'Authentication' },
  { id: '6', title: 'Art Business Essentials', instructor: 'Gallery Nouveau', difficulty: 'Beginner', lessons: 8, duration: '3h', rating: 4.4, enrolled: 1560, progress: 30, category: 'Business' },
  { id: '7', title: 'Photography: From Capture to Archive', instructor: 'Nina Park', difficulty: 'Intermediate', lessons: 11, duration: '4h', rating: 4.8, enrolled: 720, progress: 0, category: 'Techniques' },
  { id: '8', title: 'Understanding Art Markets', instructor: 'Robert Whitfield', difficulty: 'Advanced', lessons: 9, duration: '3.5h', rating: 4.3, enrolled: 450, progress: 0, category: 'Business' },
];

const CATEGORIES = ['All', 'Authentication', 'Collecting', 'Techniques', 'Business'] as const;
const DIFFICULTY_COLOR: Record<string, string> = {
  Beginner: 'text-emerald-400 bg-emerald-500/10',
  Intermediate: 'text-amber-400 bg-amber-500/10',
  Advanced: 'text-rose-400 bg-rose-500/10',
};

export default function AcademyPage() {
  const [cat, setCat] = useState<string>('All');
  const filtered = cat === 'All' ? COURSES : COURSES.filter((c) => c.category === cat);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">ARC Academy</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Learn from masters. Earn credentials.</p>
        </div>
      </div>

      {/* Your progress */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'Enrolled', value: '3' },
          { label: 'Completed', value: '1' },
          { label: 'Certificates', value: '1' },
          { label: 'Streak', value: '7d' },
        ].map((s) => (
          <div key={s.label} className="rounded-lg bg-arc-bg-2 border border-arc-border-1 px-3 py-2 text-center">
            <p className="text-sm font-semibold text-arc-text-1">{s.value}</p>
            <p className="text-[0.5rem] uppercase tracking-wider text-arc-text-3">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Certification Path */}
      <div className="rounded-xl border border-arc-gold-border bg-gradient-to-r from-arc-bg-2 to-arc-bg-3/50 p-4">
        <p className="text-[0.5625rem] uppercase tracking-wider text-arc-gold-1 mb-1">Certification Path</p>
        <h3 className="text-sm font-bold text-arc-text-1 mb-1">Authentication Specialist</h3>
        <p className="text-xs text-arc-text-3 mb-2">Complete 4 courses to earn your ARC Authentication Specialist credential.</p>
        <div className="w-full h-1.5 rounded-full bg-arc-bg-1 overflow-hidden">
          <div className="h-full rounded-full bg-arc-gold-1" style={{ width: '25%' }} />
        </div>
        <p className="text-[0.5625rem] text-arc-text-3 mt-1">1 of 4 courses completed</p>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {CATEGORIES.map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${cat === c ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'}`}>
            {c}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.map((course) => (
          <a key={course.id} href={`/academy/${course.id}`} className="block rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-border-2 transition-all group">
            <div className="flex gap-3">
              <div className="w-16 h-16 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" /></svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">{course.title}</h3>
                  <span className={`shrink-0 px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${DIFFICULTY_COLOR[course.difficulty]}`}>{course.difficulty}</span>
                </div>
                <p className="text-xs text-arc-text-3 mb-1.5">{course.instructor} &middot; {course.lessons} lessons &middot; {course.duration}</p>
                <div className="flex items-center gap-3 text-[0.625rem]">
                  <span className="text-arc-gold-1">{'★'.repeat(Math.floor(course.rating))}<span className="text-arc-text-3 ml-0.5">{course.rating}</span></span>
                  <span className="text-arc-text-3">{course.enrolled.toLocaleString()} enrolled</span>
                  {course.progress > 0 && course.progress < 100 && (
                    <div className="flex items-center gap-1.5 ml-auto">
                      <div className="w-16 h-1 rounded-full bg-arc-bg-3"><div className="h-full rounded-full bg-arc-gold-1" style={{ width: `${course.progress}%` }} /></div>
                      <span className="text-arc-gold-1">{course.progress}%</span>
                    </div>
                  )}
                  {course.progress === 100 && <span className="ml-auto text-emerald-400 text-[0.625rem] font-semibold">Completed</span>}
                </div>
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
