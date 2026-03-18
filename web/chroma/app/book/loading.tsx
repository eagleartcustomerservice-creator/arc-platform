export default function BookingLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 animate-pulse">
      <div className="h-8 w-64 bg-arc-bg-3 rounded mx-auto" />
      <div className="h-4 w-96 bg-arc-bg-3 rounded mx-auto mt-4" />
      <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-64 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        ))}
      </div>
    </div>
  );
}
