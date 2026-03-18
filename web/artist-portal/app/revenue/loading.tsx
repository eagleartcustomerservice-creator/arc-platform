export default function RevenueLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div>
        <div className="h-6 w-48 bg-arc-bg-3 rounded" />
        <div className="h-4 w-72 bg-arc-bg-3 rounded mt-2" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-24 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
      <div className="h-64 bg-arc-bg-3 rounded-[var(--arc-radius-panel)]" />
    </div>
  );
}
