export default function WorldLoading() {
  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1">
      {/* Header skeleton */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1">
        <div className="flex items-center gap-3">
          <div className="h-4 w-28 rounded bg-arc-bg-3 animate-pulse" />
          <div className="h-3 w-16 rounded bg-arc-bg-3 animate-pulse" />
        </div>
      </div>

      {/* Score dashboard skeleton */}
      <div className="grid grid-cols-4 gap-3 p-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-24 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 animate-pulse" />
        ))}
      </div>

      {/* Main content skeleton */}
      <div className="flex-1 flex gap-3 px-3 pb-3 min-h-0">
        {/* Leaderboards */}
        <div className="flex-1 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-6 rounded bg-arc-bg-3 animate-pulse" />
          ))}
        </div>

        {/* Trend explorer */}
        <div className="flex-[2] rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4">
          <div className="h-8 w-64 rounded bg-arc-bg-3 animate-pulse mb-4" />
          <div className="h-48 rounded bg-arc-bg-3 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
