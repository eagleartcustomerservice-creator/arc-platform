'use client';

import { useThreads } from '../../hooks/useThreads';
import { PostCard } from '../../components/PostCard';

export default function PopularPage() {
  const { threads, isLoading } = useThreads({});

  const popular = [...threads].sort((a, b) => {
    const scoreA = a.vote_count + a.reply_count * 2;
    const scoreB = b.vote_count + b.reply_count * 2;
    return scoreB - scoreA;
  });

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div>
        <h1 className="text-lg font-bold text-arc-text-1 mb-1">Popular</h1>
        <p className="text-sm text-arc-text-3">Top discussions by votes and engagement across all topics.</p>
      </div>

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
      ) : popular.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-3">No discussions yet. Be the first to post.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {popular.map((thread) => (
            <PostCard key={thread.thread_id} thread={thread} />
          ))}
        </div>
      )}
    </div>
  );
}
