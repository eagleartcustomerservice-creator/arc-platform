export default function BookingsLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="flex items-center justify-between">
        <div>
          <div className="h-6 w-32 bg-arc-bg-3 rounded" />
          <div className="h-4 w-56 bg-arc-bg-3 rounded mt-1" />
        </div>
        <div className="h-6 w-16 bg-arc-bg-3 rounded-full" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-20 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
      <div className="flex gap-2">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-8 w-20 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
        ))}
      </div>
      <div className="space-y-2">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
    </div>
  );
}
