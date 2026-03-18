export default function VerifyLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div><div className="h-5 bg-arc-bg-3 rounded w-40 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-48" /></div>
      <div className="rounded-xl bg-arc-bg-3 h-16" />
      <div className="grid grid-cols-3 gap-2">{[1,2,3].map((i) => <div key={i} className="rounded-lg bg-arc-bg-3 h-14" />)}</div>
      {[1,2,3].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-36" />)}
    </div>
  );
}
