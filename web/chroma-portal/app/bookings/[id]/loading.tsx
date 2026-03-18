export default function BookingDetailLoading() {
  return (
    <div className="space-y-8 animate-pulse max-w-3xl">
      <div>
        <div className="h-4 w-24 bg-arc-bg-3 rounded" />
        <div className="flex items-center gap-3 mt-2">
          <div className="h-6 w-48 bg-arc-bg-3 rounded" />
          <div className="h-5 w-20 bg-arc-bg-3 rounded-full" />
        </div>
        <div className="h-3 w-24 bg-arc-bg-3 rounded mt-1" />
      </div>
      <div className="h-56 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
      <div className="h-40 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
      <div className="h-12 w-48 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
    </div>
  );
}
