export default function TrendsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div><div className="h-5 bg-arc-bg-3 rounded w-28 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-36" /></div>
      <div className="rounded-xl bg-arc-bg-3 h-28" />
      <div className="grid grid-cols-2 gap-3">{[1,2,3,4].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-44" />)}</div>
      <div className="rounded-xl bg-arc-bg-3 h-20" />
    </div>
  );
}
