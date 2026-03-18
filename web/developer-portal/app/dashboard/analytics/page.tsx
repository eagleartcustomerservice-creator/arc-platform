'use client';

import { useState, useMemo } from 'react';
import { useApi } from '@arc/shared/hooks/useApi';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { Card } from '@arc/shared/components/Card';
import { Tabs } from '@arc/shared/components/Tabs';
import { BarChart, MiniBar } from '@arc/shared/components/Chart';
import { SkeletonKpiRow, Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../../hooks/useDeveloper';
import { devApi } from '../../../lib/api';
import type { ApiUsageMonthly } from '../../../lib/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Generate month tab items for the current month + 5 previous. */
function buildMonthTabs(): { id: string; label: string; year: number; month: number }[] {
  const tabs: { id: string; label: string; year: number; month: number }[] = [];
  const now = new Date();

  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth() + 1; // 1-indexed
    const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    tabs.push({ id: `${year}-${month}`, label, year, month });
  }

  return tabs;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

// ---------------------------------------------------------------------------
// Analytics Page
// ---------------------------------------------------------------------------

export default function AnalyticsPage() {
  const { developer, isLoading: devLoading } = useDeveloper();
  const monthTabs = useMemo(() => buildMonthTabs(), []);
  const [selectedTab, setSelectedTab] = useState(monthTabs[0].id);

  const selectedMonth = monthTabs.find((t) => t.id === selectedTab) ?? monthTabs[0];

  // Fetch usage for the selected month
  const {
    data: usage,
    isLoading: usageLoading,
    error: usageError,
  } = useApi<ApiUsageMonthly | null>(
    () =>
      developer
        ? devApi.getMonthlyUsage(developer.developer_id, selectedMonth.year, selectedMonth.month)
        : Promise.resolve(null),
    [developer?.developer_id, selectedMonth.year, selectedMonth.month],
  );

  // Fetch all 6 months for the comparison chart
  const {
    data: allMonths,
    isLoading: allMonthsLoading,
  } = useApi<(ApiUsageMonthly | null)[]>(
    () =>
      developer
        ? Promise.all(
            monthTabs.map((t) =>
              devApi
                .getMonthlyUsage(developer.developer_id, t.year, t.month)
                .catch(() => null),
            ),
          )
        : Promise.resolve([]),
    [developer?.developer_id],
  );

  const isLoading = devLoading || usageLoading;

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6">
        <div>
          <Skeleton width="260px" height="1.75rem" className="mb-2" />
          <Skeleton width="160px" height="1rem" />
        </div>
        <Skeleton width="100%" height="2.5rem" />
        <SkeletonKpiRow count={4} />
        <Skeleton variant="rectangular" height="200px" />
      </div>
    );
  }

  // ── KPI values ───────────────────────────────────────────────────────
  const totalReq = usage?.total_requests ?? 0;
  const successReq = usage?.successful_requests ?? 0;
  const failedReq = usage?.failed_requests ?? 0;
  const bandwidth = usage?.total_bandwidth_bytes ?? 0;
  const quota = developer.monthly_quota;
  const quotaPct = quota > 0 ? (totalReq / quota) * 100 : 0;
  const overage = usage?.overage_requests ?? 0;
  const overageCost = usage?.overage_cost_cents ?? 0;
  const avgResponseTime = usage?.avg_response_time_ms ?? 0;

  // Quota bar color
  const quotaBarColor = quotaPct >= 95
    ? 'var(--arc-danger)'
    : quotaPct >= 80
      ? 'var(--arc-warning)'
      : 'var(--arc-gold-1)';

  // Build bar chart data (last 6 months, reversed to chronological order)
  const barData = (allMonths ?? [])
    .map((m, i) => ({
      label: monthTabs[i].label,
      value: m?.total_requests ?? 0,
    }))
    .reverse();

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1">Usage & Analytics</h1>
        <p className="mt-1 text-sm text-arc-text-2">
          Monitor API consumption, quotas, and performance.
        </p>
      </div>

      {/* ── Month selector ──────────────────────────────────────── */}
      <Tabs
        tabs={monthTabs.map((t) => ({ id: t.id, label: t.label }))}
        value={selectedTab}
        onChange={setSelectedTab}
        variant="pills"
        size="sm"
      />

      {/* ── Error state ─────────────────────────────────────────── */}
      {usageError && !usage && (
        <Card padding="md">
          <p className="text-sm text-arc-text-3">
            No usage data available for {selectedMonth.label}.
          </p>
        </Card>
      )}

      {/* ── Usage KPIs ──────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Requests"
          value={formatCompact(totalReq)}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
          }
        />
        <KpiCard
          label="Successful"
          value={formatCompact(successReq)}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          }
        />
        <KpiCard
          label="Failed"
          value={formatCompact(failedReq)}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          }
        />
        <KpiCard
          label="Bandwidth"
          value={formatBytes(bandwidth)}
          icon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          }
        />
      </div>

      {/* ── Quota bar ───────────────────────────────────────────── */}
      <Card padding="md">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-arc-text-1">Quota Usage</p>
          <span className="text-xs tabular-nums text-arc-text-3">
            {totalReq.toLocaleString()} / {quota.toLocaleString()} requests
          </span>
        </div>
        <MiniBar
          value={Math.min(quotaPct, 100)}
          max={100}
          color={quotaBarColor}
          showValue
          height={8}
        />

        {overage > 0 && (
          <div className="mt-3 rounded-[var(--arc-radius-card)] border border-arc-warning/30 bg-[rgba(236,173,62,0.08)] p-3">
            <p className="text-sm font-semibold text-arc-warning">
              Overage: {overage.toLocaleString()} requests
            </p>
            <p className="mt-0.5 text-xs text-arc-text-3">
              Estimated additional cost: ${(overageCost / 100).toFixed(2)}
            </p>
          </div>
        )}
      </Card>

      {/* ── Monthly comparison ──────────────────────────────────── */}
      <Card padding="md">
        <p className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide mb-4">
          Monthly Comparison (Last 6 Months)
        </p>
        <div className="overflow-x-auto">
          {allMonthsLoading ? (
            <Skeleton variant="rectangular" height="200px" />
          ) : (
            <BarChart
              data={barData}
              width={640}
              height={220}
              color="var(--arc-gold-1)"
              showValues
            />
          )}
        </div>
      </Card>

      {/* ── Average response time ───────────────────────────────── */}
      <Card padding="md">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide">
              Average Response Time
            </p>
            <p className="mt-1 text-2xl font-bold text-arc-text-1 tabular-nums">
              {avgResponseTime.toFixed(0)} <span className="text-sm font-normal text-arc-text-3">ms</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide">
              Unique Endpoints
            </p>
            <p className="mt-1 text-2xl font-bold text-arc-text-1 tabular-nums">
              {usage?.unique_endpoints ?? 0}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
