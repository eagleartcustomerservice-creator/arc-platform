// web/chroma-engine/src/AutoSave.ts
import type { LayerManager } from './LayerManager';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export type PutPixelsFn = (
  docId: string,
  layerId: string,
  pixels: Uint8Array,
) => Promise<void>;

export class AutoSave {
  private docId: string;
  private layerManager: LayerManager;
  private debounceMs: number;
  private putPixels: PutPixelsFn;
  private dirty: Set<string> = new Set();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private status: SaveStatus = 'saved';

  constructor(
    docId: string,
    layerManager: LayerManager,
    debounceMs: number,
    putPixels?: PutPixelsFn,
  ) {
    this.docId = docId;
    this.layerManager = layerManager;
    this.debounceMs = debounceMs;
    this.putPixels = putPixels ?? this._defaultPut.bind(this);
  }

  markDirty(layerId: string): void {
    this.dirty.add(layerId);
    this.status = 'unsaved';
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
  }

  async flush(): Promise<void> {
    if (this.dirty.size === 0) return;
    const toSave = [...this.dirty];
    this.dirty.clear();
    this.timer = null;
    this.status = 'saving';

    const results = await Promise.allSettled(
      toSave.map(layerId => {
        const pixels = this.layerManager.serialize(layerId);
        return this.putPixels(this.docId, layerId, pixels);
      }),
    );

    const anyFailed = results.some(r => r.status === 'rejected');
    if (anyFailed) {
      // Retry failed layers once after 2s
      const failedIds = toSave.filter((_, i) => results[i].status === 'rejected');
      setTimeout(async () => {
        const retries = await Promise.allSettled(
          failedIds.map(layerId => {
            const pixels = this.layerManager.serialize(layerId);
            return this.putPixels(this.docId, layerId, pixels);
          }),
        );
        const stillFailed = retries.some(r => r.status === 'rejected');
        this.status = stillFailed ? 'error' : (this.dirty.size > 0 ? 'unsaved' : 'saved');
      }, 2000);
    } else {
      this.status = this.dirty.size > 0 ? 'unsaved' : 'saved';
    }
  }

  getStatus(): SaveStatus {
    return this.status;
  }

  destroy(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private async _defaultPut(docId: string, layerId: string, pixels: Uint8Array): Promise<void> {
    // Import lazily to avoid circular deps; api-client is a browser module
    // @ts-ignore — @arc/shared is not in chroma-engine's tsconfig paths (browser-only runtime import)
    const { api } = await import('@arc/shared/lib/api-client');
    await (api.cma as any).putLayerPixels(docId, layerId, pixels);
  }
}
