'use client';

/**
 * ARC SessionError — Styled session expiration / auth error states
 *
 * Used when a token refresh fails or session is invalidated.
 */

export interface SessionErrorProps {
  type?: 'expired' | 'revoked' | 'error';
  message?: string;
  loginPath?: string;
}

const errorContent: Record<string, { title: string; description: string }> = {
  expired: {
    title: 'Session Expired',
    description: 'Your session has timed out. Please sign in again to continue.',
  },
  revoked: {
    title: 'Session Revoked',
    description: 'Your session was ended by an administrator. Please sign in again.',
  },
  error: {
    title: 'Authentication Error',
    description: 'An error occurred with your session. Please try signing in again.',
  },
};

export function SessionError({ type = 'expired', message, loginPath = '/login' }: SessionErrorProps) {
  const content = errorContent[type] || errorContent.error;

  return (
    <div className="min-h-screen bg-arc-black flex flex-col items-center justify-center px-4">
      {/* Subtle ambient glow */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-[400px] h-[400px] rounded-full bg-arc-warning-dim/20 blur-[100px]" />
      </div>

      <div className="relative text-center max-w-sm">
        {/* Icon */}
        <div className="w-14 h-14 rounded-full bg-arc-warning-dim border border-arc-warning/30 flex items-center justify-center mx-auto mb-5">
          <svg className="w-7 h-7 text-arc-warning" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>

        <h1 className="text-xl font-semibold text-arc-text-1 font-display mb-2">{content.title}</h1>
        <p className="text-sm text-arc-text-2 mb-2">{message || content.description}</p>

        <a
          href={loginPath}
          className="inline-flex items-center mt-4 px-6 py-2.5 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow transition-all duration-[var(--arc-transition-fast)] arc-glint"
        >
          Sign In Again
        </a>
      </div>
    </div>
  );
}

export default SessionError;
