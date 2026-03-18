// taskTypes.ts
// Unified task abstraction — both external events and internal goals produce
// the same Task structure so the brain pipeline can reason about them uniformly.
//
// This is the critical architectural boundary: the reasoning engine never needs
// to know whether work originated from an external event or a proactive goal.

import { randomUUID } from 'node:crypto';

// ── Types ──

export type TaskSource = 'event' | 'goal';

export interface CortexTask {
  /** Unique task identifier */
  id: string;
  /** Event type or goal action (e.g. 'asset_uploaded', 'verify_asset_batch') */
  type: string;
  /** Whether this task originated from an external event or the goal system */
  source: TaskSource;
  /** Task payload — event data or goal context */
  payload: Record<string, unknown>;
  /** Numeric priority (higher = more urgent) */
  priority: number;
  /** Originating goal ID — enables workflow→goal progress closure */
  goal_id?: string;
  /** Original event source for intent routing (api, user, webhook, schedule, system) */
  event_source?: string;
  /** ISO timestamp */
  timestamp: string;
}

// ── Factory Functions ──

/**
 * Create a task from an external system event.
 */
export function taskFromEvent(
  eventType: string,
  payload: Record<string, unknown>,
  eventSource?: string,
): CortexTask {
  return {
    id: randomUUID(),
    type: eventType,
    source: 'event',
    payload,
    priority: 50,
    event_source: eventSource,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Create a task from a goal evaluation result.
 */
export function taskFromGoal(
  goalId: string,
  actionType: string,
  payload: Record<string, unknown>,
  priority = 50,
): CortexTask {
  return {
    id: randomUUID(),
    type: actionType,
    source: 'goal',
    payload,
    priority,
    goal_id: goalId,
    event_source: 'system',
    timestamp: new Date().toISOString(),
  };
}
