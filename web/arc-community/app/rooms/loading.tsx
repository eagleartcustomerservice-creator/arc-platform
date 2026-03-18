export default function RoomsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between"><div className="h-5 bg-arc-bg-3 rounded w-24" /><div className="h-8 bg-arc-bg-3 rounded-lg w-28" /></div>
      <div><div className="h-4 bg-arc-bg-3 rounded w-16 mb-3" />{[1,2,3].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-36 mb-3" />)}</div>
      <div><div className="h-4 bg-arc-bg-3 rounded w-20 mb-3" />{[1,2,3].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-16 mb-2" />)}</div>
    </div>
  );
}
