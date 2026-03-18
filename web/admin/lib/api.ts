/**
 * Admin portal API fetch helper.
 * Reads NEXT_PUBLIC_API_URL at call time so it works in both SSR and client contexts.
 */

const API_BASE = (): string => process.env.NEXT_PUBLIC_API_URL ?? '';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code?: string,
    message?: string
  ) {
    super(message ?? `API error ${status}`);
    this.name = 'ApiError';
  }
}

/**
 * Fetch a JSON endpoint relative to NEXT_PUBLIC_API_URL.
 *
 * @example
 *   const rows = await apiFetch<Row[]>('/v1/efos/anchor-jobs?status=submitted');
 *   const job  = await apiFetch('/v1/efos/anchor-jobs/aj_abc', { method: 'POST', body: JSON.stringify({ tx_hash }) });
 */
export async function apiFetch<T = unknown>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE()}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // response had no body
  }

  if (!res.ok) {
    const code = data?.error?.code ?? data?.code ?? undefined;
    const msg = data?.error?.message ?? data?.message ?? data?.error ?? `HTTP ${res.status}`;
    throw new ApiError(res.status, code, String(msg));
  }

  return data as T;
}
