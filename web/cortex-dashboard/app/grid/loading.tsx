export default function GridLoading() {
  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1">
      {/* KPI strip skeleton */}
      <div className="flex items-stretch gap-px border-b border-arc-border-1 h-16">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-center gap-1 border-r border-arc-border-1 last:border-r-0">
            <div className="h-2.5 w-16 rounded bg-arc-bg-3 animate-pulse" />
            <div className="h-5 w-10 rounded bg-arc-bg-3 animate-pulse" />
          </div>
        ))}
      </div>

      {/* Main content skeleton */}
      <div className="flex-1 flex gap-3 p-3 min-h-0">
        {/* Pipeline skeleton */}
        <div className="flex-[3] rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex gap-3 items-center">
              {[...Array(4)].map((_, j) => (
                <div key={j} className="h-12 flex-1 rounded bg-arc-bg-3 animate-pulse" />
              ))}
            </div>
          ))}
        </div>

        {/* Right panel skeleton */}
        <div className="flex-[2] rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-14 rounded bg-arc-bg-3 animate-pulse" />
          ))}
        </div>
      </div>

      {/* Audit trail skeleton */}
      <div className="h-20 border-t border-arc-border-1 px-4 py-3">
        <div className="flex gap-4 overflow-hidden">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-10 w-48 shrink-0 rounded bg-arc-bg-3 animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
