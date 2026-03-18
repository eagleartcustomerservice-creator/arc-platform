import { describe, it, expect } from 'vitest';
import type { ThoughtFragment } from '../../lib/tesseract/types';

/* ── Test the pure logic functions used by useThoughtPool ── */

function adaptiveRatio(taskCount: number): number {
  return Math.min(0.05 + 0.045 * taskCount, 0.50);
}

function decayPriorities(pool: ThoughtFragment[], boost: Set<string>): void {
  for (const f of pool) {
    f.priority *= 0.92;
    if (boost.has(f.id)) f.priority = Math.max(f.priority, 0.7);
  }
}

function evictLowest(pool: ThoughtFragment[], maxSize: number): void {
  if (pool.length <= maxSize) return;
  pool.sort((a, b) => b.priority - a.priority);
  pool.length = maxSize;
}

function pickWeighted(pool: ThoughtFragment[]): ThoughtFragment | null {
  if (pool.length === 0) return null;
  const totalWeight = pool.reduce((s, f) => s + f.priority, 0);
  if (totalWeight <= 0) return null;
  let r = Math.random() * totalWeight;
  for (const f of pool) {
    r -= f.priority;
    if (r <= 0) return f;
  }
  return pool[pool.length - 1];
}

describe('useThoughtPool — adaptive ratio', () => {
  it('0 tasks → 5%', () => {
    expect(adaptiveRatio(0)).toBeCloseTo(0.05);
  });

  it('5 tasks → 27.5%', () => {
    expect(adaptiveRatio(5)).toBeCloseTo(0.275);
  });

  it('10+ tasks → 50% cap', () => {
    expect(adaptiveRatio(10)).toBeCloseTo(0.50);
    expect(adaptiveRatio(20)).toBeCloseTo(0.50);
  });
});

describe('useThoughtPool — priority decay', () => {
  it('decays all priorities by 0.92', () => {
    const pool: ThoughtFragment[] = [
      { id: 'a', text: 'x', type: 'task', timestamp: 0, priority: 1.0 },
      { id: 'b', text: 'y', type: 'goal', timestamp: 0, priority: 0.5 },
    ];
    decayPriorities(pool, new Set());
    expect(pool[0].priority).toBeCloseTo(0.92);
    expect(pool[1].priority).toBeCloseTo(0.46);
  });

  it('boosts active items to 0.7 minimum', () => {
    const pool: ThoughtFragment[] = [
      { id: 'a', text: 'x', type: 'task', timestamp: 0, priority: 0.3 },
    ];
    decayPriorities(pool, new Set(['a']));
    expect(pool[0].priority).toBeCloseTo(0.7);
  });
});

describe('useThoughtPool — eviction', () => {
  it('trims pool to maxSize keeping highest priority', () => {
    const pool: ThoughtFragment[] = Array.from({ length: 5 }, (_, i) => ({
      id: String(i), text: `t${i}`, type: 'task' as const,
      timestamp: 0, priority: i * 0.1,
    }));
    evictLowest(pool, 3);
    expect(pool).toHaveLength(3);
    expect(pool[0].priority).toBeGreaterThanOrEqual(pool[1].priority);
    expect(pool[1].priority).toBeGreaterThanOrEqual(pool[2].priority);
  });

  it('does nothing when pool is under maxSize', () => {
    const pool: ThoughtFragment[] = [
      { id: '1', text: 'a', type: 'task', timestamp: 0, priority: 1 },
    ];
    evictLowest(pool, 200);
    expect(pool).toHaveLength(1);
  });
});

describe('useThoughtPool — weighted selection', () => {
  it('returns null for empty pool', () => {
    expect(pickWeighted([])).toBeNull();
  });

  it('returns the only item in a single-item pool', () => {
    const pool: ThoughtFragment[] = [
      { id: '1', text: 'solo', type: 'task', timestamp: 0, priority: 1 },
    ];
    expect(pickWeighted(pool)?.id).toBe('1');
  });

  it('higher priority items are selected more often', () => {
    const pool: ThoughtFragment[] = [
      { id: 'high', text: 'h', type: 'task', timestamp: 0, priority: 0.9 },
      { id: 'low', text: 'l', type: 'task', timestamp: 0, priority: 0.1 },
    ];
    const counts: Record<string, number> = { high: 0, low: 0 };
    for (let i = 0; i < 1000; i++) {
      const pick = pickWeighted(pool);
      if (pick) counts[pick.id]++;
    }
    expect(counts.high).toBeGreaterThan(counts.low * 5);
  });
});

describe('useThoughtPool — SSE event mapping', () => {
  const eventToFragment = (event: { type: string; data: Record<string, unknown> }): ThoughtFragment | null => {
    const map: Record<string, { type: ThoughtFragment['type']; textKey: string; fallback: string; status: string }> = {
      'task:completed': { type: 'task', textKey: 'task_name', fallback: 'Task completed', status: 'completed' },
      'task:failed': { type: 'task', textKey: 'task_name', fallback: 'Task failed', status: 'failed' },
      'agent:dispatched': { type: 'agent', textKey: 'agent_id', fallback: 'Agent dispatched', status: 'running' },
      'goal:progress': { type: 'goal', textKey: 'goal_title', fallback: 'Goal progress', status: 'active' },
      'goal:completed': { type: 'goal', textKey: 'goal_title', fallback: 'Goal completed', status: 'completed' },
      'learning:experience': { type: 'learning', textKey: 'summary', fallback: 'New insight', status: 'completed' },
    };
    const mapping = map[event.type];
    if (!mapping) return null;
    return {
      id: `${event.type}-${Date.now()}`,
      text: (event.data[mapping.textKey] as string) || mapping.fallback,
      type: mapping.type,
      status: mapping.status,
      entityId: (event.data.execution_id ?? event.data.goal_id ?? event.data.agent_id) as string | undefined,
      timestamp: Date.now(),
      priority: 1.0,
    };
  };

  it('maps task:completed to task fragment', () => {
    const f = eventToFragment({ type: 'task:completed', data: { task_name: 'Analyze prints' } });
    expect(f).not.toBeNull();
    expect(f!.type).toBe('task');
    expect(f!.text).toBe('Analyze prints');
    expect(f!.status).toBe('completed');
  });

  it('uses fallback text when data key is missing', () => {
    const f = eventToFragment({ type: 'agent:dispatched', data: {} });
    expect(f!.text).toBe('Agent dispatched');
  });

  it('returns null for unknown event types', () => {
    const f = eventToFragment({ type: 'unknown:event', data: {} });
    expect(f).toBeNull();
  });

  it('maps all 6 SSE event types', () => {
    const types = [
      'task:completed', 'task:failed', 'agent:dispatched',
      'goal:progress', 'goal:completed', 'learning:experience',
    ];
    for (const type of types) {
      const f = eventToFragment({ type, data: {} });
      expect(f).not.toBeNull();
    }
  });
});
