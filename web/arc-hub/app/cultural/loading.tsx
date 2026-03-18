export default function CulturalLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-36 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-4 w-80 bg-arc-bg-2 rounded animate-pulse" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 animate-pulse">
              <div className="w-8 h-8 bg-arc-bg-3 rounded-full" />
              <div className="flex-1 space-y-1">
                <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
                <div className="h-3 w-1/4 bg-arc-bg-2 rounded" />
              </div>
              <div className="h-5 w-12 bg-arc-bg-3 rounded" />
            </div>
          ))}
        </div>
        <div className="h-48 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
      </div>
    </div>
  );
}
