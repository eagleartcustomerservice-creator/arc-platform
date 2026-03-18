'use client';

import { useState } from 'react';
import type { ForumCategory } from '../lib/types';
import { CATEGORY_LABELS, CATEGORY_DOT_COLORS } from '../lib/types';
import { useThreads } from '../hooks/useThreads';
import { PostCard } from '../components/PostCard';
import { ComposePost } from '../components/ComposePost';

const CATEGORIES: ForumCategory[] = ['market', 'artist_spotlight', 'collecting', 'technical', 'platform_news', 'general'];

type SortMode = 'hot' | 'new' | 'top';

export default function HomePage() {
  const [activeCategory, setActiveCategory] = useState<ForumCategory | undefined>();
  const [sortMode, setSortMode] = useState<SortMode>('hot');
  const [composing, setComposing] = useState(false);

  const { threads, isLoading, createThread } = useThreads({
    category: activeCategory,
  });

  const sorted = [...threads].sort((a, b) => {
    if (sortMode === 'new') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (sortMode === 'top') return b.vote_count - a.vote_count;
    // hot: combination of recency + votes
    const ageA = (Date.now() - new Date(a.created_at).getTime()) / 3_600_000;
    const ageB = (Date.now() - new Date(b.created_at).getTime()) / 3_600_000;
    return (b.vote_count + b.reply_count) / (ageB + 2) - (a.vote_count + a.reply_count) / (ageA + 2);
  });

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Create post bar */}
      {!composing && (
        <button
          onClick={() => setComposing(true)}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2 transition-colors text-left"
        >
          <div className="w-8 h-8 rounded-full bg-arc-bg-3 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
          </div>
          <span className="flex-1 text-sm text-arc-text-3">Create a post...</span>
          <span className="px-3 py-1 rounded-full bg-arc-bg-3 text-xs font-medium text-arc-text-2">Post</span>
        </button>
      )}

      {composing && (
        <ComposePost
          onSubmit={async (cat, title, body, isQ) => {
            const ok = await createThread(cat, title, body, isQ);
            if (ok) setComposing(false);
            return ok;
          }}
          onCancel={() => setComposing(false)}
          defaultCategory={activeCategory}
        />
      )}

      {/* Category pills + sort tabs */}
      <div className="flex flex-col gap-3">
        {/* Category filter pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
          <button
            onClick={() => setActiveCategory(undefined)}
            className={[
              'px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors',
              !activeCategory
                ? 'bg-arc-gold-1 text-arc-bg-1'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            All
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setActiveCategory(activeCategory === c ? undefined : c)}
              className={[
                'flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors',
                activeCategory === c
                  ? 'bg-arc-gold-1 text-arc-bg-1'
                  : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3',
              ].join(' ')}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${CATEGORY_DOT_COLORS[c]}`} />
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>

        {/* Sort tabs */}
        <div className="flex items-center gap-1 bg-arc-bg-1 rounded-lg border border-arc-border-1 p-1 w-fit">
          {(['hot', 'new', 'top'] as SortMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setSortMode(mode)}
              className={[
                'px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors',
                sortMode === mode
                  ? 'bg-arc-bg-3 text-arc-text-1'
                  : 'text-arc-text-3 hover:text-arc-text-2',
              ].join(' ')}
            >
              {mode === 'hot' && (
                <span className="inline-flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.048 8.287 8.287 0 009 9.6a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" />
                  </svg>
                  Hot
                </span>
              )}
              {mode === 'new' && (
                <span className="inline-flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  New
                </span>
              )}
              {mode === 'top' && (
                <span className="inline-flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5L7.5 3m0 0L12 7.5M7.5 3v13.5m13.5-4.5L16.5 16.5m0 0L12 12m4.5 4.5V4.5" />
                  </svg>
                  Top
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Thread list */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
              <div className="flex gap-3">
                <div className="w-10 space-y-2">
                  <div className="h-4 bg-arc-bg-3 rounded" />
                  <div className="h-4 bg-arc-bg-3 rounded" />
                </div>
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-arc-bg-3 rounded w-1/3" />
                  <div className="h-4 bg-arc-bg-3 rounded w-3/4" />
                  <div className="h-3 bg-arc-bg-3 rounded w-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-arc-bg-2 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-arc-text-1 mb-1">No discussions yet</h3>
          <p className="text-xs text-arc-text-3 mb-4">Be the first to start a conversation.</p>
          <button
            onClick={() => setComposing(true)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors"
          >
            Create a post
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map((thread) => (
            <PostCard key={thread.thread_id} thread={thread} />
          ))}
        </div>
      )}
    </div>
  );
}
