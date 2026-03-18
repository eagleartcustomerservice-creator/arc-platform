'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

// ── Error Boundary (class component — required by React) ──────────────────────

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** Custom fallback UI. Receives error + reset function. */
  fallback?: (props: { error: Error; reset: () => void }) => ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Log to console (will be picked up by Sentry when integrated)
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      if (this.props.fallback) {
        return this.props.fallback({ error: this.state.error, reset: this.reset });
      }
      return <DefaultErrorFallback error={this.state.error} reset={this.reset} />;
    }
    return this.props.children;
  }
}

// ── Default Fallback UI ───────────────────────────────────────────────────────

function DefaultErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex items-center justify-center min-h-[400px] p-8">
      <div className="max-w-md w-full text-center">
        {/* Icon */}
        <div className="mx-auto mb-6 w-16 h-16 rounded-full flex items-center justify-center"
          style={{ background: 'var(--arc-danger-dim)', border: '1px solid rgba(166,61,61,0.25)' }}>
          <svg className="w-8 h-8" style={{ color: 'var(--arc-danger)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
        </div>

        <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--arc-text-1)' }}>
          Something went wrong
        </h2>
        <p className="text-sm mb-1" style={{ color: 'var(--arc-text-3)' }}>
          An unexpected error occurred. You can try again or return to the dashboard.
        </p>
        <p className="text-xs font-mono mb-6 px-4 py-2 rounded-[var(--arc-radius-small)] break-all"
          style={{ color: 'var(--arc-danger)', background: 'var(--arc-danger-dim)' }}>
          {error.message}
        </p>

        <div className="flex items-center justify-center gap-3">
          <button
            onClick={reset}
            className="px-4 py-2 text-sm font-semibold rounded-[var(--arc-radius-button)] transition-colors"
            style={{
              background: 'var(--arc-gold-1)',
              color: 'var(--arc-black)',
            }}
          >
            Try Again
          </button>
          <button
            onClick={() => { window.location.href = '/'; }}
            className="px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] border transition-colors hover:bg-[var(--arc-bg-3)]"
            style={{
              borderColor: 'var(--arc-border-1)',
              color: 'var(--arc-text-2)',
            }}
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Next.js App Router error.tsx helper ───────────────────────────────────────
// Use this as the default export in each portal's app/error.tsx

export function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex items-center justify-center min-h-[60vh] p-8">
      <div className="max-w-md w-full text-center">
        <div className="mx-auto mb-6 w-16 h-16 rounded-full flex items-center justify-center"
          style={{ background: 'var(--arc-danger-dim)', border: '1px solid rgba(166,61,61,0.25)' }}>
          <svg className="w-8 h-8" style={{ color: 'var(--arc-danger)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
        </div>
        <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--arc-text-1)' }}>Something went wrong</h2>
        <p className="text-sm mb-6" style={{ color: 'var(--arc-text-3)' }}>
          {error.message || 'An unexpected error occurred.'}
        </p>
        <button
          onClick={reset}
          className="px-5 py-2.5 text-sm font-semibold rounded-[var(--arc-radius-button)] transition-colors"
          style={{ background: 'var(--arc-gold-1)', color: 'var(--arc-black)' }}
        >
          Try Again
        </button>
      </div>
    </div>
  );
}

// ── Next.js App Router not-found.tsx helper ───────────────────────────────────

export function PageNotFound() {
  return (
    <div className="flex items-center justify-center min-h-[60vh] p-8">
      <div className="max-w-md w-full text-center">
        <p className="text-6xl font-display font-bold mb-4" style={{ color: 'var(--arc-gold-1)' }}>404</p>
        <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--arc-text-1)' }}>Page not found</h2>
        <p className="text-sm mb-6" style={{ color: 'var(--arc-text-3)' }}>
          The page you're looking for doesn't exist or has been moved.
        </p>
        <a
          href="/"
          className="inline-flex px-5 py-2.5 text-sm font-semibold rounded-[var(--arc-radius-button)] transition-colors"
          style={{ background: 'var(--arc-gold-1)', color: 'var(--arc-black)' }}
        >
          Back to Dashboard
        </a>
      </div>
    </div>
  );
}
