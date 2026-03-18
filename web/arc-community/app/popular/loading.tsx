export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div>
        <div className="h-6 w-24 bg-arc-bg-3 rounded animate-pulse mb-1" />
        <div className="h-4 w-64 bg-arc-bg-3 rounded animate-pulse" />
      </div>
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
