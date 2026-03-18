'use client';

import { useState } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { request } from '@arc/shared/lib/api-client';

/**
 * Auth terminal — login + create account tabs.
 * Sits at the top of the public licensing overview page.
 */
export function AuthTerminal({ onLoginSuccess }: { onLoginSuccess?: () => void }) {
  const { login, error: authError } = useAuth();
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  /* ── Login ────────────────────────────────────────────── */
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      onLoginSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Create account ───────────────────────────────────── */
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regOrg, setRegOrg] = useState('');
  const [regType, setRegType] = useState('PRINT');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await request('/portal/licensing/request', {
        method: 'POST',
        body: {
          contact_name: regName,
          contact_email: regEmail,
          organization: regOrg,
          request_type: regType,
          notes: 'Account registration request',
        },
      });
      setSuccess('Account request submitted. Our team will set up your account and send login credentials within 1 business day.');
      setRegName('');
      setRegEmail('');
      setRegOrg('');
    } catch {
      setError('Failed to submit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-4 py-2.5 text-sm bg-arc-black/50 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-purple-border';

  return (
    <div className="w-full max-w-md">
      {/* Tabs */}
      <div className="flex border-b border-arc-border-1 mb-6">
        <button
          onClick={() => { setMode('login'); setError(null); setSuccess(null); }}
          className={`flex-1 pb-3 text-sm font-semibold border-b-2 transition-colors ${
            mode === 'login'
              ? 'border-arc-purple-1 text-arc-purple-1'
              : 'border-transparent text-arc-text-3 hover:text-arc-text-2'
          }`}
        >
          Sign In
        </button>
        <button
          onClick={() => { setMode('create'); setError(null); setSuccess(null); }}
          className={`flex-1 pb-3 text-sm font-semibold border-b-2 transition-colors ${
            mode === 'create'
              ? 'border-arc-purple-1 text-arc-purple-1'
              : 'border-transparent text-arc-text-3 hover:text-arc-text-2'
          }`}
        >
          Create Account
        </button>
      </div>

      {/* Login form */}
      {mode === 'login' && (
        <form onSubmit={handleLogin} className="space-y-3">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={inputClass}
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={inputClass}
          />
          {error && <p className="text-xs text-arc-danger">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="w-full px-6 py-2.5 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>
      )}

      {/* Create account form */}
      {mode === 'create' && (
        <>
          {success ? (
            <div className="text-center py-4">
              <div className="w-12 h-12 rounded-full bg-arc-success/10 border border-arc-success/30 flex items-center justify-center mx-auto mb-3">
                <svg className="w-6 h-6 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-sm text-arc-text-2">{success}</p>
              <button
                onClick={() => { setMode('login'); setSuccess(null); }}
                className="mt-4 text-sm text-arc-purple-1 hover:underline"
              >
                Back to Sign In
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                placeholder="Full name"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                required
                className={inputClass}
              />
              <input
                type="email"
                placeholder="Email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
                className={inputClass}
              />
              <input
                type="text"
                placeholder="Organization (optional)"
                value={regOrg}
                onChange={(e) => setRegOrg(e.target.value)}
                className={inputClass}
              />
              <select
                value={regType}
                onChange={(e) => setRegType(e.target.value)}
                className={inputClass}
              >
                <option value="PRINT">Print &mdash; Physical reproduction</option>
                <option value="DISPLAY">Display &mdash; Exhibition rights</option>
                <option value="COMMERCIAL">Commercial &mdash; Commercial use</option>
                <option value="EDITORIAL">Editorial &mdash; Publication rights</option>
                <option value="DIGITAL">Digital &mdash; Digital distribution</option>
              </select>
              {error && <p className="text-xs text-arc-danger">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full px-6 py-2.5 text-sm font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Request Account'}
              </button>
              <p className="text-xs text-arc-text-3 text-center">
                We&apos;ll review your request and send credentials within 1 business day.
              </p>
            </form>
          )}
        </>
      )}
    </div>
  );
}
