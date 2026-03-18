'use client';

import { useState } from 'react';
import { ReactionSummary, type ReactionCount } from '../../components/Reactions';

interface JournalEntry {
  id: string;
  author: string;
  title: string;
  preview: string;
  tags: string[];
  views: number;
  comments: number;
  bookmarks: number;
  timestamp: string;
  reactions: ReactionCount[];
}

const ENTRIES: JournalEntry[] = [
  { id: '1', author: 'Mira Okafor', title: 'Week 3: Large-scale canvas preparation', preview: 'Working with raw linen requires a different approach to sizing. Today I tested rabbit skin glue vs PVA and the results were dramatic. The linen responded completely differently to each...', tags: ['oil painting', 'process', 'materials'], views: 342, comments: 18, bookmarks: 24, timestamp: '4h ago', reactions: [{ type: 'masterwork', count: 12, reacted: false }, { type: 'inspiring', count: 28, reacted: true }, { type: 'brilliant', count: 8, reacted: false }] },
  { id: '2', author: 'James Liu', title: 'The problem with ultramarine', preview: 'After six months of testing, I\'ve finally found a pigment supplier whose ultramarine doesn\'t shift under gallery lighting. The key was particle size distribution...', tags: ['color theory', 'pigments', 'research'], views: 1204, comments: 45, bookmarks: 89, timestamp: '8h ago', reactions: [{ type: 'brilliant', count: 34, reacted: false }, { type: 'thought_provoking', count: 19, reacted: false }, { type: 'masterwork', count: 7, reacted: false }] },
  { id: '3', author: 'Ana Petrova', title: 'Studio visit: Behind the layering technique', preview: 'Each layer needs 48 hours minimum cure time before the next application. I\'ve been experimenting with adding cold wax medium to speed this up while maintaining the luminosity...', tags: ['technique', 'encaustic', 'process'], views: 567, comments: 23, bookmarks: 31, timestamp: '1d ago', reactions: [{ type: 'inspiring', count: 22, reacted: false }, { type: 'masterwork', count: 15, reacted: true }] },
  { id: '4', author: 'Kwame Asante', title: 'Day 14: Color study breakthrough', preview: 'Something clicked today. The relationship between the Cadmium Yellow and Phthalo Blue I\'ve been fighting with finally resolved when I introduced a thin veil of Transparent Red Oxide...', tags: ['color theory', 'daily practice'], views: 289, comments: 12, bookmarks: 18, timestamp: '1d ago', reactions: [{ type: 'inspiring', count: 14, reacted: false }, { type: 'brilliant', count: 9, reacted: false }] },
  { id: '5', author: 'Elena Vasquez', title: 'Scanning archival negatives: A workflow', preview: 'Digitizing 4x5 negatives for the ARC platform requires very specific scanner settings. I\'ve been refining my workflow over the past month and here\'s what works...', tags: ['photography', 'digital workflow', 'archival'], views: 892, comments: 34, bookmarks: 67, timestamp: '2d ago', reactions: [{ type: 'brilliant', count: 41, reacted: false }, { type: 'thought_provoking', count: 12, reacted: false }] },
  { id: '6', author: 'David Park', title: 'Commission diary: Corporate lobby piece (Part 3)', preview: 'Client review went well. They loved the direction but asked for subtle adjustments to the warm tones — apparently the CEO prefers cooler palettes. Navigating client taste vs artistic vision...', tags: ['commissions', 'business', 'process'], views: 456, comments: 27, bookmarks: 15, timestamp: '3d ago', reactions: [{ type: 'thought_provoking', count: 18, reacted: false }, { type: 'inspiring', count: 7, reacted: false }] },
];

const TABS = ['Following', 'Trending', 'Latest'] as const;

export default function JournalPage() {
  const [tab, setTab] = useState<string>('Trending');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">Studio Journal</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Process documentation from artists you follow</p>
        </div>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
          Start Journal
        </button>
      </div>

      <div className="flex gap-1">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {ENTRIES.map((entry) => (
          <a key={entry.id} href={`/journal/${entry.id}`} className="block rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-border-2 transition-all group">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-7 h-7 rounded-full bg-arc-gold-dim border border-arc-border-2 flex items-center justify-center">
                <span className="text-[0.625rem] font-semibold text-arc-gold-1">{entry.author.charAt(0)}</span>
              </div>
              <span className="text-xs font-medium text-arc-text-2">{entry.author}</span>
              <span className="text-[0.625rem] text-arc-text-3">{entry.timestamp}</span>
            </div>
            <h3 className="text-[0.875rem] font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-1.5">{entry.title}</h3>
            {/* Image placeholders */}
            <div className="flex gap-2 mb-2">
              <div className="h-20 flex-1 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
                <svg className="w-6 h-6 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
              </div>
              <div className="h-20 w-20 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
              </div>
            </div>
            <p className="text-xs text-arc-text-3 line-clamp-2 mb-2">{entry.preview}</p>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {entry.tags.map((tag) => (
                <span key={tag} className="px-2 py-0.5 rounded-full text-[0.5625rem] bg-arc-bg-3 text-arc-text-3">{tag}</span>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <ReactionSummary reactions={entry.reactions} />
              <div className="flex items-center gap-3 text-[0.625rem] text-arc-text-3">
                <span>{entry.views} views</span>
                <span>{entry.comments} comments</span>
                <span>{entry.bookmarks} saved</span>
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
