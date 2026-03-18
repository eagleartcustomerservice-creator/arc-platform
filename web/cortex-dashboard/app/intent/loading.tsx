export default function IntentLoading() {
  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1">
      {/* Header skeleton */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1">
        <div className="flex items-center gap-3">
          <div className="h-4 w-28 rounded bg-arc-bg-3 animate-pulse" />
          <div className="h-3 w-16 rounded bg-arc-bg-3 animate-pulse" />
        </div>
      </div>

      {/* 3-panel skeleton */}
      <div className="flex-1 flex gap-3 p-3 min-h-0">
        {/* Chat panel */}
        <div className="w-80 shrink-0 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className={`h-10 rounded bg-arc-bg-3 animate-pulse ${i % 2 === 0 ? 'w-3/4' : 'w-full ml-auto'}`} />
          ))}
          <div className="h-10 rounded bg-arc-bg-3 animate-pulse mt-auto" />
        </div>

        {/* Strategy panel */}
        <div className="flex-1 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-4">
          <div className="h-8 w-40 rounded bg-arc-bg-3 animate-pulse mx-auto" />
          <div className="grid grid-cols-2 gap-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-32 rounded-[var(--arc-radius-panel)] bg-arc-bg-3 animate-pulse" />
            ))}
          </div>
        </div>

        {/* Execution panel */}
        <div className="w-72 shrink-0 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-16 rounded bg-arc-bg-3 animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
