'use client';

import { useState, useEffect } from 'react';

// ── Props ────────────────────────────────────────────────────────
export interface TimelineEntry {
  state: string;
  timestamp: string | null;
  duration: string | null;
  isCurrent: boolean;
  isFuture: boolean;
}

interface ProductionTimelineProps {
  entries: TimelineEntry[];
}

// ── Helper: live elapsed counter ─────────────────────────────────
function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function LiveCounter({ since }: { since: string }) {
  const [elapsed, setElapsed] = useState('');

  useEffect(() => {
    const origin = new Date(since).getTime();
    function tick() {
      setElapsed(formatElapsed(Date.now() - origin));
    }
    tick();
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [since]);

  return <span className="text-[10px] font-mono text-[#f77f00]">{elapsed}</span>;
}

// ── Component ───────────────────────────────────────────────────
export function ProductionTimeline({ entries }: ProductionTimelineProps) {
  return (
    <div className="border-l-2 border-arc-border-1 ml-2">
      {entries.map((entry, idx) => {
        // Dot styles
        let dotClass = 'absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full border-2';

        if (entry.isCurrent) {
          dotClass += ' bg-[#f77f00] border-[#f77f00] animate-pulse';
        } else if (entry.isFuture) {
          dotClass += ' bg-transparent border-arc-border-1';
        } else {
          // Past
          dotClass += ' bg-emerald-500 border-emerald-500';
        }

        return (
          <div
            key={`${entry.state}-${idx}`}
            className="relative pl-8 pb-4"
          >
            <div className={dotClass} />

            <div className="text-sm text-arc-text-1 font-medium capitalize">
              {entry.state.replace(/_/g, ' ')}
            </div>

            {entry.isCurrent && entry.timestamp && (
              <LiveCounter since={entry.timestamp} />
            )}

            {!entry.isCurrent && !entry.isFuture && (
              <div className="flex items-center gap-3 mt-0.5">
                {entry.timestamp && (
                  <span className="text-[10px] text-arc-text-3">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                )}
                {entry.duration && (
                  <span className="text-[10px] text-arc-text-3">{entry.duration}</span>
                )}
              </div>
            )}

            {entry.isFuture && (
              <span className="text-[10px] text-arc-text-3">&mdash;</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
