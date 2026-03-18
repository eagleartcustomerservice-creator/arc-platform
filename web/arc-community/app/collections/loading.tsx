export default function CollectionsLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center justify-between"><div className="h-5 bg-arc-bg-3 rounded w-24" /><div className="h-8 bg-arc-bg-3 rounded-lg w-32" /></div>
      <div className="rounded-xl bg-arc-bg-3 h-28" />
      <div className="flex gap-2">{[1,2,3,4].map((i) => <div key={i} className="h-8 w-24 bg-arc-bg-3 rounded-lg" />)}</div>
      {[1,2,3,4].map((i) => <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4"><div className="flex gap-3"><div className="w-20 h-20 rounded-lg bg-arc-bg-3" /><div className="flex-1"><div className="h-4 bg-arc-bg-3 rounded w-1/2 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-1/3 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-full" /></div></div></div>)}
    </div>
  );
}
