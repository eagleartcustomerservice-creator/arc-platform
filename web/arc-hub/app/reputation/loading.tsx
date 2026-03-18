export default function ReputationLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-32 bg-arc-bg-3 rounded animate-pulse" />
          <div className="h-4 w-56 bg-arc-bg-2 rounded animate-pulse" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3">
              <div className="h-8 w-8 bg-arc-bg-3 rounded-full animate-pulse" />
              <div className="flex-1 space-y-1">
                <div className="h-4 w-1/3 bg-arc-bg-3 rounded animate-pulse" />
                <div className="h-3 w-1/4 bg-arc-bg-2 rounded animate-pulse" />
              </div>
              <div className="h-5 w-12 bg-arc-bg-3 rounded animate-pulse" />
            </div>
          ))}
        </div>
        <div className="space-y-4">
          <div className="h-48 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
          <div className="h-32 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
        </div>
      </div>
    </div>
  );
}
