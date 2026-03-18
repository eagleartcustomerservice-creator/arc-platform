'use client';

import { useState } from 'react';

const PROPOSALS = [
  { id: 'ARC-47', title: 'Featured Artist of the Month: March 2026', proposer: 'Sarah Chen', category: 'Community', status: 'active', forPct: 67, againstPct: 28, abstainPct: 5, votes: 342, quorum: 500, timeLeft: '2 days' },
  { id: 'ARC-46', title: 'Increase Commission Board escrow period to 14 days', proposer: 'Marcus Webb', category: 'Platform', status: 'active', forPct: 82, againstPct: 14, abstainPct: 4, votes: 418, quorum: 500, timeLeft: '4 days' },
  { id: 'ARC-45', title: 'Allocate 50,000 ARCCoin to Spring Residency Program', proposer: 'Gallery Nouveau', category: 'Treasury', status: 'active', forPct: 55, againstPct: 38, abstainPct: 7, votes: 287, quorum: 500, timeLeft: '6 days' },
  { id: 'ARC-44', title: 'Add "Textile Art" category to Marketplace', proposer: 'Ana Petrova', category: 'Platform', status: 'passed', forPct: 91, againstPct: 7, abstainPct: 2, votes: 623, quorum: 500, timeLeft: '' },
  { id: 'ARC-43', title: 'Reduce minimum listing price to $50', proposer: 'David Park', category: 'Platform', status: 'rejected', forPct: 34, againstPct: 58, abstainPct: 8, votes: 547, quorum: 500, timeLeft: '' },
  { id: 'ARC-42', title: 'Community Moderator Elections Q1 2026', proposer: 'ARC DAO', category: 'Governance', status: 'passed', forPct: 88, againstPct: 9, abstainPct: 3, votes: 712, quorum: 500, timeLeft: '' },
];

const CAT_COLOR: Record<string, string> = { Community: 'text-purple-400 bg-purple-500/10', Platform: 'text-sky-400 bg-sky-500/10', Treasury: 'text-amber-400 bg-amber-500/10', Governance: 'text-emerald-400 bg-emerald-500/10' };
const STATUS_STYLE: Record<string, string> = { active: 'text-emerald-400 bg-emerald-500/10', passed: 'text-emerald-400 bg-emerald-500/10', rejected: 'text-red-400 bg-red-500/10' };
const TABS = ['Active Proposals', 'Passed', 'Rejected'] as const;

export default function GovernancePage() {
  const [tab, setTab] = useState<string>('Active Proposals');

  const filtered = PROPOSALS.filter((p) => {
    if (tab === 'Active Proposals') return p.status === 'active';
    if (tab === 'Passed') return p.status === 'passed';
    return p.status === 'rejected';
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">Governance</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Shape the future of ARC</p>
        </div>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">Create Proposal</button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'ARCCoin', value: '2,450' },
          { label: 'Voting Power', value: '2.4%' },
          { label: 'Voted On', value: '18' },
          { label: 'Delegated', value: 'No' },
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

      <div className="space-y-3">
        {filtered.map((p) => (
          <div key={p.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-mono text-arc-text-3">{p.id}</span>
              <span className={`px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${CAT_COLOR[p.category]}`}>{p.category}</span>
              <span className={`px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${STATUS_STYLE[p.status]} capitalize ${p.status === 'active' ? 'animate-pulse' : ''}`}>{p.status}</span>
              {p.timeLeft && <span className="text-[0.625rem] text-arc-text-3 ml-auto">{p.timeLeft} left</span>}
            </div>
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{p.title}</h3>
            <p className="text-xs text-arc-text-3 mb-3">Proposed by {p.proposer}</p>
            {/* Vote bar */}
            <div className="flex h-2 rounded-full overflow-hidden bg-arc-bg-3 mb-1.5">
              <div className="bg-emerald-400" style={{ width: `${p.forPct}%` }} />
              <div className="bg-red-400" style={{ width: `${p.againstPct}%` }} />
              <div className="bg-arc-text-3/30" style={{ width: `${p.abstainPct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[0.625rem] text-arc-text-3">
              <div className="flex gap-3">
                <span className="text-emerald-400">For {p.forPct}%</span>
                <span className="text-red-400">Against {p.againstPct}%</span>
                <span>Abstain {p.abstainPct}%</span>
              </div>
              <span>{p.votes}/{p.quorum} votes</span>
            </div>
            {p.status === 'active' && (
              <div className="flex gap-2 mt-3">
                <button className="flex-1 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-colors">Vote For</button>
                <button className="flex-1 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors">Vote Against</button>
                <button className="py-1.5 px-3 rounded-lg text-xs font-medium bg-arc-bg-3 text-arc-text-3 hover:bg-arc-bg-2 transition-colors">Abstain</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
