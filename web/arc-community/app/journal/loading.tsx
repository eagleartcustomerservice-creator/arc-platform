export default function JournalLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center justify-between">
        <div><div className="h-5 bg-arc-bg-3 rounded w-32 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-56" /></div>
        <div className="h-8 bg-arc-bg-3 rounded-lg w-28" />
      </div>
      <div className="flex gap-2"><div className="h-8 w-20 bg-arc-bg-3 rounded-lg" /><div className="h-8 w-20 bg-arc-bg-3 rounded-lg" /><div className="h-8 w-16 bg-arc-bg-3 rounded-lg" /></div>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <div className="flex items-center gap-2 mb-2"><div className="w-7 h-7 rounded-full bg-arc-bg-3" /><div className="h-3 w-20 bg-arc-bg-3 rounded" /><div className="h-2.5 w-10 bg-arc-bg-3 rounded" /></div>
          <div className="h-4 bg-arc-bg-3 rounded w-2/3 mb-2" />
          <div className="flex gap-2 mb-2"><div className="h-20 flex-1 rounded-lg bg-arc-bg-3" /><div className="h-20 w-20 rounded-lg bg-arc-bg-3" /></div>
          <div className="h-3 bg-arc-bg-3 rounded w-full mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-3/4" />
        </div>
      ))}
    </div>
  );
}
