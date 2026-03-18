export default function AssetPassportsLoading() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black animate-pulse">
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="h-10 bg-arc-bg-3 rounded w-1/3 mb-4" />
          <div className="h-5 bg-arc-bg-2 rounded w-2/3" />
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-8">
        <div className="h-16 bg-arc-bg-2 rounded-[var(--arc-radius-button)]" />
        <div className="h-96 bg-arc-bg-2 rounded-[var(--arc-radius-button)]" />
      </div>
    </div>
  );
}
