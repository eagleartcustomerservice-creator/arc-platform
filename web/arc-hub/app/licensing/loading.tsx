export default function LicensingLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-40 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-4 w-64 bg-arc-bg-2 rounded animate-pulse" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center animate-pulse">
            <div className="h-6 w-12 bg-arc-bg-3 rounded mx-auto" />
            <div className="h-3 w-16 bg-arc-bg-2 rounded mx-auto mt-2" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
              <div className="flex items-center gap-4">
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
                  <div className="h-3 w-1/4 bg-arc-bg-2 rounded" />
                </div>
                <div className="h-5 w-20 bg-arc-bg-3 rounded-full" />
              </div>
            </div>
          ))}
        </div>
        <div className="h-64 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
      </div>
    </div>
  );
}
