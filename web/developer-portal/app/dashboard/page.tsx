'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApi } from '@arc/shared/hooks/useApi';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { Card } from '@arc/shared/components/Card';
import { Button } from '@arc/shared/components/Button';
import { SkeletonKpiRow, Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../hooks/useDeveloper';
import { UsageChart } from '../../components/UsageChart';
import { devApi } from '../../lib/api';
import type { DeveloperDashboard } from '../../lib/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateLast7DaysData(): { label: string; value: number }[] {
  const data: { label: string; value: number }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const base = 120 + (6 - i) * 15;
    const noise = Math.floor(Math.random() * 40) - 20;
    data.push({ label, value: Math.max(10, base + noise) });
  }
  return data;
}

// ---------------------------------------------------------------------------
// Onboarding Banner
// ---------------------------------------------------------------------------

function OnboardingBanner({ dashboard }: { dashboard: DeveloperDashboard }) {
  const [dismissed, setDismissed] = useState(false);
  const { onboarding } = dashboard;

  if (dismissed || onboarding.completion_percent >= 100) return null;

  const steps = [
    { label: 'API Key', done: onboarding.created_api_key },
    { label: 'First Request', done: onboarding.made_first_request },
    { label: 'Webhook', done: onboarding.integrated_webhook },
    { label: 'SDK', done: onboarding.downloaded_sdk },
    { label: 'Plan', done: onboarding.upgraded_plan },
  ];

  const completedCount = steps.filter(s => s.done).length;

  return (
    <div className="relative overflow-hidden rounded-[var(--arc-radius-card)] border border-arc-info/20 bg-gradient-to-r from-arc-info-dim/50 via-arc-bg-2 to-arc-bg-2 p-5">
      {/* Background decoration */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-arc-info/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none" />

      <button
        onClick={() => setDismissed(true)}
        className="absolute top-3 right-3 text-arc-text-3 hover:text-arc-text-1 transition-colors z-10"
        aria-label="Dismiss onboarding banner"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>

      <div className="relative z-[1]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-arc-info/20 text-arc-info">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
            </span>
            <p className="text-sm font-semibold text-arc-text-1">Complete your setup</p>
          </div>
          <span className="text-xs font-semibold tabular-nums text-arc-info">
            {completedCount}/5
          </span>
        </div>

        {/* Progress bar */}
        <div className="h-1 w-full rounded-full bg-arc-bg-3 overflow-hidden mb-4">
          <div
            className="h-full rounded-full bg-gradient-to-r from-arc-info to-arc-gold-1 transition-all duration-700"
            style={{ width: `${onboarding.completion_percent}%` }}
          />
        </div>

        {/* Step pills */}
        <div className="flex flex-wrap gap-2">
          {steps.map((step) => (
            <span
              key={step.label}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-full transition-all ${
                step.done
                  ? 'border border-arc-success/30 bg-arc-success-dim text-arc-success'
                  : 'border border-arc-border-1 bg-arc-bg-3/50 text-arc-text-3'
              }`}
            >
              {step.done && (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
              {step.label}
            </span>
          ))}
        </div>

        <Link
          href="/onboarding"
          className="inline-flex items-center gap-1 mt-4 text-[13px] font-medium text-arc-info hover:text-arc-gold-1 transition-colors"
        >
          Continue setup
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quick Action Card
// ---------------------------------------------------------------------------

function QuickAction({ href, icon, label, description }: { href: string; icon: React.ReactNode; label: string; description: string }) {
  return (
    <Link href={href} className="group">
      <div className="dev-card-glow flex items-start gap-3 p-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 transition-all">
        <span className="mt-0.5 text-arc-text-3 group-hover:text-arc-gold-1 transition-colors">
          {icon}
        </span>
        <div>
          <p className="text-[13px] font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">
            {label}
          </p>
          <p className="text-[11px] text-arc-text-3 mt-0.5">{description}</p>
        </div>
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Dashboard Page
// ---------------------------------------------------------------------------

export default function DashboardPage() {
  const { developer, isLoading: devLoading } = useDeveloper();

  const {
    data: dashboard,
    isLoading: dashLoading,
    error,
  } = useApi<DeveloperDashboard>(
    () => devApi.getDashboard(developer!.developer_id),
    [developer?.developer_id],
  );

  const isLoading = devLoading || dashLoading;
  const chartData = generateLast7DaysData();

  // ── Loading state ──────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6 max-w-6xl">
        <div>
          <Skeleton width="200px" height="1.75rem" className="mb-2" />
          <Skeleton width="300px" height="1rem" />
        </div>
        <SkeletonKpiRow count={4} />
        <Skeleton variant="rectangular" height="260px" />
      </div>
    );
  }

  // ── Error state ────────────────────────────────────────────────────────
  if (error && !dashboard) {
    return (
      <div className="space-y-4 max-w-6xl">
        <h1 className="text-2xl font-bold text-arc-text-1">Dashboard</h1>
        <Card padding="md">
          <p className="text-sm text-arc-danger">{error}</p>
          <p className="mt-2 text-xs text-arc-text-3">
            Unable to load dashboard data. Please try again later.
          </p>
        </Card>
      </div>
    );
  }

  // ── KPI values ─────────────────────────────────────────────────────────
  const stats = dashboard?.stats;
  const usage = dashboard?.usage;

  const totalRequests = stats?.total_requests ?? 0;
  const successRate = stats && stats.total_requests > 0
    ? ((stats.successful_requests / stats.total_requests) * 100).toFixed(1)
    : '100.0';
  const avgLatency = stats?.avg_response_time_ms ?? 0;
  const quotaPct = stats?.quota_usage_percent ?? 0;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1">
            Welcome back{developer.company_name ? `, ${developer.company_name}` : ''}
          </h1>
          <p className="mt-1 text-sm text-arc-text-3">
            Here&apos;s what&apos;s happening with your API usage.
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-arc-success/30 bg-arc-success-dim text-arc-success">
            <span className="w-1.5 h-1.5 rounded-full bg-arc-success dev-pulse" />
            All Systems Operational
          </span>
        </div>
      </div>

      {/* ── Onboarding banner ───────────────────────────────────── */}
      {dashboard && <OnboardingBanner dashboard={dashboard} />}

      {/* ── KPI cards ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Requests"
          value={totalRequests.toLocaleString()}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
          }
        />
        <KpiCard
          label="Success Rate"
          value={`${successRate}%`}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          }
        />
        <KpiCard
          label="Avg Latency"
          value={`${avgLatency.toFixed(0)} ms`}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          }
        />
        <KpiCard
          label="Quota Used"
          value={`${quotaPct.toFixed(0)}%`}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            </svg>
          }
        />
      </div>

      {/* ── Usage chart ─────────────────────────────────────────── */}
      <UsageChart data={chartData} title="Request Volume (Last 7 Days)" />

      {/* ── Quick actions ───────────────────────────────────────── */}
      <div>
        <p className="text-xs font-semibold text-arc-text-3 uppercase tracking-[0.1em] mb-3">
          Quick Actions
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <QuickAction
            href="/keys"
            label="Create API Key"
            description="Generate a new live or test API key"
            icon={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
              </svg>
            }
          />
          <QuickAction
            href="/webhooks/manage"
            label="Add Webhook"
            description="Subscribe to real-time event delivery"
            icon={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 16.98h-5.99c-1.1 0-1.95.68-2.95 1.76M2 12h4m0 0a4 4 0 1 1 4-4M6 12a4 4 0 1 0 4 4m8-8a4 4 0 1 1-4 4m4-4a4 4 0 1 0-4-4" />
              </svg>
            }
          />
          <QuickAction
            href="/docs"
            label="View Documentation"
            description="API reference, guides, and SDKs"
            icon={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z" />
              </svg>
            }
          />
        </div>
      </div>

      {/* ── API endpoint summary ──────────────────────────────── */}
      {usage && (
        <Card padding="md">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold text-arc-text-3 uppercase tracking-[0.1em]">
              This Month
            </p>
            <Link
              href="/dashboard/analytics"
              className="text-[12px] font-medium text-arc-info hover:text-arc-gold-1 transition-colors"
            >
              View Analytics
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-6">
            <div>
              <p className="text-2xl font-bold text-arc-text-1 tabular-nums">
                {(usage.total_requests ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-arc-text-3 mt-0.5">API calls this month</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-arc-text-1 tabular-nums">
                {((usage.total_bandwidth_bytes ?? 0) / 1_048_576).toFixed(1)} MB
              </p>
              <p className="text-[11px] text-arc-text-3 mt-0.5">Bandwidth consumed</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-arc-text-1 tabular-nums">
                {(usage.failed_requests ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-arc-text-3 mt-0.5">Errors</p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
