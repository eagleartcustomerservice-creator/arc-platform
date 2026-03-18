export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4 py-4">
      {/* Compose bar skeleton */}
      <div className="h-12 rounded-xl bg-arc-bg-1 border border-arc-border-1 animate-pulse" />

      {/* Filter pills skeleton */}
      <div className="flex gap-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-7 w-20 rounded-full bg-arc-bg-2 animate-pulse" />
        ))}
      </div>

      {/* Post skeletons */}
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
          <div className="flex gap-3">
            <div className="w-10 space-y-2">
              <div className="h-4 bg-arc-bg-3 rounded" />
              <div className="h-4 bg-arc-bg-3 rounded" />
            </div>
            <div className="flex-1 space-y-2">
              <div className="h-3 bg-arc-bg-3 rounded w-1/3" />
              <div className="h-4 bg-arc-bg-3 rounded w-3/4" />
              <div className="h-3 bg-arc-bg-3 rounded w-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
