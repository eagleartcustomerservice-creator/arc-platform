export default function InvitationsLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-32 bg-arc-bg-3 rounded animate-pulse" />
          <div className="h-4 w-56 bg-arc-bg-2 rounded animate-pulse" />
        </div>
        <div className="h-9 w-36 bg-arc-bg-3 rounded-[var(--arc-radius-button)] animate-pulse" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="h-4 w-32 bg-arc-bg-3 rounded" />
                <div className="h-5 w-16 bg-arc-bg-3 rounded-full" />
                <div className="ml-auto h-5 w-16 bg-arc-bg-3 rounded-full" />
              </div>
            </div>
          ))}
        </div>
        <div className="h-48 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
      </div>
    </div>
  );
}
