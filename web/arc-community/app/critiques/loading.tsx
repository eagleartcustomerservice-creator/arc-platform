export default function CritiquesLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center justify-between"><div className="h-5 bg-arc-bg-3 rounded w-32" /><div className="h-8 bg-arc-bg-3 rounded-lg w-36" /></div>
      <div className="grid grid-cols-4 gap-2">{[1,2,3,4].map((i) => <div key={i} className="rounded-lg bg-arc-bg-3 h-14" />)}</div>
      {[1,2,3,4].map((i) => <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4"><div className="flex gap-4"><div className="w-16 h-16 rounded-lg bg-arc-bg-3" /><div className="flex-1"><div className="h-4 bg-arc-bg-3 rounded w-1/2 mb-2" /><div className="h-3 bg-arc-bg-3 rounded w-1/3 mb-2" /><div className="h-3 bg-arc-bg-3 rounded w-2/3" /></div></div></div>)}
    </div>
  );
}
