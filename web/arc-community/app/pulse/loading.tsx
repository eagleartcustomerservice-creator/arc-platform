export default function PulseLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center gap-3"><div className="h-5 bg-arc-bg-3 rounded w-16" /><div className="h-5 w-12 bg-arc-bg-3 rounded-full" /></div>
      <div className="grid grid-cols-4 gap-2">{[1,2,3,4].map((i) => <div key={i} className="rounded-lg bg-arc-bg-3 h-14" />)}</div>
      <div className="flex gap-2">{[1,2,3,4].map((i) => <div key={i} className="h-8 w-24 bg-arc-bg-3 rounded-lg" />)}</div>
      {[1,2,3,4,5,6].map((i) => <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3"><div className="flex gap-3"><div className="h-5 w-10 bg-arc-bg-3 rounded" /><div className="flex-1"><div className="h-4 bg-arc-bg-3 rounded w-2/3 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-1/3" /></div><div className="h-4 w-16 bg-arc-bg-3 rounded" /></div></div>)}
    </div>
  );
}
