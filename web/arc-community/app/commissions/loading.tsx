export default function CommissionsLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center justify-between"><div className="h-5 bg-arc-bg-3 rounded w-36" /><div className="h-8 bg-arc-bg-3 rounded-lg w-28" /></div>
      <div className="flex gap-2"><div className="h-8 w-28 bg-arc-bg-3 rounded-lg" /><div className="h-8 w-28 bg-arc-bg-3 rounded-lg" /></div>
      {[1,2,3,4].map((i) => <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4"><div className="h-3 bg-arc-bg-3 rounded w-24 mb-2" /><div className="h-4 bg-arc-bg-3 rounded w-2/3 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-full mb-3" /><div className="h-3 bg-arc-bg-3 rounded w-1/3" /></div>)}
    </div>
  );
}
