import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { Actor, AuthTokenResponse } from '../../lib/types';

// ── Mock api-client before importing useAuth ──────────────────────────────────

const mockLogin = vi.fn();
const mockLogout = vi.fn();
const mockMe = vi.fn();
const mockConfigureApi = vi.fn();

vi.mock('../../lib/api-client', () => ({
  api: {
    auth: {
      login: (...args: any[]) => mockLogin(...args),
      logout: (...args: any[]) => mockLogout(...args),
      me: (...args: any[]) => mockMe(...args),
    },
  },
  configureApi: (...args: any[]) => mockConfigureApi(...args),
}));

// Import AFTER mock
import { useAuthProvider } from '../useAuth';

// ── Helpers ───────────────────────────────────────────────────────────────────

const mockActor: Actor = {
  actor_person_id: 'person-123',
  identity_type: 'artist',
  full_name: 'Alice Artist',
  email: 'alice@example.com',
  caps: ['ops:media:read'],
};

const mockTokenResponse: AuthTokenResponse = {
  token: 'access-tok-1',
  refresh_token: 'refresh-tok-1',
  expires_in: 3600,
  actor: mockActor,
};

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('useAuthProvider', () => {
  it('initial state: not authenticated, no actor', async () => {
    const { result } = renderHook(() => useAuthProvider());

    // After mount effect completes (no stored token)
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.actor).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('restores session from localStorage on mount', async () => {
    localStorage.setItem('arc_access_token', 'stored-token');
    localStorage.setItem('arc_refresh_token', 'stored-refresh');
    mockMe.mockResolvedValueOnce(mockActor);

    const { result } = renderHook(() => useAuthProvider());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockConfigureApi).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'stored-token',
        refreshToken: 'stored-refresh',
      })
    );
    expect(mockMe).toHaveBeenCalled();
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.actor).toEqual(mockActor);
  });

  it('clears localStorage when session restore fails', async () => {
    localStorage.setItem('arc_access_token', 'expired-token');
    localStorage.setItem('arc_refresh_token', 'expired-refresh');
    mockMe.mockRejectedValueOnce(new Error('Unauthorized'));

    const { result } = renderHook(() => useAuthProvider());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(localStorage.getItem('arc_access_token')).toBeNull();
    expect(localStorage.getItem('arc_refresh_token')).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('login success: stores tokens and sets actor', async () => {
    mockLogin.mockResolvedValueOnce(mockTokenResponse);

    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.login('alice@example.com', 'password123');
    });

    expect(mockLogin).toHaveBeenCalledWith('alice@example.com', 'password123');
    expect(localStorage.getItem('arc_access_token')).toBe('access-tok-1');
    expect(localStorage.getItem('arc_refresh_token')).toBe('refresh-tok-1');
    expect(mockConfigureApi).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'access-tok-1',
        refreshToken: 'refresh-tok-1',
      })
    );
    expect(result.current.actor).toEqual(mockActor);
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('login failure: sets error, does not store tokens', async () => {
    mockLogin.mockRejectedValueOnce(new Error('Invalid credentials'));

    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await expect(result.current.login('bad@example.com', 'wrong')).rejects.toThrow(
        'Invalid credentials'
      );
    });

    expect(result.current.error).toBe('Invalid credentials');
    expect(localStorage.getItem('arc_access_token')).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.actor).toBeNull();
  });

  it('login failure falls back to "Login failed" message', async () => {
    mockLogin.mockRejectedValueOnce({});

    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      try { await result.current.login('user@example.com', 'pw'); } catch { /* expected */ }
    });

    expect(result.current.error).toBe('Login failed');
  });

  it('logout: clears localStorage, resets actor', async () => {
    // First log in
    mockLogin.mockResolvedValueOnce(mockTokenResponse);
    mockLogout.mockResolvedValueOnce(undefined);

    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.login('alice@example.com', 'password123');
    });

    expect(result.current.isAuthenticated).toBe(true);

    await act(async () => {
      await result.current.logout();
    });

    expect(localStorage.getItem('arc_access_token')).toBeNull();
    expect(localStorage.getItem('arc_refresh_token')).toBeNull();
    expect(result.current.actor).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(mockConfigureApi).toHaveBeenLastCalledWith({
      accessToken: null,
      refreshToken: null,
    });
  });

  it('logout clears state even if API call fails', async () => {
    mockLogin.mockResolvedValueOnce(mockTokenResponse);
    mockLogout.mockRejectedValueOnce(new Error('Server down'));

    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.login('alice@example.com', 'password123');
    });

    await act(async () => {
      await result.current.logout();
    });

    // Should still clear local state despite API error
    expect(localStorage.getItem('arc_access_token')).toBeNull();
    expect(result.current.actor).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('login clears previous error', async () => {
    mockLogin.mockRejectedValueOnce(new Error('Bad'));

    const { result } = renderHook(() => useAuthProvider());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // First login attempt fails
    await act(async () => {
      try { await result.current.login('user@example.com', 'wrong'); } catch { /* expected */ }
    });
    expect(result.current.error).toBe('Bad');

    // Second login attempt starts — error should be cleared
    mockLogin.mockResolvedValueOnce(mockTokenResponse);
    await act(async () => {
      await result.current.login('alice@example.com', 'password123');
    });
    expect(result.current.error).toBeNull();
  });
});
