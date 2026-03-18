export default function NotificationsLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-5 bg-arc-bg-3 rounded w-32" />
        <div className="h-3 bg-arc-bg-3 rounded w-20" />
      </div>
      <div className="flex gap-2">
        <div className="h-8 w-12 bg-arc-bg-3 rounded-lg" />
        <div className="h-8 w-16 bg-arc-bg-3 rounded-lg" />
      </div>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="flex items-start gap-3 px-3 py-3 rounded-xl">
          <div className="w-8 h-8 rounded-full bg-arc-bg-3 shrink-0" />
          <div className="flex-1">
            <div className="h-4 bg-arc-bg-3 rounded w-3/4 mb-1.5" />
            <div className="h-2.5 bg-arc-bg-3 rounded w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}
