export default function EventsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div>
        <div className="h-5 bg-arc-bg-3 rounded w-24 mb-2" />
        <div className="h-3 bg-arc-bg-3 rounded w-3/4" />
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 px-4 py-3">
            <div className="h-6 bg-arc-bg-3 rounded w-12 mx-auto mb-1" />
            <div className="h-2 bg-arc-bg-3 rounded w-16 mx-auto" />
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="h-8 w-12 bg-arc-bg-3 rounded-lg" />
        <div className="h-8 w-20 bg-arc-bg-3 rounded-lg" />
        <div className="h-8 w-12 bg-arc-bg-3 rounded-lg" />
      </div>

      <div className="rounded-xl border border-arc-gold-border bg-arc-bg-2 p-6">
        <div className="h-4 bg-arc-bg-3 rounded w-16 mb-2" />
        <div className="h-6 bg-arc-bg-3 rounded w-2/3 mb-2" />
        <div className="h-3 bg-arc-bg-3 rounded w-full mb-3" />
        <div className="flex gap-4">
          <div className="h-3 w-28 bg-arc-bg-3 rounded" />
          <div className="h-3 w-24 bg-arc-bg-3 rounded" />
        </div>
      </div>

      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <div className="flex gap-4">
            <div className="w-10 h-10 rounded-lg bg-arc-bg-3 shrink-0" />
            <div className="flex-1">
              <div className="h-4 bg-arc-bg-3 rounded w-1/2 mb-2" />
              <div className="h-3 bg-arc-bg-3 rounded w-3/4 mb-2" />
              <div className="flex gap-3">
                <div className="h-3 w-20 bg-arc-bg-3 rounded" />
                <div className="h-3 w-16 bg-arc-bg-3 rounded" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
