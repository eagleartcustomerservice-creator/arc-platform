export default function FieldLoading() {
  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1">
      {/* Header skeleton */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1">
        <div className="flex items-center gap-3">
          <div className="h-4 w-28 rounded bg-arc-bg-3 animate-pulse" />
          <div className="h-3 w-12 rounded bg-arc-bg-3 animate-pulse" />
        </div>
        <div className="flex items-center gap-4">
          <div className="h-3 w-16 rounded bg-arc-bg-3 animate-pulse" />
          <div className="h-3 w-16 rounded bg-arc-bg-3 animate-pulse" />
        </div>
      </div>

      {/* Main viewport skeleton */}
      <div className="flex-1 flex gap-3 p-3 min-h-0">
        {/* Constellation skeleton */}
        <div className="flex-1 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 flex items-center justify-center">
          <div className="relative w-72 h-72">
            <div className="absolute inset-0 rounded-full border border-arc-border-1 animate-pulse" />
            <div className="absolute inset-[25%] rounded-full border border-arc-border-1 animate-pulse" />
            <div className="absolute inset-[45%] rounded-full bg-arc-bg-3 animate-pulse" />
          </div>
        </div>

        {/* Pipeline skeleton */}
        <div className="w-[420px] shrink-0 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex gap-2 items-center">
              {[...Array(5)].map((_, j) => (
                <div key={j} className="h-8 flex-1 rounded bg-arc-bg-3 animate-pulse" />
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Economic strip skeleton */}
      <div className="flex items-stretch gap-px border-t border-arc-border-1 bg-arc-bg-1 h-20">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-center gap-1 border-r border-arc-border-1 last:border-r-0">
            <div className="h-2.5 w-16 rounded bg-arc-bg-3 animate-pulse" />
            <div className="h-5 w-10 rounded bg-arc-bg-3 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
