export default function ChallengesLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div><div className="h-5 bg-arc-bg-3 rounded w-24 mb-1" /><div className="h-3 bg-arc-bg-3 rounded w-56" /></div>
      <div className="rounded-xl bg-arc-bg-3 h-48" />
      <div><div className="h-4 bg-arc-bg-3 rounded w-28 mb-3" /><div className="grid grid-cols-2 gap-3">{[1,2,3,4].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-32" />)}</div></div>
      <div><div className="h-4 bg-arc-bg-3 rounded w-24 mb-3" />{[1,2,3].map((i) => <div key={i} className="rounded-xl bg-arc-bg-3 h-16 mb-2" />)}</div>
    </div>
  );
}
