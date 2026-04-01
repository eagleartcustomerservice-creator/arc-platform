'use client';

import { usePolling } from './usePolling';
import { request } from '@arc/shared/lib/api-client';
import type { RuntimePayload, GetRuntimePayloadResponse } from '@arc/shared/lib/ptt';

/**
 * Poll the PTT runtime payload from GET /api/runtime/payload every 3 seconds.
 *
 * Returns:
 *   payload  — current RuntimePayload (null until first successful fetch)
 *   loading  — true only before the first response
 *   error    — last fetch error (null on success), previous payload is kept
 *   refresh  — call to trigger an immediate out-of-cycle refetch
 *
 * Usage: call refresh() whenever a command result returns payloadRefreshRequired: true.
 */
export function useRuntimePayload(sessionId?: string, lambdaEV?: number) {
  const qs = new URLSearchParams();
  if (sessionId) qs.set('sessionId', sessionId);
  if (lambdaEV !== undefined) qs.set('lambdaEV', String(lambdaEV));
  const path = `/api/runtime/payload${qs.size ? `?${qs}` : ''}`;

  const fetcher = async (): Promise<RuntimePayload> => {
    const res = await request<GetRuntimePayloadResponse>(path, { unwrapData: false });
    return res.payload;
  };

  const { data: payload, error: errorMsg, loading, refresh } = usePolling<RuntimePayload>(
    fetcher,
    3_000,
  );

  const error = errorMsg ? new Error(errorMsg) : null;

  return { payload, loading, error, refresh };
}
