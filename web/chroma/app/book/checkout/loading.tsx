export default function CheckoutLoading() {
  return (
    <div className="mx-auto max-w-lg px-4 py-16 sm:px-6 space-y-8 animate-pulse">
      <div className="h-6 w-48 bg-arc-bg-3 rounded" />
      <div className="h-10 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
      <div className="h-48 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
      <div className="h-12 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
    </div>
  );
}
