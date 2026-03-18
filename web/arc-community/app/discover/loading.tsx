export default function DiscoverLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div><div className="h-5 bg-arc-bg-3 rounded w-20 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-48" /></div>
      <div className="h-10 bg-arc-bg-3 rounded-lg" />
      <div className="flex gap-1.5">{[1,2,3,4,5].map((i) => <div key={i} className="h-6 w-16 bg-arc-bg-3 rounded-full" />)}</div>
      <div className="rounded-xl bg-arc-bg-3 h-72" />
      <div className="rounded-xl bg-arc-bg-3 h-36" />
    </div>
  );
}
