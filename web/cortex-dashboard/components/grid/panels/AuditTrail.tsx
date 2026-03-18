'use client';

import { useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { AuditEvent } from '../useGridData';

interface AuditTrailProps {
  events: AuditEvent[];
}

const RESULT_COLORS: Record<string, string> = {
  approved: 'var(--arc-success)',
  completed: 'var(--arc-success)',
  denied: 'var(--arc-danger)',
  failed: 'var(--arc-danger)',
  pending: 'var(--arc-gold-1)',
};

export function AuditTrail({ events }: AuditTrailProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to newest
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
    }
  }, [events.length]);

  if (events.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-xs text-arc-text-3">No audit events</p>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="flex gap-3 overflow-x-auto px-4 py-3 scrollbar-thin"
      style={{ scrollBehavior: 'smooth' }}
    >
      <AnimatePresence initial={false}>
        {events.map((event) => {
          const time = new Date(event.timestamp);
          const timeStr = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const color = RESULT_COLORS[event.result] ?? 'var(--arc-text-3)';

          return (
            <motion.div
              key={event.id}
              initial={{ opacity: 0, x: -20, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="shrink-0 w-52 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-2"
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-mono text-arc-text-3">{timeStr}</span>
                <span className="text-[10px] font-semibold text-arc-text-1 truncate">{event.action}</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: color }}
                />
                <span className="text-[9px] capitalize" style={{ color }}>{event.result}</span>
                {event.type && (
                  <span className="text-[9px] text-arc-text-3 truncate">{event.type}</span>
                )}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
