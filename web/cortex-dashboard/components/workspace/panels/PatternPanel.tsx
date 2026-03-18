'use client';

import { useState, useEffect } from 'react';
import { MiniBar } from '@arc/shared/components/Chart';
import { api } from '@arc/shared/lib/api-client';

interface Pattern {
  id: string;
  type: string;
  description: string;
  confidence: number;
  evidence_count: number;
}

export function PatternPanel() {
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.cortex.memoryPatterns()
      .then((result) => {
        const data = result as Record<string, unknown>;
        const list = (data?.patterns ?? data?.data ?? []) as Pattern[];
        setPatterns(Array.isArray(list) ? list : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-4 space-y-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-14 rounded bg-arc-bg-3 animate-pulse" />
        ))}
      </div>
    );
  }

  if (patterns.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <p className="text-xs text-arc-text-3">No patterns detected</p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-2.5 overflow-y-auto">
      {patterns.map((pattern) => (
        <div
          key={pattern.id}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 p-3"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] uppercase tracking-wider text-arc-text-3">{pattern.type}</span>
            <span className="text-[9px] font-mono text-arc-text-3">{pattern.evidence_count} evidence</span>
          </div>
          <p className="text-[11px] text-arc-text-1 mb-2">{pattern.description}</p>
          <div className="flex items-center gap-2">
            <span className="text-[9px] text-arc-text-3">Confidence</span>
            <div className="flex-1">
              <MiniBar value={pattern.confidence * 100} max={100} color="var(--arc-gold-1)" height={3} />
            </div>
            <span className="text-[9px] font-mono text-arc-gold-1">
              {Math.round(pattern.confidence * 100)}%
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
