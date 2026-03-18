'use client';

import { useDeveloperEcosystem } from '../../hooks/useDeveloperEcosystem';
import type { TopDeveloper, WebhookEndpoint } from '../../lib/developerTypes';

export default function DevelopersPage() {
  const { stats, usage, topDevelopers, webhookHealth, isLoading, error } = useDeveloperEcosystem();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Developer Ecosystem</h1>
        <p className="text-sm text-arc-text-3 mt-1">API usage, developer activity, and webhook health across the platform.</p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Accounts', value: stats.total_accounts },
            { label: 'Active', value: stats.active_accounts },
            { label: 'API Keys', value: stats.total_api_keys },
            { label: 'Live Keys', value: stats.live_api_keys },
            { label: 'Webhooks', value: stats.total_webhooks },
            { label: 'Active Hooks', value: stats.active_webhooks },
          ].map((item) => (
            <div key={item.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 text-center">
              <p className="text-lg font-bold text-arc-text-1">{item.value}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide mt-0.5">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Usage summary */}
      {usage && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Usage Summary</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-2xl font-bold text-arc-text-1">{usage.total_requests.toLocaleString()}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase mt-0.5">Total Requests</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-arc-success">{usage.successful_requests.toLocaleString()}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase mt-0.5">Successful</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-arc-danger">{usage.failed_requests.toLocaleString()}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase mt-0.5">Failed</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-arc-gold-1">{Math.round(usage.avg_response_time_ms)}ms</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase mt-0.5">Avg Response</p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Developers */}
        <div>
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Top Developers</h2>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-10 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
              ))}
            </div>
          ) : topDevelopers.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-arc-text-3">No developer activity yet.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {topDevelopers.map((dev: TopDeveloper, idx: number) => (
                <div key={dev.developer_id} className="flex items-center gap-3 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3">
                  <span className="w-5 h-5 rounded-full bg-arc-gold-dim flex items-center justify-center text-[0.625rem] font-bold text-arc-gold-1 shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-arc-text-1 truncate">{dev.company_name ?? dev.developer_id.slice(0, 8)}</p>
                    <p className="text-[0.625rem] text-arc-text-3">{dev.account_tier}</p>
                  </div>
                  <span className="text-xs font-semibold text-arc-text-2">{dev.total_requests.toLocaleString()} req</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Webhook Health */}
        <div>
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Webhook Health</h2>
          {!webhookHealth || webhookHealth.endpoints.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-arc-text-3">No webhook endpoints registered.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {webhookHealth.endpoints.map((ep: WebhookEndpoint) => (
                <div key={ep.endpoint_id} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${ep.status === 'active' ? 'bg-arc-success' : 'bg-arc-danger'}`} />
                    <p className="text-sm text-arc-text-1 truncate">{ep.url}</p>
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-[0.625rem] text-arc-text-3">{ep.company_name ?? 'Unknown'}</span>
                    {ep.failure_count > 0 && (
                      <span className="text-[0.625rem] text-arc-danger">{ep.failure_count} failures</span>
                    )}
                    {ep.last_triggered_at && (
                      <span className="text-[0.625rem] text-arc-text-3 ml-auto">
                        Last: {new Date(ep.last_triggered_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
