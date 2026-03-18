/**
 * Admin portal API client — compatible interface for components.
 *
 * Wraps apiFetch from ./api.ts to provide a `request()` export
 * matching the signature components expect.
 */

import { apiFetch, ApiError } from './api';

export { ApiError };

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/**
 * Lightweight request helper matching the shared api-client interface.
 *
 * Components import `{ request }` from this module.
 */
export async function request<T = unknown>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, headers, signal } = opts;

  const init: RequestInit = { method, signal };
  if (headers) init.headers = headers;
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  return apiFetch<T>(path, init);
}

export default { request };
