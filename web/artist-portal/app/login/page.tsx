'use client';

import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

/**
 * Artist Portal Login — Session-based auth with MFA support.
 *
 * Uses httpOnly cookie sessions (no JWT in localStorage).
 * If MFA is enabled on the account, shows a TOTP code input step.
 */
export default function ArtistLoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, verifyMfa, mfaRequired, mfaChallengeId, mfaPersonId, error: authError } = useSessionAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const redirectTo = searchParams.get('redirect') || '/';

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await login(identifier, password);
      // If MFA is required, the hook sets mfaRequired=true
      // and we'll show the MFA input instead of redirecting
      if (!mfaRequired) {
        router.push(redirectTo);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleMfaVerify(e: FormEvent) {
    e.preventDefault();
    if (!mfaChallengeId || !mfaPersonId) return;

    setError(null);
    setIsLoading(true);

    try {
      await verifyMfa(mfaChallengeId, mfaCode, mfaPersonId);
      router.push(redirectTo);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'MFA verification failed');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-arc-black flex flex-col items-center justify-center px-4">
      {/* Subtle gold radial glow behind the card */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-[800px] h-[800px] rounded-full bg-[#D6B15E]/30 blur-[150px]" />
      </div>

      <div className="relative w-full max-w-sm">
        {/* Logo + portal badge */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">ARC</h1>
          <span className="inline-flex mt-2 px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-gold-dim border border-arc-gold-border text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1">
            Creator
          </span>
        </div>

        {/* Login card */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-6 shadow-panel arc-surface">
          {mfaRequired ? (
            /* ── MFA Verification Step ── */
            <>
              <h2 className="text-lg font-semibold text-arc-text-1 mb-1">Verify Identity</h2>
              <p className="text-[0.8125rem] text-arc-text-3 mb-6">
                Enter the 6-digit code from your authenticator app
              </p>

              <form onSubmit={handleMfaVerify} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="mfa-code" className="block text-[0.8125rem] font-medium text-arc-text-2">
                    Authentication Code
                  </label>
                  <input
                    id="mfa-code"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                    required
                    autoComplete="one-time-code"
                    autoFocus
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors text-center tracking-[0.3em] font-mono text-lg"
                    placeholder="000000"
                  />
                </div>

                {/* Error */}
                {(error || authError) && (
                  <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-arc-danger-dim border border-arc-danger/30 text-[0.8125rem] text-arc-danger">
                    {error || authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading || mfaCode.length !== 6}
                  className="w-full py-2.5 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-[var(--arc-transition-fast)] shadow-gold-glow hover:shadow-gold-glow-lg arc-glint"
                >
                  {isLoading ? (
                    <span className="inline-flex items-center gap-2">
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Verifying...
                    </span>
                  ) : (
                    'Verify'
                  )}
                </button>
              </form>
            </>
          ) : (
            /* ── Login Step ── */
            <>
              <h2 className="text-lg font-semibold text-arc-text-1 mb-1">Sign in</h2>
              <p className="text-[0.8125rem] text-arc-text-3 mb-6">Enter your credentials to continue</p>

              <form onSubmit={handleLogin} className="space-y-4">
                {/* Email */}
                <div className="space-y-1.5">
                  <label htmlFor="identifier" className="block text-[0.8125rem] font-medium text-arc-text-2">
                    Email
                  </label>
                  <input
                    id="identifier"
                    type="email"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    autoComplete="username"
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                    placeholder="you@example.com"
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
                    className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                    placeholder="Enter password"
                  />
                </div>

                {/* Error */}
                {(error || authError) && (
                  <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-arc-danger-dim border border-arc-danger/30 text-[0.8125rem] text-arc-danger">
                    {error || authError}
                  </div>
                )}

                {/* Submit */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-2.5 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-[var(--arc-transition-fast)] shadow-gold-glow hover:shadow-gold-glow-lg arc-glint"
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
              </form>
            </>
          )}
        </div>

        {/* Footer */}
        <p className="text-center text-[0.6875rem] text-arc-text-3 mt-6">
          Authenticated Reproduction Certification
        </p>
      </div>
    </div>
  );
}
