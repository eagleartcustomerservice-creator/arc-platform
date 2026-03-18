'use client';

import { useState } from 'react';
import { Reactions, type ReactionCount } from '../../../components/Reactions';

const ENTRY = {
  id: '2',
  author: 'James Liu',
  title: 'The problem with ultramarine',
  body: [
    'After six months of testing, I\'ve finally found a pigment supplier whose ultramarine doesn\'t shift under gallery lighting. The key was particle size distribution — finer particles scatter light differently, and most commercial ultramarines are ground too coarse for archival-grade work.',
    'I started by ordering samples from twelve different manufacturers across Europe and Japan. Each one was mixed to the same ratio with cold-pressed linseed oil and applied to identical primed linen swatches. The swatches were then exposed to 3000 lux halogen lighting for 200 hours — roughly equivalent to six months of gallery display.',
    'The results were dramatic. Three of the twelve showed noticeable shift toward violet within the first 50 hours. Another four held color but developed a chalky surface texture. Two performed well but the particle size was so fine that tinting strength suffered — you\'d need three times the pigment load to achieve the same depth.',
    'That left three viable candidates. After factoring in cost, consistency between batches, and the supplier\'s willingness to provide particle size documentation, I settled on Kremer\'s 45080. Their ultramarine has a median particle size of 2.3 μm with very tight distribution, and the color held perfectly across the full 200-hour test.',
    'For anyone doing similar testing, here are the parameters I tracked: initial L*a*b* values, 50-hour delta E, 100-hour delta E, 200-hour delta E, surface texture (visual inspection under raking light), and tinting strength (mix ratio to achieve target color against titanium white). Happy to share my full dataset with anyone interested.',
  ],
  tags: ['color theory', 'pigments', 'research', 'materials science'],
  views: 1204,
  comments: 45,
  bookmarks: 89,
  timestamp: '8h ago',
  reactions: [
    { type: 'brilliant', count: 34, reacted: false },
    { type: 'thought_provoking', count: 19, reacted: false },
    { type: 'masterwork', count: 7, reacted: false },
    { type: 'inspiring', count: 5, reacted: false },
  ] as ReactionCount[],
};

const COMMENTS = [
  { id: '1', author: 'Elena Vasquez', text: 'This is incredibly thorough research. I\'ve been fighting with the same issue for my platinum-palladium prints. Would love to see your dataset — especially the delta E measurements.', timestamp: '6h ago', likes: 12 },
  { id: '2', author: 'Ana Petrova', text: 'The particle size insight is fascinating. In encaustic work, I find that the wax medium actually protects the pigment from some light-induced shift, but I\'d never considered the mechanism at the particle level.', timestamp: '5h ago', likes: 8 },
  { id: '3', author: 'Dr. Sarah Mitchell', text: 'From an authentication standpoint, this kind of documentation is invaluable. Being able to match pigment to a specific supplier and batch opens up new possibilities for provenance verification.', timestamp: '4h ago', likes: 15 },
  { id: '4', author: 'Mira Okafor', text: 'I switched to Kremer\'s ultramarine last year based on a studio mate\'s recommendation but never did rigorous testing. This validates what I\'d been sensing intuitively. Shared this with my MFA cohort.', timestamp: '3h ago', likes: 6 },
  { id: '5', author: 'Marcus Webb', text: 'As a collector, this is exactly the kind of transparency I want from artists. Knowing the materials are chosen with this level of care directly impacts my confidence in long-term value.', timestamp: '2h ago', likes: 9 },
];

export default function JournalEntryPage() {
  const [comment, setComment] = useState('');

  return (
    <div className="space-y-4">
      {/* Back */}
      <a href="/journal" className="inline-flex items-center gap-1.5 text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" /></svg>
        Back to Journal
      </a>

      {/* Article */}
      <article className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-arc-gold-dim border border-arc-border-2 flex items-center justify-center">
            <span className="text-sm font-semibold text-arc-gold-1">{ENTRY.author.charAt(0)}</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-arc-text-1">{ENTRY.author}</p>
            <p className="text-[0.625rem] text-arc-text-3">{ENTRY.timestamp}</p>
          </div>
          <button className="ml-auto px-3 py-1 rounded-lg text-xs font-medium bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-2 transition-colors">Follow</button>
        </div>

        <h1 className="text-xl font-bold text-arc-text-1 mb-4">{ENTRY.title}</h1>

        {/* Image placeholders */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="h-40 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center col-span-2">
            <svg className="w-8 h-8 text-arc-text-3/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
          </div>
          {[1, 2].map((i) => (
            <div key={i} className="h-24 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
              <svg className="w-5 h-5 text-arc-text-3/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" /></svg>
            </div>
          ))}
        </div>

        <div className="space-y-3 mb-4">
          {ENTRY.body.map((p, i) => (
            <p key={i} className="text-sm text-arc-text-2 leading-relaxed">{p}</p>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 mb-4">
          {ENTRY.tags.map((tag) => (
            <span key={tag} className="px-2 py-0.5 rounded-full text-[0.5625rem] bg-arc-bg-3 text-arc-text-3">{tag}</span>
          ))}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-arc-border-1">
          <Reactions reactions={ENTRY.reactions} />
          <div className="flex items-center gap-3 text-[0.625rem] text-arc-text-3">
            <span>{ENTRY.views} views</span>
            <span>{ENTRY.comments} comments</span>
            <button className="flex items-center gap-1 hover:text-arc-gold-1 transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0z" /></svg>
              {ENTRY.bookmarks}
            </button>
          </div>
        </div>
      </article>

      {/* Comments */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Comments ({COMMENTS.length})</h2>

        {/* Compose */}
        <div className="flex gap-2 mb-4">
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add a comment..."
            className="flex-1 px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
          <button className="px-3 py-2 rounded-lg bg-arc-gold-1 text-arc-bg-1 text-sm font-medium hover:bg-arc-gold-2 transition-colors shrink-0">Post</button>
        </div>

        <div className="space-y-3">
          {COMMENTS.map((c) => (
            <div key={c.id} className="rounded-lg bg-arc-bg-2 p-3">
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-6 h-6 rounded-full bg-arc-gold-dim flex items-center justify-center">
                  <span className="text-[0.5rem] font-semibold text-arc-gold-1">{c.author.charAt(0)}</span>
                </div>
                <span className="text-xs font-medium text-arc-text-1">{c.author}</span>
                <span className="text-[0.5625rem] text-arc-text-3">{c.timestamp}</span>
              </div>
              <p className="text-xs text-arc-text-2 leading-relaxed mb-1.5">{c.text}</p>
              <div className="flex items-center gap-3 text-[0.5625rem] text-arc-text-3">
                <button className="hover:text-arc-gold-1 transition-colors">{c.likes} likes</button>
                <button className="hover:text-arc-text-1 transition-colors">Reply</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
