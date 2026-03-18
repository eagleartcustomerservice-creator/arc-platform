// CortexEventBus.ts
// Typed event emitter for real-time Cortex intelligence events.
// Subscribers receive typed CortexEvent objects; the SSE route
// forwards them to connected dashboard clients.

import { EventEmitter } from 'node:events';

// ── Event Types ──

export type CortexEventType =
  | 'task:completed'
  | 'task:failed'
  | 'goal:progress'
  | 'goal:completed'
  | 'agent:dispatched'
  | 'learning:experience'
  | 'digest:generated'
  | 'strategy:evolved'
  | 'insight:generated'
  | 'notification:proactive'
  | 'alert:intelligence';

export interface CortexEvent {
  type: CortexEventType;
  timestamp: string;
  data: Record<string, unknown>;
}

export type CortexEventHandler = (event: CortexEvent) => void;

// ── Event Bus ──

export class CortexEventBus {
  private readonly emitter = new EventEmitter();
  private static readonly CHANNEL = 'cortex:event';

  constructor() {
    // Allow many SSE clients
    this.emitter.setMaxListeners(100);
  }

  /**
   * Emit a typed event to all subscribers.
   */
  emit(event: CortexEvent): void {
    this.emitter.emit(CortexEventBus.CHANNEL, event);
  }

  /**
   * Convenience: build and emit an event from type + data.
   */
  publish(type: CortexEventType, data: Record<string, unknown>): void {
    this.emit({
      type,
      timestamp: new Date().toISOString(),
      data,
    });
  }

  /**
   * Subscribe to all Cortex events.
   * Returns an unsubscribe function.
   */
  subscribe(handler: CortexEventHandler): () => void {
    this.emitter.on(CortexEventBus.CHANNEL, handler);
    return () => {
      this.emitter.off(CortexEventBus.CHANNEL, handler);
    };
  }

  /**
   * Number of active subscribers.
   */
  get listenerCount(): number {
    return this.emitter.listenerCount(CortexEventBus.CHANNEL);
  }

  /**
   * Remove all subscribers.
   */
  removeAll(): void {
    this.emitter.removeAllListeners(CortexEventBus.CHANNEL);
  }
}
