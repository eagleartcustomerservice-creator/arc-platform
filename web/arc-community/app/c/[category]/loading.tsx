export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5 space-y-3 animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-4 h-4 rounded-full bg-arc-bg-3" />
          <div className="h-5 w-40 bg-arc-bg-3 rounded" />
        </div>
        <div className="h-3 w-3/4 bg-arc-bg-3 rounded" />
      </div>
      <div className="h-12 rounded-xl bg-arc-bg-1 border border-arc-border-1 animate-pulse" />
      {[1, 2, 3].map((i) => (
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
