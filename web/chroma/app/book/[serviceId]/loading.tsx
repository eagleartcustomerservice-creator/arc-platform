export default function CalendarLoading() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-8 animate-pulse">
      {/* Header skeleton */}
      <div>
        <div className="h-4 w-24 bg-arc-bg-3 rounded" />
        <div className="h-7 w-48 bg-arc-bg-3 rounded mt-2" />
        <div className="h-4 w-32 bg-arc-bg-3 rounded mt-1" />
      </div>

      {/* Calendar skeleton */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 space-y-3">
        <div className="flex justify-between items-center">
          <div className="h-4 w-4 bg-arc-bg-3 rounded" />
          <div className="h-4 w-32 bg-arc-bg-3 rounded" />
          <div className="h-4 w-4 bg-arc-bg-3 rounded" />
        </div>
        <div className="grid grid-cols-7 gap-1">
          {[...Array(7)].map((_, i) => (
            <div key={`hdr-${i}`} className="h-4 bg-arc-bg-3 rounded mx-auto w-6" />
          ))}
          {[...Array(35)].map((_, i) => (
            <div key={i} className="h-10 bg-arc-bg-3 rounded" />
          ))}
        </div>
      </div>

      {/* Time slots skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-20 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
    </div>
  );
}
