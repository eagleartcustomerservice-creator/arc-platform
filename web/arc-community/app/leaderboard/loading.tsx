export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div>
        <div className="h-6 w-52 bg-arc-bg-3 rounded animate-pulse mb-1" />
        <div className="h-4 w-80 bg-arc-bg-3 rounded animate-pulse" />
      </div>
      <div className="flex gap-1 p-1 bg-arc-bg-1 rounded-lg border border-arc-border-1">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="h-7 w-16 bg-arc-bg-3 rounded-md animate-pulse" />
        ))}
      </div>
      {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3 rounded-xl bg-arc-bg-1 border border-arc-border-1 animate-pulse">
          <div className="w-8 h-8 rounded-full bg-arc-bg-3" />
          <div className="flex-1">
            <div className="h-4 bg-arc-bg-3 rounded w-1/3" />
          </div>
          <div className="h-4 w-12 bg-arc-bg-3 rounded" />
        </div>
      ))}
    </div>
  );
}
