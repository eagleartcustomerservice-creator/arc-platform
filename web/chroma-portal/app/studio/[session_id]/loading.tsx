export default function StudioLoading() {
  return (
    <div className="flex h-[calc(100vh-var(--arc-topbar-height))] items-center justify-center bg-arc-black">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-arc-border-2 border-t-arc-gold-1" />
        <p className="text-sm text-arc-text-3">Loading studio session...</p>
      </div>
    </div>
  );
}
