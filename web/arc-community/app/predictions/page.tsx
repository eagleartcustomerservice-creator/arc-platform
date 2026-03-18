'use client';

import { useState } from 'react';

const ACTIVE = [
  { id: '1', question: 'Which medium will see the highest price growth in Q2 2026?', options: [{ label: 'Photography', pct: 42 }, { label: 'Oil Painting', pct: 31 }, { label: 'Digital', pct: 18 }, { label: 'Sculpture', pct: 9 }], participants: 234, deadline: 'Apr 1', stake: 50 },
  { id: '2', question: 'Will ARC Tokyo exceed 2,000 attendees?', options: [{ label: 'Yes', pct: 74 }, { label: 'No', pct: 26 }], participants: 189, deadline: 'May 15', stake: 25 },
  { id: '3', question: 'Next artist to reach $100K in total ARC sales?', options: [{ label: 'Mira Okafor', pct: 38 }, { label: 'Marco Silva', pct: 29 }, { label: 'Elena Vasquez', pct: 22 }, { label: 'James Liu', pct: 11 }], participants: 156, deadline: 'Jun 1', stake: 100 },
  { id: '4', question: 'Will the ARC Academy reach 10,000 enrollments by Q3?', options: [{ label: 'Yes', pct: 61 }, { label: 'No', pct: 39 }], participants: 98, deadline: 'Jul 1', stake: 30 },
];

const RESOLVED = [
  { id: '5', question: 'Most popular challenge category in Feb 2026?', winner: 'Photography', correct: true, repChange: '+15' },
  { id: '6', question: 'Will featured collection upvotes exceed 300?', winner: 'Yes', correct: true, repChange: '+25' },
  { id: '7', question: 'Artist with most critique circle reviews in Q4 2025?', winner: 'Kwame Asante', correct: false, repChange: '-10' },
  { id: '8', question: 'Will new marketplace listing volume increase 20% MoM?', winner: 'No', correct: true, repChange: '+20' },
];

const TABS = ['Active', 'Resolved', 'My Predictions'] as const;
const OPTION_COLORS = ['bg-arc-gold-1', 'bg-sky-400', 'bg-purple-400', 'bg-emerald-400'];

export default function PredictionsPage() {
  const [tab, setTab] = useState<string>('Active');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-arc-text-1">Predictions</h1>
        <p className="text-xs text-arc-text-3 mt-0.5">Put your art market knowledge to the test</p>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'Predictions', value: '12' },
          { label: 'Accuracy', value: '75%' },
          { label: 'Streak', value: '3' },
          { label: 'Rank', value: '#18' },
        ].map((s) => (
          <div key={s.label} className="rounded-lg bg-arc-bg-2 border border-arc-border-1 px-3 py-2 text-center">
            <p className="text-sm font-semibold text-arc-text-1">{s.value}</p>
            <p className="text-[0.5rem] uppercase tracking-wider text-arc-text-3">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-1">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Active' || tab === 'My Predictions' ? (
        <div className="space-y-3">
          {ACTIVE.map((pred) => (
            <div key={pred.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">{pred.question}</h3>
              <div className="space-y-1.5 mb-3">
                {pred.options.map((opt, i) => (
                  <button key={opt.label} className="w-full flex items-center gap-2 group">
                    <div className="flex-1 h-7 rounded-lg bg-arc-bg-2 overflow-hidden relative">
                      <div className={`absolute inset-y-0 left-0 ${OPTION_COLORS[i]} opacity-20`} style={{ width: `${opt.pct}%` }} />
                      <div className="relative flex items-center justify-between px-3 h-full">
                        <span className="text-xs text-arc-text-2 group-hover:text-arc-text-1 transition-colors">{opt.label}</span>
                        <span className="text-xs font-mono text-arc-text-3">{opt.pct}%</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[0.625rem] text-arc-text-3">
                <span>{pred.participants} participants</span>
                <span>Resolves {pred.deadline}</span>
                <span className="text-arc-gold-1">{pred.stake} REP stake</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {RESOLVED.map((r) => (
            <div key={r.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-arc-text-1 truncate">{r.question}</p>
                <p className="text-xs text-arc-text-3">Winner: <span className="text-arc-gold-1 font-medium">{r.winner}</span></p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {r.correct ? (
                  <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" /></svg>
                ) : (
                  <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                )}
                <span className={`text-xs font-mono font-semibold ${r.correct ? 'text-emerald-400' : 'text-red-400'}`}>{r.repChange}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
