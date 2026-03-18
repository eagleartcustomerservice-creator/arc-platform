'use client';
export function VotingPowerDistribution({ autoRefresh = false, refreshInterval = 60000 }) {
  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-8">
      <h2 className="text-xl font-semibold mb-2">Voting Power Distribution</h2>
      <p className="text-arc-text-2">Top shareholders by voting power</p>
    </div>
  );
}
