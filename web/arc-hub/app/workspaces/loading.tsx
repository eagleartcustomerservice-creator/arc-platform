export default function WorkspacesLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-40 bg-arc-bg-3 rounded animate-pulse" />
          <div className="h-4 w-64 bg-arc-bg-2 rounded animate-pulse" />
        </div>
        <div className="h-8 w-32 bg-arc-bg-3 rounded animate-pulse" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-3">
            <div className="h-5 w-3/4 bg-arc-bg-3 rounded animate-pulse" />
            <div className="h-4 w-full bg-arc-bg-2 rounded animate-pulse" />
            <div className="flex gap-4">
              <div className="h-4 w-16 bg-arc-bg-2 rounded animate-pulse" />
              <div className="h-4 w-16 bg-arc-bg-2 rounded animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
