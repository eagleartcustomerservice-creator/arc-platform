// web/chroma-engine/tests/AutoSave.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AutoSave } from '../src/AutoSave';
import type { LayerManager } from '../src/LayerManager';

function makeMockLayerManager(pixels = new Uint8Array([1,2,3,4])): LayerManager {
  return { serialize: vi.fn().mockReturnValue(pixels) } as unknown as LayerManager;
}

describe('AutoSave', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('does not flush immediately on markDirty', () => {
    const putFn = vi.fn().mockResolvedValue(undefined);
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 500, putFn);
    svc.markDirty('lyr1');
    expect(putFn).not.toHaveBeenCalled();
    svc.destroy();
  });

  it('flushes after debounce timeout', async () => {
    const putFn = vi.fn().mockResolvedValue(undefined);
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 500, putFn);
    svc.markDirty('lyr1');
    await vi.advanceTimersByTimeAsync(500);
    expect(putFn).toHaveBeenCalledWith('doc1', 'lyr1', expect.any(Uint8Array));
    svc.destroy();
  });

  it('resets debounce on repeated markDirty', async () => {
    const putFn = vi.fn().mockResolvedValue(undefined);
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 500, putFn);
    svc.markDirty('lyr1');
    await vi.advanceTimersByTimeAsync(300);
    svc.markDirty('lyr1'); // reset
    await vi.advanceTimersByTimeAsync(300);
    expect(putFn).not.toHaveBeenCalled(); // 300+300=600, but debounce reset at 300
    await vi.advanceTimersByTimeAsync(200);
    expect(putFn).toHaveBeenCalledTimes(1);
    svc.destroy();
  });

  it('status transitions: unsaved → saving → saved', async () => {
    let resolveFlush!: () => void;
    const putFn = vi.fn().mockImplementation(() => new Promise<void>(r => { resolveFlush = r; }));
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 100, putFn);
    expect(svc.getStatus()).toBe('saved');
    svc.markDirty('lyr1');
    expect(svc.getStatus()).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(100);
    expect(svc.getStatus()).toBe('saving');
    resolveFlush();
    await vi.advanceTimersByTimeAsync(0);
    expect(svc.getStatus()).toBe('saved');
    svc.destroy();
  });
});
