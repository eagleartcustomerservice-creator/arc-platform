export default function BookLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div>
        <div className="h-6 w-52 bg-arc-bg-3 rounded" />
        <div className="h-4 w-80 bg-arc-bg-3 rounded mt-2" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-64 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
    </div>
  );
}
