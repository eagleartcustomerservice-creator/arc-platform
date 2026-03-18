/**
 * High Risk Artworks Component
 *
 * Displays artworks flagged as high risk requiring manual review.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface HighRiskArtwork {
  scan_id: string;
  master_id: string;
  master_title: string;
  artist_name: string;
  risk_score: number;
  confidence: number;
  flag_count: number;
  scan_type: string;
  scanned_at: string;
  recommended_action: 'approve' | 'review' | 'reject';
}

interface HighRiskArtworksProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  refreshKey?: number;
  onSelectMasterId?: (masterId: string) => void;
}

export function HighRiskArtworks({
  autoRefresh = false,
  refreshInterval = 30000,
  refreshKey = 0,
  onSelectMasterId,
}: HighRiskArtworksProps) {
  const [artworks, setArtworks] = useState<HighRiskArtwork[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHighRisk = async () => {
    try {
      const response = await request<{ ok: boolean; data: { scans: HighRiskArtwork[] } }>(
        '/ops/fraud-detection/high-risk?limit=20'
      );
      if (response.ok && response.data) {
        setArtworks(response.data.scans || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch high-risk artworks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHighRisk();

    if (autoRefresh) {
      const interval = setInterval(fetchHighRisk, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval, refreshKey]);

  const getRiskColor = (score: number) => {
    if (score >= 0.7) return 'bg-arc-danger-dim text-arc-danger border-arc-danger';
    if (score >= 0.4) return 'bg-arc-warning-dim text-arc-warning border-arc-warning';
    return 'bg-arc-success-dim text-arc-success border-arc-success';
  };

  const getActionColor = (action: string) => {
    if (action === 'reject') return 'bg-arc-danger text-white';
    if (action === 'review') return 'bg-arc-warning text-white';
    return 'bg-arc-success text-white';
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-20 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading high-risk artworks</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">High-Risk Artworks</h2>
          <p className="text-sm text-arc-text-2 mt-1">Artworks requiring manual review</p>
        </div>
        <span className="px-3 py-1 bg-arc-danger-dim text-arc-danger text-sm font-semibold rounded-full">
          {artworks.length} pending
        </span>
      </div>

      <div className="divide-y divide-arc-border-1">
        {artworks.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-6xl mb-4">✅</div>
            <p className="text-arc-text-2 text-lg">No high-risk artworks pending review</p>
            <p className="text-arc-text-3 text-sm mt-2">All recent scans passed fraud detection</p>
          </div>
        ) : (
          artworks.map((artwork) => (
            <div key={artwork.scan_id} className="p-6 hover:bg-arc-bg-1 transition-colors">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-lg font-semibold text-arc-text-1">{artwork.master_title}</h3>
                    <span className={`px-3 py-1 text-xs font-semibold rounded-full border ${getRiskColor(artwork.risk_score)}`}>
                      Risk: {(artwork.risk_score * 100).toFixed(0)}%
                    </span>
                  </div>

                  <p className="text-sm text-arc-text-2 mb-3">by {artwork.artist_name}</p>

                  <div className="flex items-center gap-4 text-sm">
                    <span className="text-arc-text-3">
                      <strong>Confidence:</strong> {(artwork.confidence * 100).toFixed(0)}%
                    </span>
                    <span className="text-arc-text-3">
                      <strong>Flags:</strong> {artwork.flag_count}
                    </span>
                    <span className="text-arc-text-3">
                      <strong>Scan Type:</strong> {artwork.scan_type}
                    </span>
                    <span className="text-arc-text-3">
                      <strong>Scanned:</strong> {new Date(artwork.scanned_at).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="ml-6 flex flex-col gap-2">
                  <div
                    className={`px-4 py-2 rounded-[var(--arc-radius-button)] text-sm font-semibold text-center ${getActionColor(artwork.recommended_action)}`}
                  >
                    {artwork.recommended_action === 'approve' && 'Recommended: Approve'}
                    {artwork.recommended_action === 'review' && 'Recommended: Review'}
                    {artwork.recommended_action === 'reject' && 'Recommended: Reject'}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectMasterId?.(artwork.master_id)}
                    className="px-4 py-2 bg-arc-bg-2 hover:bg-arc-bg-3 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors"
                  >
                    Inspect Scan
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
