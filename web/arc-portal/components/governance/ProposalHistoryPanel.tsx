'use client';
export function ProposalHistoryPanel({ autoRefresh = false, refreshInterval = 60000 }) {
  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-8">
      <h2 className="text-xl font-semibold mb-2">Proposal History</h2>
      <p className="text-arc-text-2">Past proposals and results</p>
    </div>
  );
}
