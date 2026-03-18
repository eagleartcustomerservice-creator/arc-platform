export default function WorkspaceDetailLoading() {
  return (
    <div className="space-y-6">
      <div className="h-4 w-24 bg-arc-bg-2 rounded animate-pulse" />
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6 space-y-4">
        <div className="h-7 w-1/3 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-4 w-2/3 bg-arc-bg-2 rounded animate-pulse" />
        <div className="flex gap-3">
          <div className="h-6 w-20 bg-arc-bg-3 rounded-full animate-pulse" />
          <div className="h-6 w-20 bg-arc-bg-3 rounded-full animate-pulse" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
          ))}
        </div>
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
