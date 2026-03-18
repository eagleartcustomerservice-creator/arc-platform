import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <p className="text-6xl font-bold text-[var(--exchange-accent)] font-display mb-4">404</p>
      <h1 className="text-xl font-semibold text-arc-text-1 mb-2">Page Not Found</h1>
      <p className="text-sm text-arc-text-3 mb-6">The page you are looking for does not exist.</p>
      <Link
        href="/"
        className="px-6 py-2 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
      >
        Back to Home
      </Link>
    </div>
  );
}
