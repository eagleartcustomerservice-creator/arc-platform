// memoryService.ts
// High-level memory service for Cortex cognitive logging.
// Provides typed methods for recording event, asset, and workflow memories.

import { randomUUID } from 'node:crypto';
import { memoryStore, MemoryStore } from './memoryStore.js';
import {
  MemoryTypes,
  type CortexMemoryRecord,
  type EventMemoryPayload,
  type AssetMemoryPayload,
  type WorkflowMemoryPayload,
} from './memoryTypes.js';

export class MemoryService {
  private readonly store: MemoryStore;

  constructor(store?: MemoryStore) {
    this.store = store ?? memoryStore;
  }

  // ── Event Memory ──

  recordEvent(event: EventMemoryPayload, source?: string): CortexMemoryRecord<EventMemoryPayload> {
    const record: CortexMemoryRecord<EventMemoryPayload> = {
      id: randomUUID(),
      type: MemoryTypes.EVENT,
      payload: event,
      timestamp: Date.now(),
      source,
    };
    this.store.save(record);
    return record;
  }

  getRecentEvents(count = 20): CortexMemoryRecord[] {
    return this.store.recent(MemoryTypes.EVENT, count);
  }

  getEventsByType(eventType: string): CortexMemoryRecord[] {
    return this.store.query(
      MemoryTypes.EVENT,
      (r) => (r.payload as EventMemoryPayload).event_type === eventType,
    );
  }

  // ── Asset Memory ──

  recordAsset(assetId: string, action?: string, extra?: Partial<AssetMemoryPayload>): CortexMemoryRecord<AssetMemoryPayload> {
    const record: CortexMemoryRecord<AssetMemoryPayload> = {
      id: randomUUID(),
      type: MemoryTypes.ASSET,
      payload: { assetId, action, ...extra },
      timestamp: Date.now(),
    };
    this.store.save(record);
    return record;
  }

  getAssetHistory(assetId: string): CortexMemoryRecord[] {
    return this.store.query(
      MemoryTypes.ASSET,
      (r) => (r.payload as AssetMemoryPayload).assetId === assetId,
    );
  }

  // ── Workflow Memory ──

  recordWorkflowStep(
    workflowId: string,
    step: string,
    status: WorkflowMemoryPayload['status'],
    data?: { inputs?: Record<string, unknown>; outputs?: Record<string, unknown> },
  ): CortexMemoryRecord<WorkflowMemoryPayload> {
    const record: CortexMemoryRecord<WorkflowMemoryPayload> = {
      id: randomUUID(),
      type: MemoryTypes.WORKFLOW,
      payload: { workflowId, step, status, inputs: data?.inputs, outputs: data?.outputs },
      timestamp: Date.now(),
    };
    this.store.save(record);
    return record;
  }

  getWorkflowHistory(workflowId: string): CortexMemoryRecord[] {
    return this.store.query(
      MemoryTypes.WORKFLOW,
      (r) => (r.payload as WorkflowMemoryPayload).workflowId === workflowId,
    );
  }

  // ── Aggregate ──

  getTotalCount(): number {
    return this.store.count();
  }

  clear(): void {
    this.store.clear();
  }
}

export const memoryService = new MemoryService();
