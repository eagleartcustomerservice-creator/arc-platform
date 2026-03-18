'use client';

import { useMemo } from 'react';

export interface AgentData {
  agent_id: string;
  type: string;
  status: string;
  active_tasks: number;
  capacity: number;
}

export interface OrbPosition {
  id: string;
  label: string;
  x: number;
  y: number;
  utilization: number;
  status: 'active' | 'idle' | 'error';
  activeTasks: number;
  capacity: number;
}

const AGENT_LABELS: Record<string, string> = {
  fraud: 'Fraud',
  verification: 'Verify',
  licensing: 'License',
  conversation: 'Chat',
  command: 'Command',
};

const BASE_RADIUS = 140;
const ACTIVE_PULL = 40; // active agents orbit closer

export function useConstellationData(
  agents: AgentData[],
  centerX: number,
  centerY: number,
): OrbPosition[] {
  return useMemo(() => {
    if (!agents.length) {
      // Default 5 agents in idle state
      const defaults = ['fraud', 'verification', 'licensing', 'conversation', 'command'];
      return defaults.map((type, i) => {
        const angle = (i / defaults.length) * Math.PI * 2 - Math.PI / 2;
        return {
          id: type,
          label: AGENT_LABELS[type] || type,
          x: centerX + Math.cos(angle) * BASE_RADIUS,
          y: centerY + Math.sin(angle) * BASE_RADIUS,
          utilization: 0,
          status: 'idle' as const,
          activeTasks: 0,
          capacity: 5,
        };
      });
    }

    return agents.map((agent, i) => {
      const angle = (i / agents.length) * Math.PI * 2 - Math.PI / 2;
      const utilization = agent.capacity > 0 ? agent.active_tasks / agent.capacity : 0;
      const r = BASE_RADIUS - utilization * ACTIVE_PULL;
      const status: OrbPosition['status'] =
        agent.status === 'error' ? 'error' :
        agent.active_tasks > 0 || agent.status === 'active' ? 'active' : 'idle';

      return {
        id: agent.agent_id || agent.type,
        label: AGENT_LABELS[agent.type] || agent.type,
        x: centerX + Math.cos(angle) * r,
        y: centerY + Math.sin(angle) * r,
        utilization,
        status,
        activeTasks: agent.active_tasks,
        capacity: agent.capacity,
      };
    });
  }, [agents, centerX, centerY]);
}
