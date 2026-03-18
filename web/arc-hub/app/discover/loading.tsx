export default function DiscoverLoading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-arc-text-3">Discovering art...</p>
      </div>
    </div>
  );
}
