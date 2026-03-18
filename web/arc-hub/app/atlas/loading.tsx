export default function AtlasLoading() {
  return (
    <div className="space-y-6">
      <div>
        <div className="h-6 w-48 bg-arc-bg-2 rounded animate-pulse" />
        <div className="h-4 w-80 bg-arc-bg-2 rounded animate-pulse mt-2" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-36 rounded-[var(--arc-radius-card)] bg-arc-bg-2 animate-pulse" />
        ))}
      </div>
    </div>
  );
}
