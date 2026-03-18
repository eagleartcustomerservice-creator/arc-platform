export default function DevelopersLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-52 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-4 w-72 bg-arc-bg-2 rounded animate-pulse" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 text-center animate-pulse">
            <div className="h-6 w-10 bg-arc-bg-3 rounded mx-auto" />
            <div className="h-3 w-14 bg-arc-bg-2 rounded mx-auto mt-2" />
          </div>
        ))}
      </div>
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
        <div className="h-4 w-32 bg-arc-bg-3 rounded mb-3" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i}>
              <div className="h-8 w-16 bg-arc-bg-3 rounded" />
              <div className="h-3 w-20 bg-arc-bg-2 rounded mt-2" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-10 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
          ))}
        </div>
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
