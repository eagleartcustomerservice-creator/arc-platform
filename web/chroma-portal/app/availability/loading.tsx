export default function AvailabilityLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div>
        <div className="h-6 w-32 bg-arc-bg-3 rounded" />
        <div className="h-4 w-64 bg-arc-bg-3 rounded mt-1" />
      </div>
      <div className="flex gap-2">
        <div className="h-9 w-36 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
        <div className="h-9 w-36 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
      </div>
      <div className="space-y-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-14 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
    </div>
  );
}
