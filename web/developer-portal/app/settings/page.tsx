'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card } from '@arc/shared/components/Card';
import { StatusBadge } from '@arc/shared/components/StatusBadge';
import { Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../hooks/useDeveloper';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function tierDisplayName(tier: string): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

function tierQuota(tier: string): string {
  switch (tier) {
    case 'free': return '1,000 requests/mo';
    case 'starter': return '10,000 requests/mo';
    case 'professional': return '100,000 requests/mo';
    case 'enterprise': return 'Unlimited';
    default: return 'N/A';
  }
}

function tierRateLimit(tier: string): string {
  switch (tier) {
    case 'free': return '1 req/s';
    case 'starter': return '5 req/s';
    case 'professional': return '20 req/s';
    case 'enterprise': return '100 req/s';
    default: return 'N/A';
  }
}

function tierSupport(tier: string): string {
  switch (tier) {
    case 'free': return 'Community';
    case 'starter': return 'Email';
    case 'professional': return 'Priority';
    case 'enterprise': return 'Dedicated';
    default: return 'N/A';
  }
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may not be available
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="shrink-0 p-1.5 rounded-[var(--arc-radius-small)] text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
      aria-label="Copy to clipboard"
    >
      {copied ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SettingsPage() {
  const { developer, isLoading } = useDeveloper();
  const [dangerExpanded, setDangerExpanded] = useState(false);

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6 max-w-3xl">
        <Skeleton width="200px" height="1.75rem" className="mb-2" />
        <Skeleton variant="rectangular" height="200px" />
        <Skeleton variant="rectangular" height="140px" />
        <Skeleton variant="rectangular" height="80px" />
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-3xl">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1">Account Settings</h1>
        <p className="mt-1 text-sm text-arc-text-2">
          View your developer account details and configuration.
        </p>
      </div>

      {/* ── Profile Section ─────────────────────────────────────── */}
      <Card padding="md">
        <h2 className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide mb-4">
          Profile
        </h2>

        <div className="space-y-4">
          {/* Developer ID */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-arc-text-3">Developer ID</p>
              <code className="text-sm font-mono text-arc-text-1">
                {developer.developer_id}
              </code>
            </div>
            <CopyButton text={developer.developer_id} />
          </div>

          <div className="border-t border-arc-border-1/50" />

          {/* Company Name */}
          <div>
            <p className="text-xs text-arc-text-3">Company Name</p>
            <p className="text-sm text-arc-text-1">
              {developer.company_name || (
                <span className="text-arc-text-3 italic">Not set</span>
              )}
            </p>
          </div>

          <div className="border-t border-arc-border-1/50" />

          {/* Website */}
          <div>
            <p className="text-xs text-arc-text-3">Website</p>
            <p className="text-sm text-arc-text-1">
              {developer.website ? (
                <a
                  href={developer.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-arc-info hover:text-arc-gold-1 transition-colors"
                >
                  {developer.website}
                </a>
              ) : (
                <span className="text-arc-text-3 italic">Not set</span>
              )}
            </p>
          </div>

          <div className="border-t border-arc-border-1/50" />

          {/* Developer Type */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-arc-text-3">Developer Type</p>
              <span className="inline-flex items-center mt-0.5 px-2 py-0.5 text-[0.6875rem] font-medium rounded-[var(--arc-radius-pill)] bg-arc-bg-3 text-arc-text-2 capitalize">
                {developer.developer_type}
              </span>
            </div>
          </div>

          <div className="border-t border-arc-border-1/50" />

          {/* Account Status */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-arc-text-3">Account Status</p>
              <div className="mt-0.5">
                <StatusBadge status={developer.account_status} size="sm" />
              </div>
            </div>
          </div>

          <div className="border-t border-arc-border-1/50" />

          {/* Member Since */}
          <div>
            <p className="text-xs text-arc-text-3">Member Since</p>
            <p className="text-sm text-arc-text-1">
              {formatDate(developer.created_at)}
            </p>
          </div>
        </div>
      </Card>

      {/* ── Current Tier Card ───────────────────────────────────── */}
      <Card padding="md">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide">
            Current Tier
          </h2>
          <Link
            href="/subscription"
            className="text-xs font-medium text-arc-info hover:text-arc-gold-1 transition-colors"
          >
            Change Plan &rarr;
          </Link>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <span className="inline-flex items-center px-2.5 py-1 text-sm font-semibold rounded-[var(--arc-radius-pill)] bg-arc-gold-dim text-arc-gold-1">
            {tierDisplayName(developer.tier)}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
              Monthly Quota
            </p>
            <p className="mt-0.5 text-sm font-semibold text-arc-text-1">
              {tierQuota(developer.tier)}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
              Rate Limit
            </p>
            <p className="mt-0.5 text-sm font-semibold text-arc-text-1">
              {tierRateLimit(developer.tier)}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
              Support Level
            </p>
            <p className="mt-0.5 text-sm font-semibold text-arc-text-1">
              {tierSupport(developer.tier)}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
              Monthly Price
            </p>
            <p className="mt-0.5 text-sm font-semibold text-arc-text-1">
              {developer.monthly_price_cents === 0
                ? 'Free'
                : `$${(developer.monthly_price_cents / 100).toFixed(2)}`}
            </p>
          </div>
        </div>
      </Card>

      {/* ── Danger Zone ─────────────────────────────────────────── */}
      <div
        className={[
          'rounded-[var(--arc-radius-card)] border overflow-hidden transition-colors',
          dangerExpanded ? 'border-arc-danger/50' : 'border-arc-danger/20',
        ].join(' ')}
      >
        <button
          type="button"
          onClick={() => setDangerExpanded(!dangerExpanded)}
          className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-arc-danger-dim/50 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-arc-danger shrink-0">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span className="text-sm font-semibold text-arc-danger">Danger Zone</span>
          </div>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`text-arc-text-3 transition-transform ${dangerExpanded ? 'rotate-180' : ''}`}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {dangerExpanded && (
          <div className="px-5 pb-5 border-t border-arc-danger/20">
            <div className="mt-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-arc-text-1">Account Management</h3>
                <p className="text-xs text-arc-text-3 mt-1">
                  Account suspension and termination are managed by ARC administrators.
                  If you need to suspend or close your developer account, please contact support.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-arc-text-1">Account Status</p>
                  <p className="text-xs text-arc-text-3 mt-0.5">
                    Your account is currently{' '}
                    <span className={developer.account_status === 'active' ? 'text-arc-success' : 'text-arc-danger'}>
                      {developer.account_status}
                    </span>.
                  </p>
                </div>
                <StatusBadge status={developer.account_status} size="md" />
              </div>

              <Link
                href="/support"
                className="inline-flex items-center gap-1 text-xs font-medium text-arc-info hover:text-arc-gold-1 transition-colors"
              >
                Contact Support
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
