export default function RipLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Header skeleton */}
      <div className="flex items-center justify-between">
        <div className="h-8 w-48 rounded-lg bg-arc-bg-2" />
        <div className="h-8 w-32 rounded-lg bg-arc-bg-2" />
      </div>

      {/* Queue stats grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-4"
          >
            <div className="h-8 w-16 rounded bg-arc-bg-3 mb-2" />
            <div className="h-4 w-20 rounded bg-arc-bg-3" />
          </div>
        ))}
      </div>

      {/* Table skeleton */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] overflow-hidden">
        <div className="h-10 bg-arc-bg-3 border-b border-[var(--arc-border-1)]" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-12 border-b border-[var(--arc-border-1)] flex items-center gap-4 px-4"
          >
            <div className="h-4 w-32 rounded bg-arc-bg-3" />
            <div className="h-5 w-20 rounded-full bg-arc-bg-3" />
            <div className="h-4 w-48 rounded bg-arc-bg-3 flex-1" />
            <div className="h-4 w-16 rounded bg-arc-bg-3" />
          </div>
        ))}
      </div>
    </div>
  );
}
