export default function IntakeLoading() {
  return (
    <div className="space-y-6 animate-pulse max-w-2xl mx-auto">
      <div>
        <div className="h-4 w-16 bg-arc-bg-3 rounded" />
        <div className="h-6 w-48 bg-arc-bg-3 rounded mt-2" />
        <div className="h-4 w-64 bg-arc-bg-3 rounded mt-1" />
      </div>
      <div className="space-y-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-14 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
      <div className="h-12 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
    </div>
  );
}
