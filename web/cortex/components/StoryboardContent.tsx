'use client';

import type { CanvasItem } from '@/lib/personalAI/client';

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

function EntryCard({ entry }: { entry: CanvasItem }) {
  return (
    <div className="break-inside-avoid mb-3 rounded-xl border border-arc-gold-1/20 bg-white/[0.03] p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-arc-text-3">
          {entry.session_id.slice(0, 8)}
        </span>
        <span className="text-[10px] text-arc-text-3">{formatDate(entry.received_at)}</span>
      </div>
      <p className="mb-1 text-[13px] font-semibold text-arc-text-1 leading-snug">
        {entry.summary}
      </p>
      <p className="text-[12px] text-arc-text-2 leading-relaxed line-clamp-4">
        {entry.formalized}
      </p>
      {entry.source_domains.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {entry.source_domains.map((d, i) => (
            <span
              key={`${i}-${d}`}
              className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] uppercase tracking-widest text-arc-text-3"
            >
              {d}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function StoryboardContent({ entries }: { entries: CanvasItem[] }) {
  if (entries.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-arc-text-3 text-sm">
          No sessions committed yet — build something on the Canvas
        </p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="columns-1 gap-3 md:columns-2 lg:columns-3">
        {entries.map((entry) => (
          <EntryCard key={entry.output_id} entry={entry} />
        ))}
      </div>
    </div>
  );
}
