'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import type { CortexEvent } from '@arc/shared/hooks/useEventStream';
import { PanelContainer } from '../shared/PanelContainer';
import { CortexCore } from './CortexCore';
import { AgentOrb } from './AgentOrb';
import { useConstellationData, type AgentData } from './useConstellationData';

interface AgentConstellationProps {
  agents: AgentData[];
  latestEvent: CortexEvent | null;
}

export function AgentConstellation({ agents, latestEvent }: AgentConstellationProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 500, h: 400 });
  const [flashingAgent, setFlashingAgent] = useState<string | null>(null);

  // Resize observer for responsive SVG
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Flash agent on dispatch event
  useEffect(() => {
    if (latestEvent?.type === 'agent:dispatched') {
      const agentId = (latestEvent.data as Record<string, unknown>)?.agent_id as string;
      if (agentId) {
        setFlashingAgent(agentId);
        const timer = setTimeout(() => setFlashingAgent(null), 1000);
        return () => clearTimeout(timer);
      }
    }
  }, [latestEvent]);

  const cx = size.w / 2;
  const cy = size.h / 2;
  const orbs = useConstellationData(agents, 0, 0); // positions relative to center

  const hasActiveAgents = agents.some((a) => a.active_tasks > 0 || a.status === 'active');

  // Orbital guide rings
  const innerR = 100;
  const outerR = 140;

  return (
    <PanelContainer title="Agent Constellation" className="h-full flex flex-col">
      <div ref={containerRef} className="flex-1 min-h-0 relative">
        <svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="w-full h-full"
        >
          {/* Ambient grid */}
          <defs>
            <pattern id="field-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="var(--arc-border-1)" strokeWidth="0.5" opacity="0.3" />
            </pattern>
            <radialGradient id="center-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--arc-gold-1)" stopOpacity="0.06" />
              <stop offset="100%" stopColor="var(--arc-gold-1)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width={size.w} height={size.h} fill="url(#field-grid)" />

          {/* Center glow */}
          <circle cx={cx} cy={cy} r={160} fill="url(#center-glow)" />

          {/* Orbital guide rings */}
          <circle cx={cx} cy={cy} r={outerR} fill="none" stroke="var(--arc-border-1)" strokeWidth={0.5} strokeDasharray="4 6" opacity={0.4} />
          <circle cx={cx} cy={cy} r={innerR} fill="none" stroke="var(--arc-border-1)" strokeWidth={0.5} strokeDasharray="4 6" opacity={0.3} />

          {/* Connection lines from agents to center */}
          {orbs.map((orb) => (
            <line
              key={`line-${orb.id}`}
              x1={cx}
              y1={cy}
              x2={cx + orb.x}
              y2={cy + orb.y}
              stroke={orb.status === 'active' ? 'var(--arc-gold-border)' : 'var(--arc-border-1)'}
              strokeWidth={0.5}
              opacity={orb.status === 'active' ? 0.6 : 0.2}
            />
          ))}

          {/* Center CORTEX core */}
          <CortexCore cx={cx} cy={cy} isActive={hasActiveAgents} />

          {/* Agent orbs (translate to center-relative coords) */}
          <g transform={`translate(${cx}, ${cy})`}>
            {orbs.map((orb) => (
              <AgentOrb
                key={orb.id}
                orb={orb}
                isFlashing={flashingAgent === orb.id || flashingAgent === orb.label.toLowerCase()}
              />
            ))}
          </g>
        </svg>
      </div>
    </PanelContainer>
  );
}
