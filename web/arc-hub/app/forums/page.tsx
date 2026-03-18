'use client';

import { useState } from 'react';
import type { ForumCategory } from '../../lib/forumTypes';
import { useForumThreads } from '../../hooks/useForumThreads';
import { ForumCategoryBar } from '../../components/forums/ForumCategoryBar';
import { ThreadCard } from '../../components/forums/ThreadCard';
import { CreateThreadForm } from '../../components/forums/CreateThreadForm';

export default function ForumsPage() {
  const [category, setCategory] = useState<ForumCategory | null>(null);
  const [showForm, setShowForm] = useState(false);
  const filters = category ? { category } : {};
  const { threads, total, isLoading, error, refresh, createThread } = useForumThreads(filters);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Knowledge Forums</h1>
          <p className="text-sm text-arc-text-3 mt-1">Discuss art, market trends, technical topics, and platform news.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refresh}
            disabled={isLoading}
            className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
          >
            {isLoading ? 'Loading...' : 'Refresh'}
          </button>
          <button
            onClick={() => setShowForm(!showForm)}
            className="text-xs font-medium px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors"
          >
            {showForm ? 'Cancel' : '+ New Thread'}
          </button>
        </div>
      </div>

      {showForm && (
        <CreateThreadForm
          onSubmit={async (...args) => {
            const ok = await createThread(...args);
            if (ok) setShowForm(false);
            return ok;
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      <ForumCategoryBar active={category} onChange={setCategory} />

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {total > 0 && (
        <p className="text-xs text-arc-text-3">{total} threads</p>
      )}

      {!isLoading && threads.length === 0 && (
        <div className="py-16 text-center">
          <EmptyForumIcon className="w-12 h-12 mx-auto text-arc-text-3 mb-4" />
          <p className="text-sm text-arc-text-2">No threads yet</p>
          <p className="text-xs text-arc-text-3 mt-1">
            {category ? 'No threads in this category.' : 'Start a discussion.'}
          </p>
        </div>
      )}

      <div className="space-y-2">
        {threads.map((t) => (
          <ThreadCard key={t.thread_id} thread={t} />
        ))}
      </div>
    </div>
  );
}

function EmptyForumIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155" />
    </svg>
  );
}
