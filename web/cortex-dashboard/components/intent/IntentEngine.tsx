'use client';

import { useMemo, useEffect } from 'react';
import { usePolling } from '@/hooks/usePolling';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useStreamingChat, type ChatMessage } from '@arc/shared/hooks/useStreamingChat';
import { api } from '@arc/shared/lib/api-client';
import { GlowDot } from '@/components/field/shared/GlowDot';
import { useIntentEngine } from './useIntentEngine';
import { InputBar } from './InputBar';
import { IntentVisualization } from './IntentVisualization';
import { StrategyTree } from './StrategyTree';
import { ExecutionTracker } from './ExecutionTracker';
import { AgentAssignment } from './AgentAssignment';

export function IntentEngine() {
  const {
    phase, rawInput, parsedIntent, execution, error,
    submitIntent, selectStrategy, deploy, reset,
  } = useIntentEngine();

  const { messages, isStreaming, currentStream, sendMessage, resetSession } = useStreamingChat();
  const { latest, connected } = useEventStream();

  /* ── Agent polling ─────────────────────────────────────── */
  const { data: orchStats } = usePolling(() => api.cortex.orchestrationStats(), 5000);

  const agents = useMemo(() => {
    if (!orchStats) return [];
    const pool = (orchStats as Record<string, unknown>)?.agent_pool;
    return Array.isArray(pool)
      ? (pool as Array<{ agent_id: string; type: string; status: string; active_tasks: number; capacity: number }>)
      : [];
  }, [orchStats]);

  const activeAgents = agents.filter((a) => a.status === 'active' || a.active_tasks > 0);

  /* ── Conversational input (when strategizing, forward to chat) ── */
  const handleSubmit = (text: string) => {
    if (phase === 'idle' || phase === 'error' || phase === 'complete') {
      reset();
      resetSession();
      submitIntent(text);
    } else if (phase === 'strategizing') {
      sendMessage(text);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1 bg-arc-bg-1/60 backdrop-blur-xl shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold tracking-wide text-arc-text-1 font-display">Intent Engine</h1>
          <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
          <div className="flex items-center gap-1.5">
            <GlowDot status={connected ? 'connected' : 'error'} size={6} />
            <span className="text-[11px] text-arc-text-3">{connected ? 'Live' : 'Offline'}</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span
            className="inline-flex rounded-[var(--arc-radius-pill)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider border"
            style={{
              color: phase === 'error' ? 'var(--arc-danger)' : 'var(--arc-gold-1)',
              borderColor: phase === 'error' ? 'var(--arc-danger)' : 'var(--arc-gold-border)',
              background: phase === 'error'
                ? 'color-mix(in srgb, var(--arc-danger) 10%, transparent)'
                : 'var(--arc-gold-dim)',
            }}
          >
            {phase}
          </span>
          {phase !== 'idle' && (
            <button
              onClick={() => { reset(); resetSession(); }}
              className="text-[11px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* 3-panel layout */}
      <div className="flex-1 flex gap-3 p-3 min-h-0 overflow-hidden">
        {/* Left: Chat panel */}
        <div className="w-80 shrink-0 flex flex-col rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 overflow-hidden">
          <div className="border-b border-arc-border-1 px-4 py-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Intent Input</h3>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
            {messages.map((msg: ChatMessage) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={[
                    'max-w-[85%] rounded-[var(--arc-radius-button)] px-3 py-2 text-xs',
                    msg.role === 'user'
                      ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                      : 'bg-arc-bg-3 text-arc-text-1 border border-arc-border-1',
                  ].join(' ')}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {isStreaming && currentStream && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-[var(--arc-radius-button)] px-3 py-2 text-xs bg-arc-bg-3 text-arc-text-1 border border-arc-border-1">
                  {currentStream}
                  <span className="inline-block w-1 h-3 ml-0.5 bg-arc-gold-1 animate-pulse" />
                </div>
              </div>
            )}
            {error && (
              <div className="rounded-[var(--arc-radius-button)] bg-arc-danger/10 border border-arc-danger/30 px-3 py-2 text-xs text-arc-danger">
                {error}
              </div>
            )}
          </div>
          <InputBar phase={phase} onSubmit={handleSubmit} />
        </div>

        {/* Center: Strategy visualization */}
        <div className="flex-1 flex flex-col rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 overflow-hidden min-w-0">
          <div className="border-b border-arc-border-1 px-4 py-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Strategy</h3>
          </div>
          <div className="flex-1 overflow-y-auto">
            <IntentVisualization phase={phase} rawInput={rawInput} parsedIntent={parsedIntent} />
            {parsedIntent && (
              <StrategyTree
                strategies={parsedIntent.strategies}
                phase={phase}
                onSelect={selectStrategy}
                onDeploy={deploy}
              />
            )}
            {phase === 'idle' && (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <p className="text-sm text-arc-text-2 mb-1">Declare your intent</p>
                  <p className="text-xs text-arc-text-3">Type a natural language command to begin</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Execution tracker + agents */}
        <div className="w-72 shrink-0 flex flex-col gap-3 min-h-0">
          <div className="flex-1 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 overflow-hidden flex flex-col min-h-0">
            <div className="border-b border-arc-border-1 px-4 py-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Execution</h3>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0">
              <ExecutionTracker execution={execution} phase={phase} />
            </div>
          </div>
          <div className="h-64 shrink-0 rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 overflow-y-auto">
            <AgentAssignment agents={activeAgents} />
          </div>
        </div>
      </div>
    </div>
  );
}
