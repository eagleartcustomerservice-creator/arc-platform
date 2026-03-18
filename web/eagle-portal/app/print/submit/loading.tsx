export default function Loading() {
  return (
    <div className="animate-pulse space-y-6 p-6">
      {/* Header skeleton */}
      <div className="h-8 w-48 rounded bg-arc-bg-3" />
      <div className="h-4 w-72 rounded bg-arc-bg-3" />

      {/* Upload card skeleton */}
      <div className="rounded-xl border border-arc-border-1 p-6 space-y-4">
        <div className="h-5 w-32 rounded bg-arc-bg-3" />
        <div className="h-40 rounded-xl border-2 border-dashed border-arc-border-2" />
      </div>

      {/* Configure card skeleton */}
      <div className="rounded-xl border border-arc-border-1 p-6 space-y-4">
        <div className="h-5 w-40 rounded bg-arc-bg-3" />
        <div className="h-10 w-full rounded bg-arc-bg-3" />
        <div className="h-10 w-full rounded bg-arc-bg-3" />
        <div className="h-10 w-full rounded bg-arc-bg-3" />
      </div>

      {/* Print card skeleton */}
      <div className="rounded-xl border border-arc-border-1 p-6 space-y-4">
        <div className="h-5 w-24 rounded bg-arc-bg-3" />
        <div className="h-12 w-48 rounded bg-arc-bg-3" />
      </div>
    </div>
  );
}
