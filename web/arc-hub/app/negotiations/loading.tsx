export default function NegotiationsLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-48 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-4 w-72 bg-arc-bg-2 rounded animate-pulse" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center animate-pulse">
            <div className="h-6 w-10 bg-arc-bg-3 rounded mx-auto" />
            <div className="h-3 w-16 bg-arc-bg-2 rounded mx-auto mt-2" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
            <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
            <div className="h-3 w-1/2 bg-arc-bg-2 rounded mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
