'use client';

import { useRef, useEffect } from 'react';
import type { ThoughtFragment, ThoughtPoolHandle } from './types';

type EventStreamInput = {
  events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
  latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
} | null | undefined;

const MAX_POOL = 200;
const POLL_INTERVAL = 30_000;

const EVENT_MAP: Record<string, { type: ThoughtFragment['type']; textKey: string; fallback: string; status: string }> = {
  // ── Cortex colon-format events ──
  'task:completed':      { type: 'task',     textKey: 'task_name',  fallback: 'Task completed',       status: 'completed' },
  'task:failed':         { type: 'task',     textKey: 'task_name',  fallback: 'Task failed',          status: 'failed' },
  'agent:dispatched':    { type: 'agent',    textKey: 'agent_id',   fallback: 'Agent dispatched',     status: 'running' },
  'goal:progress':       { type: 'goal',     textKey: 'goal_title', fallback: 'Goal progress',        status: 'active' },
  'goal:completed':      { type: 'goal',     textKey: 'goal_title', fallback: 'Goal completed',       status: 'completed' },
  'learning:experience': { type: 'learning', textKey: 'summary',    fallback: 'New insight',          status: 'completed' },
  'digest:generated':    { type: 'event',    textKey: 'digest_id',  fallback: 'Digest generated',     status: 'completed' },
  'insight:generated':   { type: 'learning', textKey: 'insight',    fallback: 'Intelligence insight',  status: 'completed' },
  'notification:proactive': { type: 'event', textKey: 'message',    fallback: 'Proactive notification', status: 'active' },
  'alert:intelligence':  { type: 'event',    textKey: 'alert',      fallback: 'Intelligence alert',   status: 'active' },
  'strategy:evolved':    { type: 'learning', textKey: 'variant',    fallback: 'Strategy evolved',     status: 'completed' },

  // ── Domain dot-format events (from domain_event poller) ──
  'exchange.order_placed':       { type: 'event',    textKey: 'master_id',    fallback: 'Exchange order',      status: 'active' },
  'exchange.order_matched':      { type: 'event',    textKey: 'master_id',    fallback: 'Trade matched',       status: 'completed' },
  'exchange.trade_settled':      { type: 'event',    textKey: 'master_id',    fallback: 'Trade settled',       status: 'completed' },
  'exchange.halt_triggered':     { type: 'event',    textKey: 'reason',       fallback: 'Circuit breaker',     status: 'active' },
  'licensing.deal_created':      { type: 'entity',   textKey: 'deal_type',    fallback: 'Licensing deal',      status: 'active' },
  'licensing.deal_signed':       { type: 'entity',   textKey: 'master_id',    fallback: 'Deal signed',         status: 'completed' },
  'licensing.royalty_paid':      { type: 'event',    textKey: 'amount_usd',   fallback: 'Royalty payment',     status: 'completed' },
  'community.post_created':     { type: 'entity',   textKey: 'title',        fallback: 'New post',            status: 'active' },
  'community.follow_created':   { type: 'event',    textKey: 'follower_id',  fallback: 'New follow',          status: 'completed' },
  'community.badge_earned':     { type: 'event',    textKey: 'badge_name',   fallback: 'Badge earned',        status: 'completed' },
  'community.gallery_published': { type: 'entity',  textKey: 'title',        fallback: 'Gallery published',   status: 'completed' },
  'creator.work_published':     { type: 'entity',   textKey: 'title',        fallback: 'Work published',      status: 'completed' },
  'creator.payout_initiated':   { type: 'event',    textKey: 'amount_usd',   fallback: 'Creator payout',      status: 'active' },
  'efos.job_submitted':         { type: 'task',     textKey: 'substrate',    fallback: 'EFOS job',            status: 'active' },
  'efos.sublimation_completed': { type: 'task',     textKey: 'master_id',    fallback: 'Sublimation done',    status: 'completed' },
  'efos.calibration_passed':    { type: 'event',    textKey: 'delta_e',      fallback: 'Calibration passed',  status: 'completed' },
  'trust.scan_approved':        { type: 'event',    textKey: 'scan_type',    fallback: 'Scan approved',       status: 'completed' },
  'trust.scan_blocked':         { type: 'event',    textKey: 'scan_type',    fallback: 'Scan blocked',        status: 'failed' },
  'trust.certificate_issued':   { type: 'entity',   textKey: 'certificate_type', fallback: 'Certificate issued', status: 'completed' },
  'trust.artwork_registered':   { type: 'entity',   textKey: 'registry_type', fallback: 'Artwork registered', status: 'completed' },
  'cortex.execution_started':   { type: 'task',     textKey: 'intent_category', fallback: 'Execution started', status: 'active' },
  'cortex.execution_completed': { type: 'task',     textKey: 'goal_id',      fallback: 'Execution done',      status: 'completed' },
  'cortex.goal_created':        { type: 'goal',     textKey: 'title',        fallback: 'New goal',            status: 'active' },
  'cortex.goal_completed':      { type: 'goal',     textKey: 'title',        fallback: 'Goal achieved',       status: 'completed' },
  'cortex.agent_dispatched':    { type: 'agent',    textKey: 'agent_type',   fallback: 'Agent deployed',      status: 'running' },
  'cortex.tool_invoked':        { type: 'event',    textKey: 'execution_id', fallback: 'Tool invoked',        status: 'active' },
  'cortex.policy_decision':     { type: 'event',    textKey: 'effect',       fallback: 'Policy decision',     status: 'completed' },
  'cortex.learning_recorded':   { type: 'learning', textKey: 'intent_category', fallback: 'Learning recorded', status: 'completed' },
};

function eventToFragment(event: { type: string; data: Record<string, unknown> }): ThoughtFragment | null {
  const mapping = EVENT_MAP[event.type];
  if (!mapping) return null;
  return {
    id: `${event.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: (event.data[mapping.textKey] as string) || mapping.fallback,
    type: mapping.type,
    status: mapping.status,
    entityId: (event.data.execution_id ?? event.data.goal_id ?? event.data.agent_id) as string | undefined,
    timestamp: Date.now(),
    priority: 1.0,
  };
}

function evictLowest(pool: ThoughtFragment[]): void {
  if (pool.length <= MAX_POOL) return;
  pool.sort((a, b) => b.priority - a.priority);
  pool.length = MAX_POOL;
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

export function useThoughtPool(
  eventStream: EventStreamInput,
): React.MutableRefObject<ThoughtPoolHandle> {
  const poolRef = useRef<ThoughtFragment[]>([]);
  const taskCountRef = useRef(0);
  const lastEventRef = useRef<string | null>(null);

  const handleRef = useRef<ThoughtPoolHandle>(null!);
  if (handleRef.current === null) {
    handleRef.current = {
      getFragment: () => pickWeighted(poolRef.current),
      get ratio() { return Math.min(0.05 + 0.045 * taskCountRef.current, 0.50); },
      get taskCount() { return taskCountRef.current; },
      getActiveThoughts: () => poolRef.current.filter(f => f.priority > 0),
    };
  }

  // Bootstrap + poll
  useEffect(() => {
    let cancelled = false;

    async function fetchPool() {
      try {
        const { api } = await import('@arc/shared/lib/api-client');

        const [tasksRes, goalsRes, learningRes] = await Promise.allSettled([
          api.cortex.tasksActive(),
          api.cortex.goalsSummary(),
          api.cortex.learningExperiences(10),
        ]);

        if (cancelled) return;

        const newFragments: ThoughtFragment[] = [];

        if (tasksRes.status === 'fulfilled' && tasksRes.value?.ok) {
          const tasks = tasksRes.value.tasks ?? tasksRes.value.data ?? [];
          for (const t of tasks) {
            newFragments.push({
              id: `task-${t.execution_id ?? t.id ?? Math.random()}`,
              text: t.task_name ?? t.title ?? t.summary ?? 'Active task',
              type: 'task',
              status: 'running',
              entityId: t.execution_id ?? t.id,
              timestamp: Date.now(),
              priority: 0.5,
            });
          }
        }

        if (goalsRes.status === 'fulfilled' && goalsRes.value?.ok) {
          const goals = goalsRes.value.goals ?? goalsRes.value.data ?? [];
          for (const g of goals) {
            newFragments.push({
              id: `goal-${g.goal_id ?? g.id ?? Math.random()}`,
              text: g.title ?? g.goal_title ?? 'Active goal',
              type: 'goal',
              status: g.status ?? 'active',
              entityId: g.goal_id ?? g.id,
              timestamp: Date.now(),
              priority: 0.5,
            });
          }
        }

        if (learningRes.status === 'fulfilled' && learningRes.value?.ok) {
          const experiences = learningRes.value.experiences ?? learningRes.value.data ?? [];
          for (const l of experiences) {
            newFragments.push({
              id: `learn-${l.id ?? Math.random()}`,
              text: l.summary ?? l.description ?? 'New insight',
              type: 'learning',
              status: 'completed',
              entityId: l.id,
              timestamp: Date.now(),
              priority: 0.5,
            });
          }
        }

        // Merge: update existing by entityId, add new, remove stale
        const freshKeys = new Set(newFragments.map(nf => nf.entityId ?? nf.id));
        const existing = new Map(poolRef.current.map(f => [f.entityId ?? f.id, f]));
        for (const nf of newFragments) {
          const key = nf.entityId ?? nf.id;
          const old = existing.get(key);
          if (old) {
            old.text = nf.text;
            old.status = nf.status;
            old.priority = Math.max(old.priority, 0.7);
          } else {
            poolRef.current.push(nf);
          }
        }
        // Remove task/goal fragments whose entityId no longer appears in API response
        poolRef.current = poolRef.current.filter(f => {
          if ((f.type === 'task' || f.type === 'goal') && f.entityId) {
            return freshKeys.has(f.entityId);
          }
          return true; // keep SSE-only fragments (agent, learning, event)
        });

        // Decay priorities
        for (const f of poolRef.current) {
          f.priority *= 0.92;
        }

        evictLowest(poolRef.current);

        // Update taskCount
        taskCountRef.current = poolRef.current.filter(
          f => f.type === 'task' && f.status === 'running'
        ).length;

      } catch {
        // Silently fail — pool starts empty, SSE and next poll will populate
      }
    }

    fetchPool();
    const interval = setInterval(fetchPool, POLL_INTERVAL);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // SSE push — watch eventStream.latest
  useEffect(() => {
    if (!eventStream?.latest) return;
    const key = `${eventStream.latest.type}-${eventStream.latest.timestamp}`;
    if (key === lastEventRef.current) return;
    lastEventRef.current = key;

    const fragment = eventToFragment(eventStream.latest);
    if (!fragment) return;

    poolRef.current.push(fragment);
    evictLowest(poolRef.current);

    // Update taskCount on task events
    if (fragment.type === 'task') {
      taskCountRef.current = poolRef.current.filter(
        f => f.type === 'task' && f.status === 'running'
      ).length;
    }
  }, [eventStream?.latest]);

  return handleRef as React.MutableRefObject<ThoughtPoolHandle>;
}
