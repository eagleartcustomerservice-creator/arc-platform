/**
 * Cortex BaseAgent — abstract base class for all specialized agents.
 *
 * Provides lifecycle management, event subscription tracking, metrics,
 * and health reporting. Concrete agents extend this and implement initialize().
 */

import type { Database } from 'better-sqlite3';
import { EventBus, type AgentEventType, type AgentEvent, type EventHandler } from './eventBus.js';

// ── Types ──

export type AgentStatus = 'initializing' | 'ready' | 'busy' | 'degraded' | 'shutdown';

export type AgentType = 'planner' | 'execution' | 'governance' | 'market_intelligence' | 'security';

export interface AgentHealthReport {
  agent_id: string;
  agent_type: AgentType;
  status: AgentStatus;
  events_processed: number;
  events_emitted: number;
  error_count: number;
  uptime_ms: number;
  last_activity: string | null;
}

// ── Abstract Base ──

export abstract class BaseAgent {
  readonly agentId: string;
  readonly agentType: AgentType;
  readonly description: string;
  protected status: AgentStatus = 'initializing';
  protected readonly bus: EventBus;
  protected readonly db: Database;
  protected eventsProcessed = 0;
  protected eventsEmitted = 0;
  protected errorCount = 0;
  protected lastActivity: string | null = null;
  protected readonly startedAt: number = Date.now();

  private readonly unsubscribers: Array<() => void> = [];

  constructor(
    agentId: string,
    agentType: AgentType,
    description: string,
    bus: EventBus,
    db: Database,
  ) {
    this.agentId = agentId;
    this.agentType = agentType;
    this.description = description;
    this.bus = bus;
    this.db = db;
  }

  /**
   * Called once after construction. Each agent subscribes to relevant events here.
   */
  abstract initialize(): void;

  /**
   * Subscribe to an event type with automatic tracking and cleanup registration.
   */
  protected subscribe(type: AgentEventType, handler: EventHandler): void {
    const wrappedHandler = (event: AgentEvent) => {
      this.eventsProcessed++;
      this.lastActivity = new Date().toISOString();
      handler(event);
    };
    const unsub = this.bus.on(type, wrappedHandler);
    this.unsubscribers.push(unsub);
  }

  /**
   * Emit an event with automatic metrics tracking.
   */
  protected emit(
    type: AgentEventType,
    payload: Record<string, unknown>,
    traceId?: string,
  ): void {
    this.eventsEmitted++;
    this.lastActivity = new Date().toISOString();
    this.bus.emit(type, this.agentId, payload, traceId);
  }

  /**
   * Record an error occurrence.
   */
  protected recordError(): void {
    this.errorCount++;
  }

  /**
   * Update agent status and emit a status change event.
   */
  protected setStatus(newStatus: AgentStatus): void {
    const prev = this.status;
    this.status = newStatus;
    this.emit('agent.status_change', {
      agent_id: this.agentId,
      previous_status: prev,
      new_status: newStatus,
    });
    this.persistState();
  }

  /**
   * Gracefully shut down: unsubscribe all event handlers.
   */
  shutdown(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
    this.status = 'shutdown';
    this.persistState();
  }

  /**
   * Get a health report for this agent.
   */
  getHealth(): AgentHealthReport {
    return {
      agent_id: this.agentId,
      agent_type: this.agentType,
      status: this.status,
      events_processed: this.eventsProcessed,
      events_emitted: this.eventsEmitted,
      error_count: this.errorCount,
      uptime_ms: Date.now() - this.startedAt,
      last_activity: this.lastActivity,
    };
  }

  /**
   * Persist agent state to DB (best-effort).
   */
  private persistState(): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_agent_state
          (agent_id, agent_type, status, description, events_processed, events_emitted, error_count, last_activity, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(agent_id) DO UPDATE SET
          status = excluded.status,
          events_processed = excluded.events_processed,
          events_emitted = excluded.events_emitted,
          error_count = excluded.error_count,
          last_activity = excluded.last_activity,
          updated_at = datetime('now')
      `).run(
        this.agentId,
        this.agentType,
        this.status,
        this.description,
        this.eventsProcessed,
        this.eventsEmitted,
        this.errorCount,
        this.lastActivity,
      );
    } catch {
      // Best-effort — tables may not exist during early bootstrap
    }
  }
}
