import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useApi, useMutation } from '../useApi';

// ─── useApi ───────────────────────────────────────────────────────────────────

describe('useApi', () => {
  it('starts in loading state with null data', () => {
    const fetcher = vi.fn(() => new Promise<string>(() => {})); // never resolves
    const { result } = renderHook(() => useApi(fetcher));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('resolves data from fetcher', async () => {
    const fetcher = vi.fn(() => Promise.resolve({ items: [1, 2, 3] }));
    const { result } = renderHook(() => useApi(fetcher));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toEqual({ items: [1, 2, 3] });
    expect(result.current.error).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('catches error and sets error message', async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error('Network failure')));
    const { result } = renderHook(() => useApi(fetcher));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe('Network failure');
  });

  it('falls back to "Request failed" when error has no message', async () => {
    const fetcher = vi.fn(() => Promise.reject({}));
    const { result } = renderHook(() => useApi(fetcher));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).toBe('Request failed');
  });

  it('refetch re-runs the fetcher', async () => {
    let callCount = 0;
    const fetcher = vi.fn(() => Promise.resolve(`call-${++callCount}`));
    const { result } = renderHook(() => useApi(fetcher));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toBe('call-1');

    await act(async () => {
      result.current.refetch();
    });

    await waitFor(() => expect(result.current.data).toBe('call-2'));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('re-fetches when deps change', async () => {
    const fetcher = vi.fn((id: string) => Promise.resolve(`result-${id}`));
    let depId = 'a';

    const { result, rerender } = renderHook(() =>
      useApi(() => fetcher(depId), [depId])
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toBe('result-a');

    depId = 'b';
    rerender();

    await waitFor(() => expect(result.current.data).toBe('result-b'));
  });
});

// ─── useMutation ──────────────────────────────────────────────────────────────

describe('useMutation', () => {
  it('starts in idle state', () => {
    const mutator = vi.fn();
    const { result } = renderHook(() => useMutation(mutator));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('resolves data on success', async () => {
    const mutator = vi.fn((input: { name: string }) =>
      Promise.resolve({ id: '1', name: input.name })
    );
    const { result } = renderHook(() => useMutation(mutator));

    let returned: any;
    await act(async () => {
      returned = await result.current.mutate({ name: 'Test' });
    });

    expect(result.current.data).toEqual({ id: '1', name: 'Test' });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(returned).toEqual({ id: '1', name: 'Test' });
  });

  it('sets error and re-throws on failure', async () => {
    const mutator = vi.fn(() => Promise.reject(new Error('Save failed')));
    const { result } = renderHook(() => useMutation(mutator));

    await act(async () => {
      await expect(result.current.mutate(undefined as any)).rejects.toThrow('Save failed');
    });

    expect(result.current.error).toBe('Save failed');
    expect(result.current.isLoading).toBe(false);
  });

  it('falls back to "Mutation failed" when error has no message', async () => {
    const mutator = vi.fn(() => Promise.reject({}));
    const { result } = renderHook(() => useMutation(mutator));

    await act(async () => {
      try { await result.current.mutate(null as any); } catch { /* expected */ }
    });

    expect(result.current.error).toBe('Mutation failed');
  });

  it('reset clears all state', async () => {
    const mutator = vi.fn(() => Promise.resolve('done'));
    const { result } = renderHook(() => useMutation(mutator));

    await act(async () => {
      await result.current.mutate(null as any);
    });
    expect(result.current.data).toBe('done');

    act(() => {
      result.current.reset();
    });

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('shows loading during async mutation', async () => {
    let resolver: (v: string) => void;
    const mutator = vi.fn(() => new Promise<string>((r) => { resolver = r; }));
    const { result } = renderHook(() => useMutation(mutator));

    let promise: Promise<any>;
    act(() => {
      promise = result.current.mutate(null as any);
    });

    // While pending
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolver!('resolved');
      await promise;
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.data).toBe('resolved');
  });
});
