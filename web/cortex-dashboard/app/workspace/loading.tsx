export default function WorkspaceLoading() {
  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1">
      {/* Header skeleton */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1">
        <div className="flex items-center gap-3">
          <div className="h-4 w-28 rounded bg-arc-bg-3 animate-pulse" />
          <div className="h-3 w-48 rounded bg-arc-bg-3 animate-pulse" />
        </div>
      </div>

      {/* Main content skeleton */}
      <div className="flex-1 flex min-h-0">
        {/* Canvas skeleton */}
        <div className="flex-1 relative">
          <div className="absolute inset-4 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/40 flex items-center justify-center">
            <div className="relative w-64 h-64">
              {[...Array(6)].map((_, i) => (
                <div
                  key={i}
                  className="absolute w-12 h-12 rounded-full bg-arc-bg-3 animate-pulse"
                  style={{
                    left: `${50 + 40 * Math.cos((i * Math.PI * 2) / 6)}%`,
                    top: `${50 + 40 * Math.sin((i * Math.PI * 2) / 6)}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right sidebar skeleton */}
        <div className="w-80 border-l border-arc-border-1 bg-arc-bg-2/40 p-4 space-y-3">
          <div className="flex gap-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-8 flex-1 rounded bg-arc-bg-3 animate-pulse" />
            ))}
          </div>
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-12 rounded bg-arc-bg-3 animate-pulse" />
          ))}
        </div>
      </div>

      {/* Chat bar skeleton */}
      <div className="h-14 border-t border-arc-border-1 px-4 py-2">
        <div className="h-full rounded bg-arc-bg-3 animate-pulse" />
      </div>
    </div>
  );
}
