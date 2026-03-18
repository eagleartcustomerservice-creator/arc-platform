'use client';

import { useState, useCallback, useEffect, createContext, useContext } from 'react';
import { api, configureApi } from '../lib/api-client';
import type { Actor, AuthTokenResponse } from '../lib/types';

// ---------------------------------------------------------------------------
// Auth State
// ---------------------------------------------------------------------------

interface AuthState {
  actor: Actor | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  error: string | null;
}

const AuthContext = createContext<AuthState>({
  actor: null,
  isAuthenticated: false,
  isLoading: true,
  login: async () => {},
  logout: async () => {},
  error: null,
});

const TOKEN_KEY = 'arc_access_token';
const REFRESH_KEY = 'arc_refresh_token';

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

export function useAuthProvider(): AuthState {
  const [actor, setActor] = useState<Actor | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Restore session on mount
  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
    const refresh = typeof window !== 'undefined' ? localStorage.getItem(REFRESH_KEY) : null;

    if (stored) {
      configureApi({
        accessToken: stored,
        refreshToken: refresh,
        onTokenRefresh: (tokens) => {
          localStorage.setItem(TOKEN_KEY, tokens.token);
          localStorage.setItem(REFRESH_KEY, tokens.refresh_token);
        },
        onAuthError: () => {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(REFRESH_KEY);
          setActor(null);
        },
      });

      api.auth.me()
        .then((resp) => setActor(resp))
        .catch(() => {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(REFRESH_KEY);
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    setIsLoading(true);
    try {
      const resp: AuthTokenResponse = await api.auth.login(email, password);
      localStorage.setItem(TOKEN_KEY, resp.token);
      localStorage.setItem(REFRESH_KEY, resp.refresh_token);
      configureApi({
        accessToken: resp.token,
        refreshToken: resp.refresh_token,
        onTokenRefresh: (tokens) => {
          localStorage.setItem(TOKEN_KEY, tokens.token);
          localStorage.setItem(REFRESH_KEY, tokens.refresh_token);
        },
        onAuthError: () => {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(REFRESH_KEY);
          setActor(null);
        },
      });
      setActor(resp.actor);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Ignore — clear local state regardless
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    configureApi({ accessToken: null, refreshToken: null });
    setActor(null);
  }, []);

  return {
    actor,
    isAuthenticated: !!actor,
    isLoading,
    login,
    logout,
    error,
  };
}

export { AuthContext };
export default useAuth;
