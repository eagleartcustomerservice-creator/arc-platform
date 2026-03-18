// memoryStore.ts
// In-memory storage backend for Cortex memory records.
// Designed for upgrade path to Redis / PostgreSQL / vector store.

import type { CortexMemoryRecord } from './memoryTypes.js';

export class MemoryStore {
  private store = new Map<string, CortexMemoryRecord[]>();
  private maxPerType: number;

  constructor(maxPerType = 10_000) {
    this.maxPerType = maxPerType;
  }

  save(record: CortexMemoryRecord): void {
    if (!this.store.has(record.type)) {
      this.store.set(record.type, []);
    }

    const list = this.store.get(record.type)!;
    list.push(record);

    // Evict oldest records when capacity is exceeded
    if (list.length > this.maxPerType) {
      list.splice(0, list.length - this.maxPerType);
    }
  }

  getByType(type: string): CortexMemoryRecord[] {
    return this.store.get(type) ?? [];
  }

  getById(type: string, id: string): CortexMemoryRecord | undefined {
    return this.getByType(type).find((r) => r.id === id);
  }

  query(type: string, predicate: (r: CortexMemoryRecord) => boolean, limit = 50): CortexMemoryRecord[] {
    return this.getByType(type).filter(predicate).slice(-limit);
  }

  recent(type: string, count = 20): CortexMemoryRecord[] {
    const list = this.getByType(type);
    return list.slice(-count);
  }

  count(type?: string): number {
    if (type) return this.getByType(type).length;
    let total = 0;
    for (const list of this.store.values()) total += list.length;
    return total;
  }

  clear(type?: string): void {
    if (type) {
      this.store.delete(type);
    } else {
      this.store.clear();
    }
  }
}

export const memoryStore = new MemoryStore();
