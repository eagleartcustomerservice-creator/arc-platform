// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';

// Inject fake-indexeddb into the jsdom global before importing the module
(globalThis as any).indexedDB = new IDBFactory();
(globalThis as any).IDBKeyRange = IDBKeyRange;

// Dynamic import after globals are wired
const { loadModel, clearModelCache } = await import('../../lib/selection/modelCache');

const MODEL_URL = 'https://cdn.example.com/models/u2net_lite.onnx';
const CACHE_KEY = 'u2net_lite_v1';

function makeBuffer(size = 16): ArrayBuffer {
  const buf = new ArrayBuffer(size);
  new Uint8Array(buf).fill(42);
  return buf;
}

describe('modelCache', () => {
  beforeEach(async () => {
    // Fresh IDB instance per test
    (globalThis as any).indexedDB = new IDBFactory();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loadModel — cache miss', () => {
    it('fetches from network on first call and returns the buffer', async () => {
      const modelBuffer = makeBuffer(32);
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(modelBuffer),
      });
      vi.stubGlobal('fetch', mockFetch);

      const result = await loadModel(MODEL_URL, CACHE_KEY);

      expect(mockFetch).toHaveBeenCalledOnce();
      expect(mockFetch).toHaveBeenCalledWith(MODEL_URL);
      expect(result).toBe(modelBuffer);
    });

    it('stores the fetched buffer in IndexedDB', async () => {
      const modelBuffer = makeBuffer(32);
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(modelBuffer),
      }));

      await loadModel(MODEL_URL, CACHE_KEY);

      // Second call with same key should hit cache, not network
      const fetchSpy = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(makeBuffer(999)),
      });
      vi.stubGlobal('fetch', fetchSpy);

      const cached = await loadModel(MODEL_URL, CACHE_KEY);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(new Uint8Array(cached)[0]).toBe(42); // same data as original
    });
  });

  describe('loadModel — cache hit', () => {
    it('returns cached buffer without network call', async () => {
      const modelBuffer = makeBuffer(64);

      // Prime the cache
      const primeFetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(modelBuffer),
      });
      vi.stubGlobal('fetch', primeFetch);
      await loadModel(MODEL_URL, CACHE_KEY);
      expect(primeFetch).toHaveBeenCalledOnce();

      // Second load — should come from cache
      const secondFetch = vi.fn();
      vi.stubGlobal('fetch', secondFetch);

      const result = await loadModel(MODEL_URL, CACHE_KEY);

      expect(secondFetch).not.toHaveBeenCalled();
      expect(result.byteLength).toBe(64);
      expect(new Uint8Array(result)[0]).toBe(42);
    });

    it('returns different cached entries for different cache keys', async () => {
      const buf1 = new ArrayBuffer(8);
      new Uint8Array(buf1).fill(11);
      const buf2 = new ArrayBuffer(8);
      new Uint8Array(buf2).fill(22);

      vi.stubGlobal('fetch', vi.fn()
        .mockResolvedValueOnce({ ok: true, arrayBuffer: () => Promise.resolve(buf1) })
        .mockResolvedValueOnce({ ok: true, arrayBuffer: () => Promise.resolve(buf2) }),
      );

      await loadModel(MODEL_URL, 'key_v1');
      await loadModel(MODEL_URL, 'key_v2');

      // Now both are cached — fetch should not be called
      vi.stubGlobal('fetch', vi.fn());

      const r1 = await loadModel(MODEL_URL, 'key_v1');
      const r2 = await loadModel(MODEL_URL, 'key_v2');

      expect(new Uint8Array(r1)[0]).toBe(11);
      expect(new Uint8Array(r2)[0]).toBe(22);
    });
  });

  describe('loadModel — network failure', () => {
    it('throws when fetch returns a non-ok status', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }));

      await expect(loadModel(MODEL_URL, CACHE_KEY)).rejects.toThrow('Failed to fetch model: 404');
    });

    it('throws when fetch rejects (network error)', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network offline')));

      await expect(loadModel(MODEL_URL, CACHE_KEY)).rejects.toThrow();
    });

    it('throws when fetch returns 500', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      }));

      await expect(loadModel(MODEL_URL, CACHE_KEY)).rejects.toThrow('Failed to fetch model: 500');
    });
  });

  describe('clearModelCache', () => {
    it('deletes the database so subsequent calls re-fetch', async () => {
      const modelBuffer = makeBuffer(16);
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(modelBuffer),
      }));

      // Prime the cache
      await loadModel(MODEL_URL, CACHE_KEY);

      // Clear the cache
      await clearModelCache();

      // Next fetch should hit the network again
      const refetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(makeBuffer(16)),
      });
      vi.stubGlobal('fetch', refetch);

      await loadModel(MODEL_URL, CACHE_KEY);

      expect(refetch).toHaveBeenCalledOnce();
    });

    it('resolves without error even when cache is already empty', async () => {
      await expect(clearModelCache()).resolves.toBeUndefined();
    });
  });
});
