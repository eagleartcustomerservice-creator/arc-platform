export default function ValuationsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div><div className="h-5 bg-arc-bg-3 rounded w-28 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-56" /></div>
      <div className="grid grid-cols-4 gap-2">{[1,2,3,4].map((i) => <div key={i} className="rounded-lg bg-arc-bg-3 h-14" />)}</div>
      <div><div className="h-4 bg-arc-bg-3 rounded w-32 mb-3" />{[1,2,3].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-36 mb-3" />)}</div>
    </div>
  );
}
