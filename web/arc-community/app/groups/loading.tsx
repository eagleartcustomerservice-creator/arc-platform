export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div className="h-6 w-24 bg-arc-bg-3 rounded animate-pulse" />
        <div className="h-8 w-28 bg-arc-bg-3 rounded-lg animate-pulse" />
      </div>
      <div className="h-4 w-2/3 bg-arc-bg-3 rounded animate-pulse" />
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5 animate-pulse">
          <div className="h-5 bg-arc-bg-3 rounded w-1/3 mb-2" />
          <div className="h-3 bg-arc-bg-3 rounded w-3/4 mb-3" />
          <div className="flex gap-3">
            <div className="h-5 w-16 bg-arc-bg-3 rounded-full" />
            <div className="h-5 w-20 bg-arc-bg-3 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
