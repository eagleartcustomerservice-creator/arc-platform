/**
 * Duplicate Detection Panel Component
 *
 * Displays potential duplicate artworks detected via perceptual hashing.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface DuplicateMatch {
  master_id_1: string;
  master_id_2: string;
  title_1: string;
  title_2: string;
  artist_1: string;
  artist_2: string;
  hash_type: string;
  hamming_distance: number;
  similarity_pct: number;
  detected_at: string;
}

interface DuplicateDetectionPanelProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function DuplicateDetectionPanel({ autoRefresh = false, refreshInterval = 30000 }: DuplicateDetectionPanelProps) {
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDuplicates = async () => {
    try {
      const response = await request<{ ok: boolean; data: { duplicates: DuplicateMatch[] } }>(
        '/ops/fraud-detection/duplicates?limit=15'
      );
      if (response.ok && response.data) {
        setDuplicates(response.data.duplicates || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch duplicates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDuplicates();

    if (autoRefresh) {
      const interval = setInterval(fetchDuplicates, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getSimilarityColor = (similarity: number) => {
    if (similarity >= 95) return 'text-arc-danger font-bold';
    if (similarity >= 90) return 'text-arc-warning font-semibold';
    return 'text-arc-gold-1';
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading duplicate detection</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Duplicate Detection</h2>
          <p className="text-sm text-arc-text-2 mt-1">Potential duplicate artworks via perceptual hashing</p>
        </div>
        <span className="px-3 py-1 bg-arc-gold-dim text-arc-gold-3 text-sm font-semibold rounded-full">
          {duplicates.length} matches
        </span>
      </div>

      <div className="divide-y divide-arc-border-1">
        {duplicates.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-6xl mb-4">🎨</div>
            <p className="text-arc-text-2 text-lg">No duplicate matches detected</p>
            <p className="text-arc-text-3 text-sm mt-2">All artworks have unique perceptual hashes</p>
          </div>
        ) : (
          duplicates.map((dup, idx) => (
            <div key={idx} className="p-6 hover:bg-arc-bg-1 transition-colors">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">🔗</span>
                  <div>
                    <div className={`text-2xl font-bold ${getSimilarityColor(dup.similarity_pct)}`}>
                      {dup.similarity_pct.toFixed(1)}% Similar
                    </div>
                    <div className="text-xs text-arc-text-3">
                      {dup.hash_type} • Hamming Distance: {dup.hamming_distance}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-arc-text-3">
                  {new Date(dup.detected_at).toLocaleString()}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-4 border border-arc-border-1">
                  <div className="text-sm font-semibold text-arc-text-2 mb-1">Artwork 1</div>
                  <div className="text-base font-medium text-arc-text-1">{dup.title_1}</div>
                  <div className="text-sm text-arc-text-2">by {dup.artist_1}</div>
                  <div className="text-xs text-arc-text-3 mt-2 font-mono">{dup.master_id_1}</div>
                </div>

                <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-4 border border-arc-border-1">
                  <div className="text-sm font-semibold text-arc-text-2 mb-1">Artwork 2</div>
                  <div className="text-base font-medium text-arc-text-1">{dup.title_2}</div>
                  <div className="text-sm text-arc-text-2">by {dup.artist_2}</div>
                  <div className="text-xs text-arc-text-3 mt-2 font-mono">{dup.master_id_2}</div>
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                <button className="px-4 py-2 bg-arc-danger hover:bg-arc-danger text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  Mark as Duplicate
                </button>
                <button className="px-4 py-2 bg-arc-success hover:bg-arc-success text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  Not a Duplicate
                </button>
                <button className="px-4 py-2 bg-arc-bg-3 hover:bg-arc-bg-3 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  Compare Side-by-Side
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
