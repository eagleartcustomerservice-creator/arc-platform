/**
 * Passport Viewer Component
 *
 * Full passport display: trust, rights, utility, derivatives, commerce, audit.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { AssetPassportDTO } from '@arc/shared/lib/types';
import { TrustBadge } from './TrustBadge';
import { RightsTable } from './RightsTable';
import { UtilityTimeline } from './UtilityTimeline';

interface PassportViewerProps {
  assetId: string | null;
}

export function PassportViewer({ assetId }: PassportViewerProps) {
  const [passport, setPassport] = useState<AssetPassportDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) {
      setPassport(null);
      return;
    }
    setLoading(true);
    setError(null);
    request<{ ok: boolean; data: AssetPassportDTO }>(
      `/arc/assets/${encodeURIComponent(assetId)}/passport`,
    )
      .then((res) => {
        if (res.ok && res.data) setPassport(res.data);
        else setError('Failed to load passport');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load passport'))
      .finally(() => setLoading(false));
  }, [assetId]);

  if (!assetId) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-12 text-center">
        <div className="text-6xl mb-4">&#x1F6C2;</div>
        <p className="text-arc-text-2 text-lg">Enter an asset ID above to load its passport</p>
        <p className="text-arc-text-3 text-sm mt-2">
          The passport composes trust, rights, utility, derivatives, and commerce data
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-8 animate-pulse">
        <div className="h-6 bg-arc-bg-3 rounded w-1/3 mb-6" />
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-20 bg-arc-bg-3 rounded" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
        <p className="text-arc-danger font-semibold">Error loading passport</p>
        <p className="text-arc-text-2 text-sm mt-1">{error}</p>
      </div>
    );
  }

  if (!passport) return null;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      {/* Asset Header */}
      <div className="px-6 py-5 border-b border-arc-border-1 bg-arc-bg-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs text-arc-text-3 font-mono mb-1">
              Passport v{passport.passport_version}
            </div>
            <h2 className="text-2xl font-bold text-arc-text-1">{passport.asset.title}</h2>
            {passport.asset.artist && (
              <div className="text-sm text-arc-text-2 mt-1">
                by <strong className="text-arc-text-1">{passport.asset.artist.display_name}</strong>
              </div>
            )}
            <div className="text-xs text-arc-text-3 mt-1 font-mono">{passport.asset.asset_id}</div>
          </div>
          <TrustBadge
            provenanceClass={passport.trust.provenance_class}
            signedAt={passport.trust.badge?.signed_at}
          />
        </div>
      </div>

      <div className="p-6 space-y-8">
        {/* Trust Section */}
        <section>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3 uppercase tracking-wide">Trust & Provenance</h3>
          {passport.trust.evidence.length > 0 ? (
            <div className="space-y-2">
              {passport.trust.evidence.map((ev, i) => (
                <div key={i} className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1 text-sm flex justify-between">
                  <span className="text-arc-text-1">{ev.display}</span>
                  <span className="text-xs text-arc-text-3 font-mono">{ev.type}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-arc-text-3">No provenance evidence</div>
          )}
        </section>

        {/* Rights Section */}
        <section>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3 uppercase tracking-wide">Rights</h3>
          <RightsTable rights={passport.rights} />
        </section>

        {/* Utility Section */}
        <section>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3 uppercase tracking-wide">Utility Timeline</h3>
          <UtilityTimeline utility={passport.utility} />
        </section>

        {/* Derivatives Section */}
        <section>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3 uppercase tracking-wide">Derivatives</h3>
          {passport.derivatives.print_ready.length === 0 && passport.derivatives.previews.length === 0 ? (
            <div className="text-sm text-arc-text-3">No derivatives</div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {passport.derivatives.print_ready.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-arc-text-3 mb-2">Print Ready</h4>
                  <div className="space-y-1">
                    {passport.derivatives.print_ready.map((d) => (
                      <div key={d.derivative_id} className="bg-arc-success-dim rounded-[var(--arc-radius-small)] p-2 border border-arc-border-1 text-xs text-arc-success">
                        {d.format} &middot; {d.size_class}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {passport.derivatives.previews.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-arc-text-3 mb-2">Previews</h4>
                  <div className="space-y-1">
                    {passport.derivatives.previews.map((d) => (
                      <div key={d.derivative_id} className="bg-arc-info-dim rounded-[var(--arc-radius-small)] p-2 border border-arc-border-1 text-xs text-arc-info">
                        {d.format}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Commerce Section */}
        <section>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3 uppercase tracking-wide">Commerce</h3>
          <div className="flex items-center gap-4 mb-3">
            <span className="text-sm text-arc-text-2">
              Active Licenses: <strong className="text-arc-text-1">{passport.commerce.active_licenses_count}</strong>
            </span>
          </div>
          {passport.commerce.skus.length === 0 ? (
            <div className="text-sm text-arc-text-3">No SKUs available</div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {passport.commerce.skus.map((sku, i) => (
                <div key={i} className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1 text-xs">
                  <div className="font-semibold text-arc-text-1">{sku.sku_code}</div>
                  <div className="text-arc-text-3">{sku.media_family} &middot; {sku.size}</div>
                  {sku.price_usd !== null && (
                    <div className="text-arc-success font-bold mt-1">${sku.price_usd.toFixed(2)}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Audit Section */}
        <section>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3 uppercase tracking-wide">Recent Events</h3>
          {passport.audit.recent_events.length === 0 ? (
            <div className="text-sm text-arc-text-3">No recent events</div>
          ) : (
            <div className="space-y-2 max-h-[200px] overflow-y-auto">
              {passport.audit.recent_events.map((ev, i) => (
                <div key={i} className="flex justify-between items-center py-2 border-b border-arc-border-2 last:border-0 text-sm">
                  <div>
                    <span className="font-medium text-arc-text-1">{ev.event_type}</span>
                    <span className="text-arc-text-3 ml-2">{ev.summary}</span>
                  </div>
                  <div className="text-xs text-arc-text-3 text-right flex-shrink-0">
                    <div>{new Date(ev.at).toLocaleString()}</div>
                    {ev.actor && <div>{ev.actor}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
