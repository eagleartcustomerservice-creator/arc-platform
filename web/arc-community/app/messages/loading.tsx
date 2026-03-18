export default function MessagesLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-5 bg-arc-bg-3 rounded w-24" />
        <div className="h-8 bg-arc-bg-3 rounded-lg w-28" />
      </div>
      <div className="h-10 bg-arc-bg-3 rounded-lg" />
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <div className="w-9 h-9 rounded-full bg-arc-bg-3 shrink-0" />
          <div className="flex-1">
            <div className="h-4 bg-arc-bg-3 rounded w-1/3 mb-1.5" />
            <div className="h-3 bg-arc-bg-3 rounded w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
