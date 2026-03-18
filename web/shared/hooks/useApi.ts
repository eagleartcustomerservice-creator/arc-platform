'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Generic data-fetching hook with loading/error state.
 *
 * Usage:
 *   const { data, isLoading, error, refetch } = useApi(() => api.masters.list());
 */
export function useApi<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = []
): {
  data: T | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const execute = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetcher();
      if (mountedRef.current) {
        setData(result);
      }
    } catch (err: unknown) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Request failed');
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }

  }, deps);

  useEffect(() => {
    mountedRef.current = true;
    execute();
    return () => {
      mountedRef.current = false;
    };
  }, [execute]);

  return { data, isLoading, error, refetch: execute };
}

/**
 * Mutation hook for POST/PATCH/DELETE operations.
 *
 * Usage:
 *   const { mutate, isLoading, error } = useMutation((body) => api.masters.create(body));
 *   await mutate({ title: 'New Piece' });
 */
export function useMutation<TInput, TOutput>(
  mutator: (input: TInput) => Promise<TOutput>
): {
  mutate: (input: TInput) => Promise<TOutput>;
  isLoading: boolean;
  error: string | null;
  data: TOutput | null;
  reset: () => void;
} {
  const [data, setData] = useState<TOutput | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutate = useCallback(
    async (input: TInput) => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await mutator(input);
        setData(result);
        return result;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Mutation failed');
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [mutator]
  );

  const reset = useCallback(() => {
    setData(null);
    setError(null);
    setIsLoading(false);
  }, []);

  return { mutate, isLoading, error, data, reset };
}

export default useApi;
