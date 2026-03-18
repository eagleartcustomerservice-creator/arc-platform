'use client';
export function GovernanceMetrics({ autoRefresh = false, refreshInterval = 60000 }) {
  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-6">
      <h2 className="text-xl font-semibold mb-4">Governance Metrics</h2>
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-gold-border">
          <div className="text-sm text-arc-gold-1 mb-1">Active Proposals</div>
          <div className="text-3xl font-bold text-arc-gold-3">0</div>
        </div>
        <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
          <div className="text-sm text-arc-success mb-1">Passed</div>
          <div className="text-3xl font-bold text-arc-success">0</div>
        </div>
        <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-danger">
          <div className="text-sm text-arc-danger mb-1">Failed</div>
          <div className="text-3xl font-bold text-arc-danger">0</div>
        </div>
        <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
          <div className="text-sm text-arc-info mb-1">Avg Participation</div>
          <div className="text-3xl font-bold text-arc-info">0%</div>
        </div>
      </div>
    </div>
  );
}
