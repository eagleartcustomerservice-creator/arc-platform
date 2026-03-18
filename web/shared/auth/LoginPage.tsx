'use client';

import { useState, type FormEvent } from 'react';

/**
 * ARC Login Template — Black/Gold cinematic login page
 *
 * Shared across all portals. Portal identity shown via props.
 * Gold primary CTA, muted error states, centered card on true-black bg.
 */

export interface LoginPageProps {
  /** Portal name shown in the identity badge */
  portal: string;
  /** Login handler — returns Promise that rejects on failure */
  onLogin: (identifier: string, password: string) => Promise<void>;
  /** Optional redirect after login */
  redirectTo?: string;
  /** Override identity input label (default: Person ID) */
  identifierLabel?: string;
  /** Override identity input placeholder */
  identifierPlaceholder?: string;
  /** Color theme — gold (default), purple, orange, or emerald */
  theme?: 'gold' | 'purple' | 'cyan' | 'orange' | 'emerald';
  /** Optional quick sign-in presets */
  quickActions?: Array<{
    label: string;
    identifier: string;
    password: string;
  }>;
}

const THEMES = {
  gold: {
    glow: 'bg-[#D6B15E]/30',
    badge: 'bg-arc-gold-dim border-arc-gold-border text-arc-gold-1',
    focus: 'focus:border-arc-gold-1',
    button: 'bg-arc-gold-1 hover:bg-arc-gold-2 text-arc-black shadow-gold-glow hover:shadow-gold-glow-lg',
    quickBorder: 'hover:border-arc-gold-border',
  },
  purple: {
    glow: 'bg-[#b17ce3]/30',
    badge: 'bg-[#b17ce3]/10 border-[#9d4edd] text-[#b17ce3]',
    focus: 'focus:border-[#b17ce3]',
    button: 'bg-[#9d4edd] hover:bg-[#b17ce3] text-white shadow-[0_0_20px_rgba(157,78,221,0.3)] hover:shadow-[0_0_30px_rgba(157,78,221,0.4)]',
    quickBorder: 'hover:border-[#9d4edd]',
  },
  cyan: {
    glow: 'bg-[#00b4d8]/30',
    badge: 'bg-[#00b4d8]/10 border-[#0077b6] text-[#00b4d8]',
    focus: 'focus:border-[#00b4d8]',
    button: 'bg-[#00b4d8] hover:bg-[#48cae4] text-arc-black shadow-[0_0_20px_rgba(0,180,216,0.3)] hover:shadow-[0_0_30px_rgba(0,180,216,0.4)]',
    quickBorder: 'hover:border-[#00b4d8]',
  },
  orange: {
    glow: 'bg-[#f77f00]/30',
    badge: 'bg-[#f77f00]/10 border-[#d62828] text-[#f77f00]',
    focus: 'focus:border-[#f77f00]',
    button: 'bg-[#f77f00] hover:bg-[#ff9e2c] text-arc-black shadow-[0_0_20px_rgba(247,127,0,0.3)] hover:shadow-[0_0_30px_rgba(247,127,0,0.4)]',
    quickBorder: 'hover:border-[#f77f00]',
  },
  emerald: {
    glow: 'bg-[#10b981]/30',
    badge: 'bg-[#10b981]/10 border-[#059669] text-[#10b981]',
    focus: 'focus:border-[#10b981]',
    button: 'bg-[#10b981] hover:bg-[#34d399] text-arc-black shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:shadow-[0_0_30px_rgba(16,185,129,0.4)]',
    quickBorder: 'hover:border-[#10b981]',
  },
} as const;

export function LoginPage({
  portal,
  onLogin,
  identifierLabel = 'Person ID',
  identifierPlaceholder = 'tech1',
  theme = 'gold',
  quickActions = [],
}: LoginPageProps) {
  const t = THEMES[theme];
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await onLogin(identifier, password);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-arc-black flex flex-col items-center justify-center px-4">
      {/* Subtle gold radial glow behind the card */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className={`w-[800px] h-[800px] rounded-full ${t.glow} blur-[150px]`} />
      </div>

      <div className="relative w-full max-w-sm">
        {/* Logo + portal badge */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">ARC</h1>
          <span className={`inline-flex mt-2 px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] border text-[0.625rem] font-semibold uppercase tracking-[0.1em] ${t.badge}`}>
            {portal}
          </span>
        </div>

        {/* Login card */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-6 shadow-panel arc-surface">
          <h2 className="text-lg font-semibold text-arc-text-1 mb-1">Sign in</h2>
          <p className="text-[0.8125rem] text-arc-text-3 mb-6">Enter your credentials to continue</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email */}
            <div className="space-y-1.5">
              <label htmlFor="identifier" className="block text-[0.8125rem] font-medium text-arc-text-2">
                {identifierLabel}
              </label>
              <input
                id="identifier"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                autoComplete="username"
                className={`w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 ${t.focus} focus:outline-none transition-colors`}
                placeholder={identifierPlaceholder}
              />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-[0.8125rem] font-medium text-arc-text-2">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className={`w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 ${t.focus} focus:outline-none transition-colors`}
                placeholder="Enter password"
              />
            </div>

            {/* Error */}
            {error && (
              <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-arc-danger-dim border border-arc-danger/30 text-[0.8125rem] text-arc-danger">
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-2.5 font-semibold text-sm rounded-[var(--arc-radius-button)] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-[var(--arc-transition-fast)] ${t.button}`}
            >
              {isLoading ? (
                <span className="inline-flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Signing in...
                </span>
              ) : (
                'Sign In'
              )}
            </button>

            {quickActions.length > 0 && (
              <div className="space-y-2 pt-1">
                {quickActions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    disabled={isLoading}
                    onClick={async () => {
                      setError(null);
                      setIsLoading(true);
                      try {
                        await onLogin(action.identifier, action.password);
                      } catch (err: unknown) {
                        setError(err instanceof Error ? err.message : 'Quick sign-in failed');
                      } finally {
                        setIsLoading(false);
                      }
                    }}
                    className={`w-full py-2 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 ${t.quickBorder} transition-colors disabled:opacity-40`}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-[0.6875rem] text-arc-text-3 mt-6">
          Authenticated Reproduction Certification
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
