export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-6 animate-pulse">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-arc-bg-3" />
          <div className="space-y-2">
            <div className="h-5 w-40 bg-arc-bg-3 rounded" />
            <div className="h-3 w-24 bg-arc-bg-3 rounded" />
          </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-16 bg-arc-bg-3 rounded-lg" />
          ))}
        </div>
      </div>
      <div className="h-4 w-32 bg-arc-bg-3 rounded animate-pulse" />
      {[1, 2].map((i) => (
        <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
          <div className="flex gap-3">
            <div className="w-10 space-y-2">
              <div className="h-4 bg-arc-bg-3 rounded" />
              <div className="h-4 bg-arc-bg-3 rounded" />
            </div>
            <div className="flex-1 space-y-2">
              <div className="h-3 bg-arc-bg-3 rounded w-1/3" />
              <div className="h-4 bg-arc-bg-3 rounded w-3/4" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
