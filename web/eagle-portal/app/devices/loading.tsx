export default function DevicesLoading() {
  return (
    <div className="flex items-center justify-center h-64" role="status" aria-label="Loading devices">
      <div className="w-8 h-8 rounded-full border-2 border-arc-border-2 border-t-arc-gold-1 animate-spin" />
    </div>
  );
}
