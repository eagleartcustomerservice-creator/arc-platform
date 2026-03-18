export default function ConfirmationLoading() {
  return (
    <div className="max-w-lg mx-auto text-center py-20 space-y-6 animate-pulse">
      <div className="h-16 w-16 bg-arc-bg-3 rounded-full mx-auto" />
      <div className="h-6 w-48 bg-arc-bg-3 rounded mx-auto" />
      <div className="h-4 w-32 bg-arc-bg-3 rounded mx-auto" />
      <div className="h-48 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
      <div className="h-12 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
    </div>
  );
}
