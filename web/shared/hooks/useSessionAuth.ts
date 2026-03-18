'use client';

/**
 * Session-Based Auth Hook
 *
 * Cookie-based authentication for the creator portal (artist portal).
 * Unlike useAuth() which stores JWT in localStorage, this hook:
 *   - Relies on httpOnly cookies (set by server, auto-sent by browser)
 *   - Reads CSRF token from arc_csrf cookie for mutation requests
 *   - Never touches localStorage — session is server-managed
 *
 * Usage:
 *   const { actor, login, logout, isLoading, error } = useSessionAuth();
 */

import { useState, useCallback, useEffect, createContext, useContext } from 'react';
import type { Actor } from '../lib/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SessionAuthState {
  actor: (Actor & { full_name?: string }) | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  mfaVerified: boolean;
  mfaRequired: boolean;
  mfaChallengeId: string | null;
  mfaPersonId: string | null;
  login: (email: string, password: string) => Promise<void>;
  verifyMfa: (challengeId: string, code: string, personId: string) => Promise<void>;
  logout: () => void;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const SessionAuthContext = createContext<SessionAuthState>({
  actor: null,
  isAuthenticated: false,
  isLoading: true,
  mfaVerified: false,
  mfaRequired: false,
  mfaChallengeId: null,
  mfaPersonId: null,
  login: async () => {},
  verifyMfa: async () => {},
  logout: () => {},
  error: null,
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const API_BASE = typeof window !== 'undefined'
  ? (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000')
  : 'http://localhost:3000';

/** Read a non-httpOnly cookie by name */
function getCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/(^|;\s*)arc_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[2]) : '';
}

/** Make a fetch request with credentials (cookies) and CSRF header */
async function sessionFetch(path: string, options: RequestInit = {}): Promise<any> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  // Add CSRF token for state-changing requests
  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = getCsrfToken();
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const res = await fetch(`${API_BASE}/v1${path}`, {
    ...options,
    headers,
    credentials: 'include', // Send cookies
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'UNKNOWN' }));
    throw new Error(body.reason || body.error || `HTTP ${res.status}`);
  }

  return res.json();
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useSessionAuth(): SessionAuthState {
  return useContext(SessionAuthContext);
}

export function useSessionAuthProvider(): SessionAuthState {
  const [actor, setActor] = useState<(Actor & { full_name?: string }) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaChallengeId, setMfaChallengeId] = useState<string | null>(null);
  const [mfaPersonId, setMfaPersonId] = useState<string | null>(null);

  // Restore session on mount — fetch /auth/creator/me (cookie auto-sent)
  useEffect(() => {
    sessionFetch('/auth/creator/me')
      .then((data) => {
        if (data.ok && data.actor) {
          setActor(data.actor);
          setMfaVerified(data.session?.mfa_verified ?? false);
        }
      })
      .catch(() => {
        // No valid session — stay on login
        setActor(null);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    setIsLoading(true);
    setMfaRequired(false);
    setMfaChallengeId(null);
    setMfaPersonId(null);

    try {
      const data = await sessionFetch('/auth/creator/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (data.mfa_required) {
        // MFA step needed — don't set actor yet
        setMfaRequired(true);
        setMfaChallengeId(data.challenge_id);
        setMfaPersonId(data.person_id);
        return;
      }

      // Login successful — actor returned, cookies set by server
      setActor(data.actor);
      setMfaVerified(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setError(msg);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const verifyMfa = useCallback(async (challengeId: string, code: string, personId: string) => {
    setError(null);
    setIsLoading(true);

    try {
      const data = await sessionFetch('/auth/creator/mfa-verify', {
        method: 'POST',
        body: JSON.stringify({ challenge_id: challengeId, code, person_id: personId }),
      });

      setActor(data.actor);
      setMfaVerified(true);
      setMfaRequired(false);
      setMfaChallengeId(null);
      setMfaPersonId(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'MFA verification failed';
      setError(msg);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    if (typeof window === 'undefined') return;

    // Fire-and-forget server-side session invalidation
    // (server clears the httpOnly arc_sid cookie in its response)
    sessionFetch('/auth/creator/logout', { method: 'POST' }).catch(() => {});

    // Clear the CSRF cookie client-side (it's NOT httpOnly).
    // Prevents stale X-CSRF-Token header on the next login POST
    // which would fail the CORS preflight.
    document.cookie = 'arc_csrf=; Max-Age=0; path=/';

    // Navigate NOW — replace() avoids back-button loops
    window.location.replace('/login');
  }, []);

  return {
    actor,
    isAuthenticated: !!actor,
    isLoading,
    mfaVerified,
    mfaRequired,
    mfaChallengeId,
    mfaPersonId,
    login,
    verifyMfa,
    logout,
    error,
  };
}

export { SessionAuthContext };
export default useSessionAuth;
