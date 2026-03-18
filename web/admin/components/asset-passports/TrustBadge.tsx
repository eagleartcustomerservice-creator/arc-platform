/**
 * Trust Badge Component
 *
 * Visual badge showing provenance class.
 */

'use client';

const TRUST_STYLES: Record<string, { bg: string; text: string; label: string; icon: string }> = {
  CHROMA_CAPTURED: { bg: 'bg-arc-gold-dim border-arc-gold-border', text: 'text-arc-gold-1', label: 'Chroma Captured', icon: '\uD83D\uDD2C' },
  ARTIST_VERIFIED: { bg: 'bg-arc-success-dim border-arc-border-1', text: 'text-arc-success', label: 'Artist Verified', icon: '\u2713' },
  UNVERIFIED: { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-3', label: 'Unverified', icon: '?' },
};

interface TrustBadgeProps {
  provenanceClass: string;
  signedAt?: string | null;
}

export function TrustBadge({ provenanceClass, signedAt }: TrustBadgeProps) {
  const style = TRUST_STYLES[provenanceClass] || TRUST_STYLES.UNVERIFIED;

  return (
    <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-[var(--arc-radius-pill)] border ${style.bg}`}>
      <span className="text-xl">{style.icon}</span>
      <div>
        <div className={`font-bold text-sm ${style.text}`}>{style.label}</div>
        {signedAt && (
          <div className="text-xs text-arc-text-3">
            Signed {new Date(signedAt).toLocaleDateString()}
          </div>
        )}
      </div>
    </div>
  );
}
