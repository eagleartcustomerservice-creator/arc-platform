export default function Loading() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="h-4 w-40 bg-arc-bg-3 rounded animate-pulse" />
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-6 space-y-3 animate-pulse">
        <div className="h-3 bg-arc-bg-3 rounded w-1/4" />
        <div className="h-6 bg-arc-bg-3 rounded w-3/4" />
        <div className="h-24 bg-arc-bg-3 rounded w-full" />
      </div>
      <div className="h-24 rounded-xl border border-arc-border-1 bg-arc-bg-1 animate-pulse" />
      {[1, 2, 3].map((i) => (
        <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 space-y-2 animate-pulse">
          <div className="h-3 bg-arc-bg-3 rounded w-1/4" />
          <div className="h-14 bg-arc-bg-3 rounded w-full" />
        </div>
      ))}
    </div>
  );
}
