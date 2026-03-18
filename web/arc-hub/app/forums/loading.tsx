export default function ForumsLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-36 bg-arc-bg-3 rounded animate-pulse" />
          <div className="h-4 w-72 bg-arc-bg-2 rounded animate-pulse" />
        </div>
        <div className="h-8 w-32 bg-arc-bg-3 rounded animate-pulse" />
      </div>
      <div className="flex gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-7 w-20 bg-arc-bg-2 rounded-full animate-pulse" />
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-2">
            <div className="flex items-center gap-3">
              <div className="h-5 w-3/5 bg-arc-bg-3 rounded animate-pulse" />
              <div className="h-5 w-16 bg-arc-bg-2 rounded-full animate-pulse" />
            </div>
            <div className="h-4 w-full bg-arc-bg-2 rounded animate-pulse" />
            <div className="flex gap-4">
              <div className="h-3 w-12 bg-arc-bg-2 rounded animate-pulse" />
              <div className="h-3 w-12 bg-arc-bg-2 rounded animate-pulse" />
              <div className="h-3 w-24 bg-arc-bg-2 rounded animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
