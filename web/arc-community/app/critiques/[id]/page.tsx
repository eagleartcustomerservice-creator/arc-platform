'use client';

import { useState } from 'react';

const SUBMISSION = {
  id: '1',
  title: 'Chromatic Study No. 7',
  artist: 'Mira Okafor',
  medium: 'Oil on linen',
  dimensions: '48 × 36 in',
  year: '2026',
  submitted: '2d ago',
  statement: 'This piece explores the tension between warm cadmium tones and cool cerulean passages. I\'ve been working through a series of chromatic studies that push the boundaries of color field abstraction while maintaining a connection to observed landscape light. The linen substrate was left partially exposed to create a dialogue between raw material and applied pigment.',
  categories: ['Composition', 'Color', 'Technique'],
  status: 'in_review' as const,
  reviewsDone: 3,
  reviewsTotal: 5,
  avgScore: 8.4,
};

interface Review {
  id: string;
  reviewer: string;
  date: string;
  scores: { category: string; score: number }[];
  strengths: string;
  areas: string;
  overall: string;
}

const REVIEWS: Review[] = [
  {
    id: '1', reviewer: 'James Liu', date: '1d ago',
    scores: [{ category: 'Composition', score: 9 }, { category: 'Color', score: 8 }, { category: 'Technique', score: 9 }],
    strengths: 'Exceptional color sensitivity. The warm-to-cool transitions are handled with sophistication that belies the apparent simplicity of the palette. The decision to leave raw linen exposed creates genuine spatial tension.',
    areas: 'The lower-right quadrant feels slightly unresolved compared to the commanding upper passages. Consider whether this area needs more density or is intentionally breathing.',
    overall: 'A mature work that demonstrates deep understanding of color relationships. The restrained palette is a strength, not a limitation.',
  },
  {
    id: '2', reviewer: 'Ana Petrova', date: '1d ago',
    scores: [{ category: 'Composition', score: 8 }, { category: 'Color', score: 9 }, { category: 'Technique', score: 8 }],
    strengths: 'The material dialogue between painted surface and raw linen is beautifully handled. There\'s a confidence in the brushwork that communicates clear intention.',
    areas: 'The artist\'s statement references landscape light, but this connection could be made more explicit through subtle atmospheric shifts. The piece currently reads as fully abstract.',
    overall: 'Strong work with clear artistic voice. The color choices are distinctive and memorable.',
  },
  {
    id: '3', reviewer: 'Dr. Sarah Mitchell', date: '6h ago',
    scores: [{ category: 'Composition', score: 8 }, { category: 'Color', score: 9 }, { category: 'Technique', score: 8 }],
    strengths: 'From a material science perspective, the pigment application is precise. The layering suggests an understanding of paint film behavior that many artists overlook.',
    areas: 'Document your pigment choices and application methods more thoroughly — this level of craft deserves archival-quality process documentation.',
    overall: 'Technically accomplished with genuine emotional resonance. The material choices support the conceptual framework well.',
  },
];

const STATUS_STYLE: Record<string, string> = {
  awaiting: 'text-amber-400 bg-amber-500/10',
  in_review: 'text-sky-400 bg-sky-500/10',
  complete: 'text-emerald-400 bg-emerald-500/10',
};
const STATUS_LABEL: Record<string, string> = {
  awaiting: 'Awaiting Reviewers',
  in_review: 'In Review',
  complete: 'Complete',
};

export default function CritiqueDetailPage() {
  const [expandedReview, setExpandedReview] = useState<string | null>('1');

  return (
    <div className="space-y-4">
      <a href="/critiques" className="inline-flex items-center gap-1.5 text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" /></svg>
        Back to Critiques
      </a>

      {/* Submission */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5">
        <div className="flex gap-4">
          {/* Artwork placeholder */}
          <div className="w-48 h-48 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center shrink-0">
            <svg className="w-12 h-12 text-arc-text-3/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-lg font-bold text-arc-text-1">{SUBMISSION.title}</h1>
              <span className={`px-1.5 py-0.5 rounded-full text-[0.5rem] font-semibold ${STATUS_STYLE[SUBMISSION.status]}`}>{STATUS_LABEL[SUBMISSION.status]}</span>
            </div>
            <p className="text-sm text-arc-text-2 mb-2">{SUBMISSION.artist}</p>
            <div className="flex gap-4 text-xs text-arc-text-3 mb-3">
              <span>{SUBMISSION.medium}</span>
              <span>{SUBMISSION.dimensions}</span>
              <span>{SUBMISSION.year}</span>
            </div>
            <div className="flex gap-1.5 mb-3">
              {SUBMISSION.categories.map((c) => (
                <span key={c} className="px-2 py-0.5 rounded text-[0.5625rem] bg-arc-bg-3 text-arc-text-3">{c}</span>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-20 h-1.5 rounded-full bg-arc-bg-3">
                  <div className="h-full rounded-full bg-arc-gold-1" style={{ width: `${(SUBMISSION.reviewsDone / SUBMISSION.reviewsTotal) * 100}%` }} />
                </div>
                <span className="text-[0.625rem] text-arc-text-3">{SUBMISSION.reviewsDone}/{SUBMISSION.reviewsTotal} reviews</span>
              </div>
              {SUBMISSION.avgScore && <span className="text-sm font-bold text-arc-gold-1">{SUBMISSION.avgScore}/10</span>}
            </div>
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-arc-border-1">
          <p className="text-[0.6875rem] font-medium text-arc-text-1 mb-1">Artist Statement</p>
          <p className="text-xs text-arc-text-3 leading-relaxed">{SUBMISSION.statement}</p>
        </div>
      </div>

      {/* Score Summary */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Score Summary</h2>
        <div className="space-y-2">
          {SUBMISSION.categories.map((cat) => {
            const scores = REVIEWS.map((r) => r.scores.find((s) => s.category === cat)?.score ?? 0);
            const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
            return (
              <div key={cat} className="flex items-center gap-3">
                <span className="text-xs text-arc-text-3 w-24">{cat}</span>
                <div className="flex-1 h-2 rounded-full bg-arc-bg-3">
                  <div className="h-full rounded-full bg-arc-gold-1 transition-all" style={{ width: `${avg * 10}%` }} />
                </div>
                <span className="text-xs font-semibold text-arc-text-1 w-8 text-right">{avg.toFixed(1)}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Reviews */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-arc-text-1">Reviews ({REVIEWS.length})</h2>
        {REVIEWS.map((review) => {
          const expanded = expandedReview === review.id;
          const avg = review.scores.reduce((a, b) => a + b.score, 0) / review.scores.length;
          return (
            <div key={review.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
              <button onClick={() => setExpandedReview(expanded ? null : review.id)} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-arc-bg-2/50 transition-colors">
                <div className="w-8 h-8 rounded-full bg-arc-gold-dim flex items-center justify-center">
                  <span className="text-[0.625rem] font-semibold text-arc-gold-1">{review.reviewer.charAt(0)}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-arc-text-1">{review.reviewer}</p>
                  <p className="text-[0.5625rem] text-arc-text-3">{review.date}</p>
                </div>
                <span className="text-sm font-bold text-arc-gold-1">{avg.toFixed(1)}</span>
                <svg className={`w-4 h-4 text-arc-text-3 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" /></svg>
              </button>
              {expanded && (
                <div className="px-4 pb-4 space-y-3">
                  <div className="flex gap-3">
                    {review.scores.map((s) => (
                      <div key={s.category} className="rounded-lg bg-arc-bg-2 px-3 py-1.5 text-center">
                        <p className="text-xs font-semibold text-arc-text-1">{s.score}/10</p>
                        <p className="text-[0.5rem] text-arc-text-3">{s.category}</p>
                      </div>
                    ))}
                  </div>
                  <div>
                    <p className="text-[0.6875rem] font-medium text-emerald-400 mb-1">Strengths</p>
                    <p className="text-xs text-arc-text-2 leading-relaxed">{review.strengths}</p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] font-medium text-amber-400 mb-1">Areas for Growth</p>
                    <p className="text-xs text-arc-text-2 leading-relaxed">{review.areas}</p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] font-medium text-arc-text-1 mb-1">Overall</p>
                    <p className="text-xs text-arc-text-2 leading-relaxed">{review.overall}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Write Review CTA */}
      <div className="rounded-xl border border-arc-gold-border bg-gradient-to-r from-arc-bg-2 to-arc-bg-3/50 p-4 text-center">
        <p className="text-sm font-semibold text-arc-text-1 mb-1">This piece needs 2 more reviews</p>
        <p className="text-xs text-arc-text-3 mb-3">Earn reviewer reputation by providing thoughtful feedback</p>
        <button className="px-5 py-2 rounded-lg bg-arc-gold-1 text-arc-bg-1 text-sm font-medium hover:bg-arc-gold-2 transition-colors">Write a Review</button>
      </div>
    </div>
  );
}
