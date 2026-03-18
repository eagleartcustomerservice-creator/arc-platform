import type { ArcEvent } from '../types/arcEvent.js';

export type EventHandler = (event: ArcEvent) => Promise<void> | void;

const WILDCARD = '*';

export class EventBus {
  private handlers = new Map<string, EventHandler[]>();
  private logger?: { warn: (obj: Record<string, unknown>, msg: string) => void };

  constructor(logger?: { warn: (obj: Record<string, unknown>, msg: string) => void }) {
    this.logger = logger;
  }

  subscribe(eventType: string, handler: EventHandler): () => void {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, []);
    }
    this.handlers.get(eventType)!.push(handler);

    // Return unsubscribe function
    return () => {
      const list = this.handlers.get(eventType);
      if (!list) return;
      const idx = list.indexOf(handler);
      if (idx >= 0) list.splice(idx, 1);
    };
  }

  subscribeAll(handler: EventHandler): () => void {
    return this.subscribe(WILDCARD, handler);
  }

  async publish<T = unknown>(event: ArcEvent<T>): Promise<void> {
    const typed = this.handlers.get(event.type) || [];
    const wildcard = this.handlers.get(WILDCARD) || [];
    const all = typed.concat(wildcard);

    for (const handler of all) {
      try {
        await handler(event as ArcEvent);
      } catch (err: unknown) {
        this.logger?.warn(
          { eventType: event.type, error: (err as Error).message },
          'Event handler failed',
        );
      }
    }
  }

  listenerCount(eventType?: string): number {
    if (eventType) {
      return (this.handlers.get(eventType) || []).length;
    }
    let total = 0;
    for (const list of this.handlers.values()) {
      total += list.length;
    }
    return total;
  }

  clear(): void {
    this.handlers.clear();
  }
}
