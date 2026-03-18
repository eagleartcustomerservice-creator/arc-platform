export default function ThreadDetailLoading() {
  return (
    <div className="space-y-6">
      <div className="h-4 w-24 bg-arc-bg-2 rounded animate-pulse" />
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-6 w-16 bg-arc-bg-3 rounded-full animate-pulse" />
          <div className="h-6 w-16 bg-arc-bg-3 rounded-full animate-pulse" />
        </div>
        <div className="h-7 w-2/3 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-16 w-full bg-arc-bg-2 rounded animate-pulse" />
        <div className="flex gap-4">
          <div className="h-4 w-20 bg-arc-bg-2 rounded animate-pulse" />
          <div className="h-4 w-20 bg-arc-bg-2 rounded animate-pulse" />
        </div>
      </div>
      <div className="space-y-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-2">
            <div className="h-4 w-24 bg-arc-bg-2 rounded animate-pulse" />
            <div className="h-12 w-full bg-arc-bg-2 rounded animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
