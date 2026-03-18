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
  preview_file_id_1: string | null;
  preview_file_id_2: string | null;
  hash_type: string;
  hamming_distance: number;
  similarity_pct: number;
  detected_at: string;
}

interface ScanFlagSummary {
  flagType: string;
  severity: string;
  confidence: number;
}

interface ScanComparisonSummary {
  masterId: string;
  riskScore: number;
  confidence: number;
  recommendedAction: string;
  flags: ScanFlagSummary[];
}

interface DuplicateComparisonState {
  duplicate: DuplicateMatch;
  left: ScanComparisonSummary | null;
  right: ScanComparisonSummary | null;
  leftPreviewUrl: string | null;
  rightPreviewUrl: string | null;
  loading: boolean;
  error: string | null;
}

interface DuplicateDetectionPanelProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  refreshKey?: number;
  onSelectMasterId?: (masterId: string) => void;
}

function normalizeScanSummary(payload: any): ScanComparisonSummary {
  const flagsRaw = Array.isArray(payload?.flags) ? payload.flags : [];
  const flags: ScanFlagSummary[] = flagsRaw.map((flag: any) => ({
    flagType: String(flag?.flagType ?? flag?.flag_type ?? 'unknown'),
    severity: String(flag?.severity ?? 'low'),
    confidence: Number(flag?.confidence ?? 0),
  }));

  return {
    masterId: String(payload?.masterId ?? payload?.master_id ?? ''),
    riskScore: Number(payload?.riskScore ?? payload?.risk_score ?? 0),
    confidence: Number(payload?.confidence ?? 0),
    recommendedAction: String(payload?.recommendedAction ?? payload?.recommended_action ?? 'review'),
    flags,
  };
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url}`;
}

export function DuplicateDetectionPanel({
  autoRefresh = false,
  refreshInterval = 30000,
  refreshKey = 0,
  onSelectMasterId,
}: DuplicateDetectionPanelProps) {
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<DuplicateComparisonState | null>(null);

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
  }, [autoRefresh, refreshInterval, refreshKey]);

  const getSimilarityColor = (similarity: number) => {
    if (similarity >= 95) return 'text-arc-danger font-bold';
    if (similarity >= 90) return 'text-arc-warning font-semibold';
    return 'text-arc-gold-1';
  };

  async function fetchSignedMediaUrl(fileId?: string | null): Promise<string | null> {
    if (!fileId) return null;

    try {
      const response = await request<{ ok: boolean; data: { signed_url?: string; cdn_url?: string | null } }>(
        `/ops/media/${encodeURIComponent(fileId)}/signed-url`,
        {
          method: 'POST',
          body: {
            expires_in_seconds: 300,
            disposition: 'inline',
          },
        },
      );

      if (!response.ok) return null;
      const candidate = response.data.cdn_url || response.data.signed_url;
      if (!candidate) return null;
      return resolveApiUrl(candidate);
    } catch {
      return null;
    }
  }

  async function openComparison(duplicate: DuplicateMatch) {
    setComparison({
      duplicate,
      left: null,
      right: null,
      leftPreviewUrl: null,
      rightPreviewUrl: null,
      loading: true,
      error: null,
    });

    const [leftResult, rightResult, leftPreviewResult, rightPreviewResult] = await Promise.allSettled([
      request<{ ok: boolean; data: any }>(
        `/ops/fraud-detection/results/${encodeURIComponent(duplicate.master_id_1)}`,
      ),
      request<{ ok: boolean; data: any }>(
        `/ops/fraud-detection/results/${encodeURIComponent(duplicate.master_id_2)}`,
      ),
      fetchSignedMediaUrl(duplicate.preview_file_id_1),
      fetchSignedMediaUrl(duplicate.preview_file_id_2),
    ]);

    const left = leftResult.status === 'fulfilled' && leftResult.value.ok
      ? normalizeScanSummary(leftResult.value.data)
      : null;
    const right = rightResult.status === 'fulfilled' && rightResult.value.ok
      ? normalizeScanSummary(rightResult.value.data)
      : null;
    const leftPreviewUrl = leftPreviewResult.status === 'fulfilled' ? leftPreviewResult.value : null;
    const rightPreviewUrl = rightPreviewResult.status === 'fulfilled' ? rightPreviewResult.value : null;

    const failedCount = [leftResult, rightResult].filter((r) => r.status === 'rejected').length;
    let compareError: string | null = null;
    if (left === null && right === null) {
      compareError = 'No completed fraud scan found for either artwork.';
    } else if (failedCount > 0) {
      compareError = 'One artwork is missing a completed scan; run scans for full comparison.';
    }

    setComparison({
      duplicate,
      left,
      right,
      leftPreviewUrl,
      rightPreviewUrl,
      loading: false,
      error: compareError,
    });
  }

  const renderCompareCard = (
    label: string,
    title: string,
    artist: string,
    masterId: string,
    summary: ScanComparisonSummary | null,
    previewUrl: string | null,
  ) => (
    <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-3">
      <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden aspect-square">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={`${title} preview`}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full grid place-items-center text-xs text-arc-text-3">
            No preview image
          </div>
        )}
      </div>
      <div>
        <div className="text-xs uppercase text-arc-text-3">{label}</div>
        <div className="text-base font-semibold text-arc-text-1">{title}</div>
        <div className="text-sm text-arc-text-2">by {artist}</div>
        <div className="text-xs font-mono text-arc-text-3 mt-1">{masterId}</div>
      </div>
      {!summary ? (
        <div className="text-xs text-arc-text-3">No completed scan available.</div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-arc-text-2">Risk {(summary.riskScore * 100).toFixed(1)}%</span>
            <span className="text-arc-text-2">Confidence {(summary.confidence * 100).toFixed(1)}%</span>
            <span className="text-arc-text-2 capitalize">Action {summary.recommendedAction.replaceAll('_', ' ')}</span>
          </div>
          <div className="space-y-1">
            {summary.flags.length === 0 ? (
              <div className="text-xs text-arc-text-3">No flags</div>
            ) : (
              summary.flags.slice(0, 5).map((flag, idx) => (
                <div key={`${flag.flagType}-${idx}`} className="text-xs text-arc-text-3">
                  {flag.flagType.replaceAll('_', ' ')} • {flag.severity} • {(flag.confidence * 100).toFixed(0)}%
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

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

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSelectMasterId?.(dup.master_id_1)}
                  className="px-4 py-2 bg-arc-bg-3 hover:bg-arc-bg-3 text-arc-text-1 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors"
                >
                  Inspect Artwork 1
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMasterId?.(dup.master_id_2)}
                  className="px-4 py-2 bg-arc-bg-3 hover:bg-arc-bg-3 text-arc-text-1 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors"
                >
                  Inspect Artwork 2
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void openComparison(dup);
                  }}
                  className="px-4 py-2 bg-arc-info hover:bg-arc-info text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors"
                >
                  Compare Side-by-Side
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {comparison && (
        <div className="fixed inset-0 z-50 bg-black/70 p-4 md:p-10">
          <div className="max-w-6xl mx-auto h-full overflow-y-auto">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
              <div className="px-6 py-4 border-b border-arc-border-1 flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-semibold text-arc-text-1">Duplicate Comparison</h3>
                  <div className="text-sm text-arc-text-2">
                    Similarity {comparison.duplicate.similarity_pct.toFixed(1)}% • {comparison.duplicate.hash_type}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setComparison(null)}
                  className="px-3 py-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 text-sm text-arc-text-1"
                >
                  Close
                </button>
              </div>

              <div className="p-6 space-y-4">
                {comparison.loading ? (
                  <div className="text-sm text-arc-text-3">Loading comparison...</div>
                ) : (
                  <>
                    {comparison.error && (
                      <div className="rounded-[var(--arc-radius-button)] border border-arc-warning bg-arc-warning-dim p-3 text-sm text-arc-warning">
                        {comparison.error}
                      </div>
                    )}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {renderCompareCard(
                        'Artwork 1',
                        comparison.duplicate.title_1,
                        comparison.duplicate.artist_1,
                        comparison.duplicate.master_id_1,
                        comparison.left,
                        comparison.leftPreviewUrl,
                      )}
                      {renderCompareCard(
                        'Artwork 2',
                        comparison.duplicate.title_2,
                        comparison.duplicate.artist_2,
                        comparison.duplicate.master_id_2,
                        comparison.right,
                        comparison.rightPreviewUrl,
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectMasterId?.(comparison.duplicate.master_id_1)}
                        className="px-4 py-2 bg-arc-bg-3 text-arc-text-1 rounded-[var(--arc-radius-button)] text-sm font-semibold"
                      >
                        Open Artwork 1
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectMasterId?.(comparison.duplicate.master_id_2)}
                        className="px-4 py-2 bg-arc-bg-3 text-arc-text-1 rounded-[var(--arc-radius-button)] text-sm font-semibold"
                      >
                        Open Artwork 2
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
