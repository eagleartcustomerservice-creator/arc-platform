export default function IntakeLoading() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 space-y-6 animate-pulse">
      <div className="h-6 w-48 bg-arc-bg-3 rounded" />
      <div className="space-y-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
    </div>
  );
}
