'use client';

import { useState } from 'react';
import { useForumThreads } from '../../hooks/useForumThreads';
import { ThreadCard } from './ThreadCard';
import { CreateThreadForm } from './CreateThreadForm';

interface Props {
  masterId: string;
}

export function AssetDiscussionTab({ masterId }: Props) {
  const { threads, isLoading, error, createThread } = useForumThreads({ entityType: 'asset', entityId: masterId });
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-arc-text-1">
          Discussion ({threads.length})
        </h3>
        {!showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="text-xs font-medium px-3 py-1 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors"
          >
            + New Thread
          </button>
        )}
      </div>

      {showForm && (
        <CreateThreadForm
          onSubmit={createThread}
          defaultEntityType="asset"
          defaultEntityId={masterId}
          onCancel={() => setShowForm(false)}
        />
      )}

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {isLoading ? (
        <div className="py-8 text-center">
          <div className="w-6 h-6 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      ) : threads.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm text-arc-text-3">No discussions yet for this asset.</p>
          <p className="text-xs text-arc-text-3 mt-1">Start a conversation about this piece.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {threads.map((t) => (
            <ThreadCard key={t.thread_id} thread={t} />
          ))}
        </div>
      )}
    </div>
  );
}
