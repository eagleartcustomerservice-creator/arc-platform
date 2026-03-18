'use client';

import { useParams } from 'next/navigation';
import type { ForumCategory } from '../../../lib/types';
import { CATEGORY_LABELS, CATEGORY_DOT_COLORS, CATEGORY_COLORS } from '../../../lib/types';
import { useThreads } from '../../../hooks/useThreads';
import { PostCard } from '../../../components/PostCard';
import { ComposePost } from '../../../components/ComposePost';
import { useState } from 'react';

const VALID_CATEGORIES: ForumCategory[] = ['market', 'artist_spotlight', 'collecting', 'technical', 'platform_news', 'general'];

export default function CategoryPage() {
  const { category } = useParams<{ category: string }>();
  const cat = category as ForumCategory;
  const valid = VALID_CATEGORIES.includes(cat);
  const { threads, isLoading, createThread } = useThreads({ category: valid ? cat : undefined });
  const [composing, setComposing] = useState(false);

  if (!valid) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-2">Category not found</h2>
        <p className="text-sm text-arc-text-3 mb-4">"{category}" is not a valid topic.</p>
        <a href="/" className="text-sm text-arc-gold-1 hover:underline">Back to home</a>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Category header */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5">
        <div className="flex items-center gap-3 mb-2">
          <span className={`w-4 h-4 rounded-full ${CATEGORY_DOT_COLORS[cat]}`} />
          <h1 className="text-lg font-bold text-arc-text-1">{CATEGORY_LABELS[cat]}</h1>
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${CATEGORY_COLORS[cat]}`}>
            {threads.length} {threads.length === 1 ? 'post' : 'posts'}
          </span>
        </div>
        <p className="text-sm text-arc-text-3">
          {cat === 'market' && 'Discuss market trends, pricing, valuations, and the economics of the art world.'}
          {cat === 'artist_spotlight' && 'Highlight emerging and established artists, share work, and discuss artistic practice.'}
          {cat === 'collecting' && 'Tips, strategies, and conversations about building and maintaining art collections.'}
          {cat === 'technical' && 'Technical discussions about printing, color management, digital workflows, and reproduction.'}
          {cat === 'platform_news' && 'ARC platform updates, announcements, and feature discussions.'}
          {cat === 'general' && 'Open discussion for anything art-related that doesn\'t fit neatly elsewhere.'}
        </p>
      </div>

      {/* Compose */}
      {!composing ? (
        <button
          onClick={() => setComposing(true)}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2 transition-colors text-left"
        >
          <div className="w-8 h-8 rounded-full bg-arc-bg-3 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
          </div>
          <span className="text-sm text-arc-text-3">Post in {CATEGORY_LABELS[cat]}...</span>
        </button>
      ) : (
        <ComposePost
          onSubmit={async (c, title, body, isQ) => {
            const ok = await createThread(c, title, body, isQ);
            if (ok) setComposing(false);
            return ok;
          }}
          onCancel={() => setComposing(false)}
          defaultCategory={cat}
        />
      )}

      {/* Threads */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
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
      ) : threads.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-sm text-arc-text-3 mb-3">No posts in {CATEGORY_LABELS[cat]} yet.</p>
          <button onClick={() => setComposing(true)} className="text-sm text-arc-gold-1 hover:underline">
            Be the first to post
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {threads.map((t) => (
            <PostCard key={t.thread_id} thread={t} />
          ))}
        </div>
      )}
    </div>
  );
}
