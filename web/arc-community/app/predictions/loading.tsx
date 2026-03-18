export default function PredictionsLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div><div className="h-5 bg-arc-bg-3 rounded w-24 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-48" /></div>
      <div className="grid grid-cols-4 gap-2">{[1,2,3,4].map((i) => <div key={i} className="rounded-lg bg-arc-bg-3 h-14" />)}</div>
      {[1,2,3].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-40" />)}
    </div>
  );
}
