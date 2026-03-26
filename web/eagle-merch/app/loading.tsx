export default function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--merch-bg)' }}>
      <div className="flex flex-col items-center gap-4">
        <div
          className="w-10 h-10 rounded-full border-4 border-t-transparent animate-spin"
          style={{ borderColor: 'var(--merch-border)', borderTopColor: 'var(--merch-accent)' }}
          role="status"
          aria-label="Loading"
        />
        <p className="text-sm font-medium" style={{ color: 'var(--merch-text-secondary)' }}>
          Loading…
        </p>
      </div>
    </div>
  );
}
