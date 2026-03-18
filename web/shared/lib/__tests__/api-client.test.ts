/**
 * Tests for ARC-Core API Client resilience features:
 * - Request timeout (AbortController)
 * - Retry with exponential backoff
 * - Request ID propagation (X-Request-Id header)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { configureApi, ApiRequestError, request } from '../api-client';
import api from '../api-client';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal Response object for mocking fetch */
function mockResponse(
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {},
): Response {
  const headersObj = new Headers(headers);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText:
      status === 429
        ? 'Too Many Requests'
        : status === 503
          ? 'Service Unavailable'
          : status === 500
            ? 'Internal Server Error'
            : status === 404
              ? 'Not Found'
              : 'OK',
    headers: headersObj,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
    clone: () => mockResponse(status, body, headers),
  } as unknown as Response;
}

/**
 * Create a fetch implementation that respects AbortSignal.
 * When the signal fires, the pending promise rejects with an AbortError.
 */
function hangingFetch(): typeof fetch {
  return ((_url: string | URL | Request, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal) {
        if (signal.aborted) {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
          return;
        }
        signal.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      }
      // Never resolves — simulates a hanging connection
    });
  }) as typeof fetch;
}

/**
 * Helper: start a request, capture the rejected promise immediately,
 * advance timers, then assert on the captured error.
 * This prevents Node "PromiseRejectionHandledWarning".
 */
async function expectRejectionAfterTimer(
  promiseFn: () => Promise<unknown>,
  advanceMs: number,
  matcher: string | RegExp | typeof Error,
) {
  let caughtError: unknown;
  const promise = promiseFn().catch((e: unknown) => {
    caughtError = e;
  });
  await vi.advanceTimersByTimeAsync(advanceMs);
  await promise;
  expect(caughtError).toBeDefined();
  if (typeof matcher === 'string') {
    expect((caughtError as Error).message).toContain(matcher);
  } else if (matcher instanceof RegExp) {
    expect((caughtError as Error).message).toMatch(matcher);
  } else {
    expect(caughtError).toBeInstanceOf(matcher);
  }
  return caughtError;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(
    'test-uuid-1234' as `${string}-${string}-${string}-${string}-${string}`,
  );

  fetchSpy = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchSpy);

  // Reset API configuration to known defaults before each test
  configureApi({
    baseUrl: 'http://test-api',
    accessToken: null,
    refreshToken: null,
    timeout: 30_000,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// 1. Timeout fires after configured duration
// ---------------------------------------------------------------------------
describe('Request timeout', () => {
  it('throws a timeout error after the default 30s duration', async () => {
    fetchSpy.mockImplementation(hangingFetch());

    await expectRejectionAfterTimer(
      () => api.health.check(),
      30_001,
      'Request timed out after 30000ms',
    );
  });

  it('uses custom global timeout via configureApi', async () => {
    configureApi({ timeout: 5000 });
    fetchSpy.mockImplementation(hangingFetch());

    await expectRejectionAfterTimer(
      () => api.health.check(),
      5_001,
      'Request timed out after 5000ms',
    );
  });
});

// ---------------------------------------------------------------------------
// 2. Retry on 429 response
// ---------------------------------------------------------------------------
describe('Retry on 429', () => {
  it('retries up to 3 times on 429 then succeeds', async () => {
    const successBody = { status: 'ok' };
    fetchSpy
      .mockResolvedValueOnce(
        mockResponse(429, { error: 'rate_limit', message: 'Too Many Requests', statusCode: 429 }),
      )
      .mockResolvedValueOnce(
        mockResponse(429, { error: 'rate_limit', message: 'Too Many Requests', statusCode: 429 }),
      )
      .mockResolvedValueOnce(mockResponse(200, successBody));

    let result: unknown;
    const promise = api.health.check().then((r) => {
      result = r;
    });

    await vi.advanceTimersByTimeAsync(10_000);
    await promise;

    expect(result).toEqual(successBody);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });
});

// ---------------------------------------------------------------------------
// 3. Retry on 503 response
// ---------------------------------------------------------------------------
describe('Retry on 503', () => {
  it('retries on 503 server error and eventually succeeds', async () => {
    const successBody = { status: 'ok' };
    fetchSpy
      .mockResolvedValueOnce(
        mockResponse(503, { error: 'unavailable', message: 'Service Unavailable', statusCode: 503 }),
      )
      .mockResolvedValueOnce(mockResponse(200, successBody));

    let result: unknown;
    const promise = api.health.check().then((r) => {
      result = r;
    });

    await vi.advanceTimersByTimeAsync(5_000);
    await promise;

    expect(result).toEqual(successBody);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// 4. No retry on 404 response
// ---------------------------------------------------------------------------
describe('No retry on client errors', () => {
  it('does not retry on 404', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockResponse(404, { error: 'not_found', message: 'Not Found', statusCode: 404 }),
    );

    await expect(api.health.check()).rejects.toThrow(ApiRequestError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('does not retry on 400', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockResponse(400, { error: 'bad_request', message: 'Bad Request', statusCode: 400 }),
    );

    await expect(api.health.check()).rejects.toThrow(ApiRequestError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('does not retry on 403', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockResponse(403, { error: 'forbidden', message: 'Forbidden', statusCode: 403 }),
    );

    await expect(api.health.check()).rejects.toThrow(ApiRequestError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('does not retry on 409', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockResponse(409, { error: 'conflict', message: 'Conflict', statusCode: 409 }),
    );

    await expect(api.health.check()).rejects.toThrow(ApiRequestError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// 5. Request ID header is present
// ---------------------------------------------------------------------------
describe('Request ID propagation', () => {
  it('sends X-Request-Id header on every request', async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse(200, { status: 'ok' }));

    await api.health.check();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Request-Id']).toBe('test-uuid-1234');
  });

  it('generates a UUID via crypto.randomUUID()', async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse(200, { status: 'ok' }));

    await api.health.check();

    expect(crypto.randomUUID).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 6. Custom timeout config works
// ---------------------------------------------------------------------------
describe('Custom timeout config', () => {
  it('configureApi({ timeout }) changes the default timeout', async () => {
    configureApi({ timeout: 10_000 });
    fetchSpy.mockImplementation(hangingFetch());

    await expectRejectionAfterTimer(
      () => api.health.check(),
      10_500,
      'Request timed out after 10000ms',
    );
  });
});

// ---------------------------------------------------------------------------
// 7. Retry respects Retry-After header
// ---------------------------------------------------------------------------
describe('Retry-After header', () => {
  it('uses Retry-After header value (in seconds) for delay on 429', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // jitter = 0.5 + 0.5*0.5 = 0.75

    const successBody = { status: 'ok' };
    fetchSpy
      .mockResolvedValueOnce(
        mockResponse(
          429,
          { error: 'rate_limit', message: 'Too Many Requests', statusCode: 429 },
          { 'Retry-After': '2' },
        ),
      )
      .mockResolvedValueOnce(mockResponse(200, successBody));

    let result: unknown;
    const promise = api.health.check().then((r) => {
      result = r;
    });

    // Retry-After = 2s => 2000ms * 0.75 = 1500ms — advance past it
    await vi.advanceTimersByTimeAsync(3_000);
    await promise;

    expect(result).toEqual(successBody);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// 8. Retry disabled per-request
// ---------------------------------------------------------------------------
describe('Retry disabled per-request', () => {
  it('does not retry 503 when retry: false is passed', async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(503, { error: 'unavailable', message: 'Service Unavailable', statusCode: 503 }),
    );

    // Use the exported request() directly to pass retry: false
    const err = await expectRejectionAfterTimer(
      () => request('/health', { public: true, retry: false }),
      1_000,
      ApiRequestError,
    );
    expect((err as ApiRequestError).statusCode).toBe(503);
    // Only 1 call — no retries
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('confirms default retry IS enabled (4 calls on 503)', async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(503, { error: 'unavailable', message: 'Service Unavailable', statusCode: 503 }),
    );

    await expectRejectionAfterTimer(
      () => request('/health', { public: true }),
      20_000,
      ApiRequestError,
    );
    // 1 initial + 3 retries = 4
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});

// ---------------------------------------------------------------------------
// 9. Max retries respected (gives up after 3 retries)
// ---------------------------------------------------------------------------
describe('Max retries', () => {
  it('gives up after 3 retries (4 total attempts) on 500', async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(500, { error: 'internal', message: 'Internal Server Error', statusCode: 500 }),
    );

    await expectRejectionAfterTimer(
      () => api.health.check(),
      20_000,
      ApiRequestError,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });

  it('gives up after 3 retries on 429 with correct error', async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(429, { error: 'rate_limit', message: 'Too Many Requests', statusCode: 429 }),
    );

    const err = await expectRejectionAfterTimer(
      () => api.health.check(),
      20_000,
      ApiRequestError,
    );
    expect((err as ApiRequestError).statusCode).toBe(429);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});

// ---------------------------------------------------------------------------
// 10. Successful response returned without retry
// ---------------------------------------------------------------------------
describe('Successful response (no retry needed)', () => {
  it('returns data on first successful response without retrying', async () => {
    const body = { status: 'ok', version: '1.0' };
    fetchSpy.mockResolvedValueOnce(mockResponse(200, body));

    const result = await api.health.check();

    expect(result).toEqual(body);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('returns data from POST requests', async () => {
    const body = { token: 'jwt123', refresh_token: 'rt456' };
    fetchSpy.mockResolvedValueOnce(mockResponse(200, body));

    const result = await api.auth.login('user@example.com', 'password');

    expect(result).toMatchObject({
      token: body.token,
      refresh_token: body.refresh_token,
      expires_in: expect.any(Number),
      actor: expect.objectContaining({
        actor_person_id: 'user@example.com',
      }),
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://test-api/v1/auth/token');
    expect(init.method).toBe('POST');
  });
});
