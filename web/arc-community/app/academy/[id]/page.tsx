'use client';

import { useState } from 'react';

const COURSE = {
  id: '2',
  title: 'Color Theory for Digital Reproduction',
  instructor: 'James Liu',
  instructorBio: 'Master printmaker and color scientist. 15 years of experience in fine art reproduction and digital color management.',
  difficulty: 'Intermediate',
  duration: '3h total',
  rating: 4.7,
  enrolled: 680,
  reviews: 124,
  progress: 65,
  category: 'Techniques',
  description: 'A comprehensive course covering the science and practice of accurate color reproduction across digital media. From understanding color spaces and gamut mapping to practical ICC profiling workflows, this course bridges the gap between artistic intention and technical execution.',
  prerequisites: ['Basic understanding of color mixing', 'Access to a calibrated monitor (recommended)'],
  outcomes: ['Master ICC profile creation and editing', 'Understand color space conversions', 'Build custom gamut mapping strategies', 'Implement soft-proofing workflows'],
};

const LESSONS = [
  { id: '1', title: 'Introduction to Color Spaces', duration: '18 min', status: 'completed' as const },
  { id: '2', title: 'sRGB, Adobe RGB, and ProPhoto RGB', duration: '22 min', status: 'completed' as const },
  { id: '3', title: 'Understanding Gamut Limitations', duration: '25 min', status: 'completed' as const },
  { id: '4', title: 'ICC Profiles: Theory and Practice', duration: '20 min', status: 'completed' as const },
  { id: '5', title: 'Building Custom ICC Profiles', duration: '28 min', status: 'in_progress' as const },
  { id: '6', title: 'Soft-Proofing Workflows', duration: '22 min', status: 'locked' as const },
  { id: '7', title: 'Rendering Intents Deep Dive', duration: '18 min', status: 'locked' as const },
  { id: '8', title: 'Final Project: End-to-End Color Pipeline', duration: '30 min', status: 'locked' as const },
];

const REVIEWS_DATA = [
  { id: '1', author: 'Elena Vasquez', rating: 5, text: 'Finally someone explains color management in a way that makes sense for artists, not engineers. The ICC profiling module alone was worth the enrollment.', date: '1w ago' },
  { id: '2', author: 'David Park', rating: 4, text: 'Excellent content. The soft-proofing workflow has already saved me hours of trial-and-error in my printing process. Would love a follow-up on paper-specific profiles.', date: '2w ago' },
  { id: '3', author: 'Mira Okafor', rating: 5, text: 'James is an incredible teacher. Complex concepts made accessible without dumbing anything down. The practical exercises are invaluable.', date: '3w ago' },
];

const DIFFICULTY_COLOR: Record<string, string> = {
  Beginner: 'text-emerald-400 bg-emerald-500/10',
  Intermediate: 'text-amber-400 bg-amber-500/10',
  Advanced: 'text-rose-400 bg-rose-500/10',
};

const STATUS_ICON: Record<string, React.ReactNode> = {
  completed: <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
  in_progress: <svg className="w-4 h-4 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15.91 11.672a.375.375 0 010 .656l-5.603 3.113a.375.375 0 01-.557-.328V8.887c0-.286.307-.466.557-.327l5.603 3.112z" /></svg>,
  locked: <svg className="w-4 h-4 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" /></svg>,
};

export default function CourseDetailPage() {
  const [showReviews, setShowReviews] = useState(false);
  const completedCount = LESSONS.filter((l) => l.status === 'completed').length;

  return (
    <div className="space-y-4">
      <a href="/academy" className="inline-flex items-center gap-1.5 text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" /></svg>
        Back to Academy
      </a>

      {/* Course Header */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5">
        <div className="flex items-center gap-2 mb-2">
          <span className={`px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${DIFFICULTY_COLOR[COURSE.difficulty]}`}>{COURSE.difficulty}</span>
          <span className="text-[0.625rem] text-arc-text-3">{COURSE.category}</span>
        </div>
        <h1 className="text-xl font-bold text-arc-text-1 mb-1">{COURSE.title}</h1>
        <p className="text-sm text-arc-text-3 mb-3">by <span className="text-arc-text-1 font-medium">{COURSE.instructor}</span></p>
        <p className="text-sm text-arc-text-2 leading-relaxed mb-4">{COURSE.description}</p>

        <div className="flex items-center gap-4 text-[0.625rem] text-arc-text-3 mb-3">
          <span className="text-arc-gold-1">{'★'.repeat(Math.floor(COURSE.rating))} <span className="text-arc-text-3">{COURSE.rating}</span></span>
          <span>{COURSE.enrolled.toLocaleString()} enrolled</span>
          <span>{COURSE.reviews} reviews</span>
          <span>{COURSE.duration}</span>
        </div>

        {COURSE.progress > 0 && (
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-arc-bg-3">
              <div className="h-full rounded-full bg-arc-gold-1 transition-all" style={{ width: `${COURSE.progress}%` }} />
            </div>
            <span className="text-xs font-semibold text-arc-gold-1">{COURSE.progress}%</span>
          </div>
        )}
      </div>

      {/* Instructor */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-arc-gold-dim flex items-center justify-center">
          <span className="text-sm font-semibold text-arc-gold-1">{COURSE.instructor.charAt(0)}</span>
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-arc-text-1">{COURSE.instructor}</p>
          <p className="text-xs text-arc-text-3">{COURSE.instructorBio}</p>
        </div>
      </div>

      {/* What you'll learn + Prerequisites */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <p className="text-[0.6875rem] font-semibold text-arc-text-1 mb-2">What you'll learn</p>
          <ul className="space-y-1.5">
            {COURSE.outcomes.map((o) => (
              <li key={o} className="flex items-start gap-2 text-xs text-arc-text-2">
                <svg className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
                {o}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <p className="text-[0.6875rem] font-semibold text-arc-text-1 mb-2">Prerequisites</p>
          <ul className="space-y-1.5">
            {COURSE.prerequisites.map((p) => (
              <li key={p} className="flex items-start gap-2 text-xs text-arc-text-3">
                <span className="text-arc-text-3/50 shrink-0">-</span>
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Lessons */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-arc-text-1">Lessons ({LESSONS.length})</h2>
          <span className="text-[0.625rem] text-arc-text-3">{completedCount}/{LESSONS.length} completed</span>
        </div>
        <div className="divide-y divide-arc-border-1">
          {LESSONS.map((lesson, i) => (
            <div key={lesson.id} className={`px-4 py-3 flex items-center gap-3 ${lesson.status === 'locked' ? 'opacity-50' : 'hover:bg-arc-bg-2/50 cursor-pointer'} transition-colors`}>
              {STATUS_ICON[lesson.status]}
              <div className="flex-1 min-w-0">
                <p className={`text-sm ${lesson.status === 'locked' ? 'text-arc-text-3' : 'text-arc-text-1'}`}><span className="text-arc-text-3 mr-2">{i + 1}.</span>{lesson.title}</p>
              </div>
              <span className="text-[0.625rem] text-arc-text-3">{lesson.duration}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Reviews */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
        <button onClick={() => setShowReviews(!showReviews)} className="w-full flex items-center justify-between">
          <h2 className="text-sm font-semibold text-arc-text-1">Student Reviews ({COURSE.reviews})</h2>
          <svg className={`w-4 h-4 text-arc-text-3 transition-transform ${showReviews ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" /></svg>
        </button>
        {showReviews && (
          <div className="mt-3 space-y-3">
            {REVIEWS_DATA.map((r) => (
              <div key={r.id} className="rounded-lg bg-arc-bg-2 p-3">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-medium text-arc-text-1">{r.author}</span>
                  <span className="text-[0.625rem] text-arc-gold-1">{'★'.repeat(r.rating)}</span>
                  <span className="text-[0.5625rem] text-arc-text-3 ml-auto">{r.date}</span>
                </div>
                <p className="text-xs text-arc-text-2 leading-relaxed">{r.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Continue CTA */}
      <div className="rounded-xl border border-arc-gold-border bg-gradient-to-r from-arc-bg-2 to-arc-bg-3/50 p-4 text-center">
        <p className="text-sm font-semibold text-arc-text-1 mb-1">Continue where you left off</p>
        <p className="text-xs text-arc-text-3 mb-3">Lesson 5: Building Custom ICC Profiles</p>
        <button className="px-5 py-2 rounded-lg bg-arc-gold-1 text-arc-bg-1 text-sm font-medium hover:bg-arc-gold-2 transition-colors">Resume Lesson</button>
      </div>
    </div>
  );
}
