'use client';

import { useState } from 'react';

interface Submission {
  id: string;
  title: string;
  artist: string;
  medium: string;
  submitted: string;
  categories: string[];
  status: 'awaiting' | 'in_review' | 'complete';
  reviewsDone: number;
  reviewsTotal: number;
  score?: number;
}

const SUBMISSIONS: Submission[] = [
  { id: '1', title: 'Chromatic Study No. 7', artist: 'Mira Okafor', medium: 'Oil on linen', submitted: '2d ago', categories: ['Composition', 'Color', 'Technique'], status: 'in_review', reviewsDone: 3, reviewsTotal: 5, score: 8.4 },
  { id: '2', title: 'Fractured Light', artist: 'Kwame Asante', medium: 'Mixed media on panel', submitted: '3d ago', categories: ['Concept', 'Originality'], status: 'awaiting', reviewsDone: 1, reviewsTotal: 5 },
  { id: '3', title: 'Nocturne in Silver', artist: 'James Liu', medium: 'Watercolor on Arches', submitted: '4d ago', categories: ['Technique', 'Color', 'Composition'], status: 'complete', reviewsDone: 5, reviewsTotal: 5, score: 9.1 },
  { id: '4', title: 'Urban Palimpsest', artist: 'Elena Vasquez', medium: 'Silver gelatin print', submitted: '5d ago', categories: ['Concept', 'Technique'], status: 'complete', reviewsDone: 5, reviewsTotal: 5, score: 7.8 },
  { id: '5', title: 'Woven Memory', artist: 'Ana Petrova', medium: 'Encaustic on birch', submitted: '1d ago', categories: ['Technique', 'Originality', 'Concept'], status: 'awaiting', reviewsDone: 0, reviewsTotal: 5 },
  { id: '6', title: 'Digital Drift #4', artist: 'David Park', medium: 'Archival pigment print', submitted: '6d ago', categories: ['Composition', 'Color'], status: 'in_review', reviewsDone: 4, reviewsTotal: 5, score: 8.0 },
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

const TABS = ['Open for Review', 'My Submissions', 'My Reviews', 'Completed'] as const;

export default function CritiquesPage() {
  const [tab, setTab] = useState<string>('Open for Review');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">Critique Circles</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Structured peer review for serious artists</p>
        </div>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
          Submit for Critique
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'Given', value: '14' },
          { label: 'Received', value: '8' },
          { label: 'Avg Score', value: '8.6' },
          { label: 'Reviewer Rep', value: '92' },
        ].map((s) => (
          <div key={s.label} className="rounded-lg bg-arc-bg-2 border border-arc-border-1 px-3 py-2 text-center">
            <p className="text-sm font-semibold text-arc-text-1">{s.value}</p>
            <p className="text-[0.5rem] uppercase tracking-wider text-arc-text-3">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {SUBMISSIONS.map((sub) => (
          <a key={sub.id} href={`/critiques/${sub.id}`} className="block rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-border-2 transition-all group">
            <div className="flex gap-4">
              <div className="w-16 h-16 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">{sub.title}</h3>
                  <span className={`shrink-0 px-1.5 py-0.5 rounded-full text-[0.5rem] font-semibold ${STATUS_STYLE[sub.status]}`}>{STATUS_LABEL[sub.status]}</span>
                </div>
                <p className="text-xs text-arc-text-3 mb-2">{sub.artist} &middot; {sub.medium} &middot; {sub.submitted}</p>
                <div className="flex items-center gap-3">
                  <div className="flex gap-1">
                    {sub.categories.map((c) => (
                      <span key={c} className="px-1.5 py-0.5 rounded text-[0.5rem] bg-arc-bg-3 text-arc-text-3">{c}</span>
                    ))}
                  </div>
                  <span className="text-[0.625rem] text-arc-text-3 ml-auto">{sub.reviewsDone}/{sub.reviewsTotal} reviews</span>
                  {sub.score && <span className="text-xs font-semibold text-arc-gold-1">{sub.score}/10</span>}
                </div>
              </div>
            </div>
          </a>
        ))}
      </div>

      {/* How it works */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
        <p className="text-xs font-semibold text-arc-text-1 mb-3">How it works</p>
        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            { step: '1', title: 'Submit', desc: 'Upload your work with context' },
            { step: '2', title: 'Get Matched', desc: 'Paired with 5 peer reviewers' },
            { step: '3', title: 'Receive Feedback', desc: 'Scored reviews across dimensions' },
          ].map((s) => (
            <div key={s.step}>
              <div className="w-8 h-8 rounded-full bg-arc-gold-dim text-arc-gold-1 text-sm font-bold flex items-center justify-center mx-auto mb-1.5">{s.step}</div>
              <p className="text-xs font-medium text-arc-text-1">{s.title}</p>
              <p className="text-[0.625rem] text-arc-text-3">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
