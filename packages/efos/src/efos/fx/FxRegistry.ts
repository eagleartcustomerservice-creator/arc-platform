/**
 * FX Provider Registry — maps source names to FxProvider instances.
 *
 * Used by the dual-ingest worker and on-demand ingest endpoints.
 */

import type { FxProvider } from './FxProvider.js';

export class FxRegistry {
  private providers = new Map<string, FxProvider>();

  register(p: FxProvider): void {
    this.providers.set(p.source, p);
  }

  get(source: string): FxProvider {
    const p = this.providers.get(source);
    if (!p) throw new Error(`FxRegistry: provider not found: "${source}"`);
    return p;
  }

  has(source: string): boolean {
    return this.providers.has(source);
  }

  sources(): string[] {
    return Array.from(this.providers.keys());
  }
}
