export default function PassportLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--arc-bg-1, #0f0f0f)' }}>
      <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2, #333)" strokeWidth="3" />
        <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1, #c5a44e)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}
