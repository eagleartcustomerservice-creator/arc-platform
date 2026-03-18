'use client';

import { useState, useCallback, useRef } from 'react';
import { api } from '@arc/shared/lib/api-client';

export type IntentPhase = 'idle' | 'parsing' | 'strategizing' | 'deploying' | 'executing' | 'complete' | 'error';

export interface ParsedIntent {
  category: string;
  confidence: number;
  description: string;
  strategies: StrategyVariant[];
}

export interface StrategyVariant {
  id: string;
  name: string;
  score: number;
  risk_tier: 'low' | 'medium' | 'high';
  steps: string[];
  selected?: boolean;
}

export interface ExecutionState {
  goal_id: string;
  task_id?: string;
  progress: number;
  status: string;
  subtasks: Array<{ id: string; name: string; status: string; agent?: string }>;
}

interface UseIntentEngineResult {
  phase: IntentPhase;
  rawInput: string;
  parsedIntent: ParsedIntent | null;
  execution: ExecutionState | null;
  error: string | null;
  submitIntent: (text: string) => Promise<void>;
  selectStrategy: (strategyId: string) => void;
  deploy: () => Promise<void>;
  reset: () => void;
}

export function useIntentEngine(): UseIntentEngineResult {
  const [phase, setPhase] = useState<IntentPhase>('idle');
  const [rawInput, setRawInput] = useState('');
  const [parsedIntent, setParsedIntent] = useState<ParsedIntent | null>(null);
  const [execution, setExecution] = useState<ExecutionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const submitIntent = useCallback(async (text: string) => {
    setRawInput(text);
    setPhase('parsing');
    setError(null);
    setParsedIntent(null);
    setExecution(null);
    stopPolling();

    try {
      const preview = await api.cortex.tasksPreview(text);
      const data = preview as Record<string, unknown>;

      // Build strategies from preview response
      const strategies: StrategyVariant[] = [];
      const plan = data?.plan as Record<string, unknown> | undefined;
      const variants = (plan?.variants ?? data?.strategies ?? []) as Array<Record<string, unknown>>;

      if (variants.length > 0) {
        variants.forEach((v, i) => {
          strategies.push({
            id: v.id as string ?? `strategy-${i}`,
            name: v.name as string ?? v.title as string ?? `Strategy ${i + 1}`,
            score: (v.score as number) ?? (v.confidence as number) ?? 0.7,
            risk_tier: (v.risk_tier as 'low' | 'medium' | 'high') ?? 'medium',
            steps: (v.steps as string[]) ?? [],
            selected: i === 0,
          });
        });
      } else {
        // Synthesize a single strategy from the preview
        strategies.push({
          id: 'default',
          name: (data?.title as string) ?? 'Recommended Approach',
          score: (data?.confidence as number) ?? 0.8,
          risk_tier: 'low',
          steps: (data?.steps as string[]) ?? ['Analyze', 'Process', 'Report'],
          selected: true,
        });
      }

      setParsedIntent({
        category: (data?.category as string) ?? (plan?.category as string) ?? 'general',
        confidence: (data?.confidence as number) ?? 0.85,
        description: (data?.description as string) ?? (data?.summary as string) ?? text,
        strategies,
      });
      setPhase('strategizing');
    } catch (err) {
      setError((err as Error).message);
      setPhase('error');
    }
  }, [stopPolling]);

  const selectStrategy = useCallback((strategyId: string) => {
    setParsedIntent((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        strategies: prev.strategies.map((s) => ({ ...s, selected: s.id === strategyId })),
      };
    });
  }, []);

  const deploy = useCallback(async () => {
    if (!parsedIntent) return;
    setPhase('deploying');

    try {
      const selected = parsedIntent.strategies.find((s) => s.selected) ?? parsedIntent.strategies[0];
      const goalResult = await api.cortex.goalCreate(
        selected.name,
        parsedIntent.category,
        'high',
      );
      const goalData = goalResult as Record<string, unknown>;
      const goalId = (goalData?.goal_id ?? goalData?.id ?? 'unknown') as string;

      // Start the goal
      await api.cortex.goalStart(goalId);

      setExecution({
        goal_id: goalId,
        progress: 0,
        status: 'running',
        subtasks: selected.steps.map((step, i) => ({
          id: `subtask-${i}`,
          name: step,
          status: i === 0 ? 'running' : 'pending',
        })),
      });
      setPhase('executing');

      // Poll for progress
      pollRef.current = setInterval(async () => {
        try {
          const progress = await api.cortex.goalDetail(goalId);
          const pd = progress as Record<string, unknown>;
          const pct = (pd?.progress as number) ?? 0;
          const status = (pd?.status as string) ?? 'running';

          setExecution((prev) => {
            if (!prev) return prev;
            const tasks = (pd?.tasks as Array<Record<string, unknown>>) ?? [];
            return {
              ...prev,
              progress: pct,
              status,
              subtasks: prev.subtasks.map((st, i) => ({
                ...st,
                status: tasks[i]?.status as string ?? (pct > ((i + 1) / prev.subtasks.length) * 100 ? 'completed' : st.status),
                agent: tasks[i]?.agent as string ?? st.agent,
              })),
            };
          });

          if (status === 'completed' || status === 'failed' || status === 'cancelled') {
            stopPolling();
            setPhase('complete');
          }
        } catch { /* continue polling */ }
      }, 2000);
    } catch (err) {
      setError((err as Error).message);
      setPhase('error');
    }
  }, [parsedIntent, stopPolling]);

  const reset = useCallback(() => {
    stopPolling();
    setPhase('idle');
    setRawInput('');
    setParsedIntent(null);
    setExecution(null);
    setError(null);
  }, [stopPolling]);

  return { phase, rawInput, parsedIntent, execution, error, submitIntent, selectStrategy, deploy, reset };
}
