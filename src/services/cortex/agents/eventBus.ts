/**
 * Cortex Agent EventBus — typed synchronous pub/sub for inter-agent communication.
 *
 * No external dependencies. All handlers are invoked synchronously in subscription order.
 * Events are fire-and-forget — errors in handlers are caught and counted but do not
 * propagate to the emitter.
 */

import { randomUUID } from 'node:crypto';

// ── Event Types ──

export type AgentEventType =
  | 'command.received'
  | 'command.completed'
  | 'command.failed'
  | 'plan.created'
  | 'plan.rejected'
  | 'execution.step_complete'
  | 'execution.step_failed'
  | 'execution.workflow_complete'
  | 'execution.workflow_failed'
  | 'governance.decision'
  | 'governance.violation'
  | 'governance.obligation_enforced'
  | 'market.signal'
  | 'market.trend_detected'
  | 'security.anomaly_detected'
  | 'security.threat_mitigated'
  | 'security.scan_complete'
  | 'agent.status_change';

export interface AgentEvent {
  event_id: string;
  event_type: AgentEventType;
  source_agent: string;
  trace_id?: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export type EventHandler = (event: AgentEvent) => void;

// ── EventBus ──

export interface EventBusStats {
  total_emitted: number;
  total_delivered: number;
  total_errors: number;
  subscriber_count: number;
  wildcard_count: number;
}

export class EventBus {
  private readonly subscribers = new Map<AgentEventType, EventHandler[]>();
  private readonly wildcardHandlers: EventHandler[] = [];
  private totalEmitted = 0;
  private totalDelivered = 0;
  private totalErrors = 0;

  /**
   * Subscribe to a specific event type. Returns an unsubscribe function.
   */
  on(type: AgentEventType, handler: EventHandler): () => void {
    let handlers = this.subscribers.get(type);
    if (!handlers) {
      handlers = [];
      this.subscribers.set(type, handlers);
    }
    handlers.push(handler);

    return () => {
      const list = this.subscribers.get(type);
      if (list) {
        const idx = list.indexOf(handler);
        if (idx >= 0) list.splice(idx, 1);
      }
    };
  }

  /**
   * Subscribe to all events. Returns an unsubscribe function.
   */
  onAny(handler: EventHandler): () => void {
    this.wildcardHandlers.push(handler);
    return () => {
      const idx = this.wildcardHandlers.indexOf(handler);
      if (idx >= 0) this.wildcardHandlers.splice(idx, 1);
    };
  }

  /**
   * Emit an event to all matching subscribers.
   */
  emit(
    type: AgentEventType,
    sourceAgent: string,
    payload: Record<string, unknown>,
    traceId?: string,
  ): AgentEvent {
    const event: AgentEvent = {
      event_id: `evt_${randomUUID()}`,
      event_type: type,
      source_agent: sourceAgent,
      trace_id: traceId,
      payload,
      timestamp: new Date().toISOString(),
    };

    this.totalEmitted++;

    // Typed subscribers
    const handlers = this.subscribers.get(type);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(event);
          this.totalDelivered++;
        } catch {
          this.totalErrors++;
        }
      }
    }

    // Wildcard subscribers
    for (const handler of this.wildcardHandlers) {
      try {
        handler(event);
        this.totalDelivered++;
      } catch {
        this.totalErrors++;
      }
    }

    return event;
  }

  /**
   * Remove all subscribers and reset counters.
   */
  clear(): void {
    this.subscribers.clear();
    this.wildcardHandlers.length = 0;
    this.totalEmitted = 0;
    this.totalDelivered = 0;
    this.totalErrors = 0;
  }

  /**
   * Get bus statistics.
   */
  stats(): EventBusStats {
    let subscriberCount = 0;
    for (const handlers of this.subscribers.values()) {
      subscriberCount += handlers.length;
    }
    return {
      total_emitted: this.totalEmitted,
      total_delivered: this.totalDelivered,
      total_errors: this.totalErrors,
      subscriber_count: subscriberCount,
      wildcard_count: this.wildcardHandlers.length,
    };
  }
}
