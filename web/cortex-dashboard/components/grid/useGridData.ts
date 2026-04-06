'use client';

import { useMemo } from 'react';
import { usePolling } from '@/hooks/usePolling';
import { api } from '@arc/shared/lib/api-client';

export interface WorkflowExecution {
  id: string;
  workflow_id: string;
  workflow_name: string;
  status: string;
  progress: number;
  started_at: string;
  steps: Array<{
    name: string;
    status: string;
    agent?: string;
    duration_ms?: number;
  }>;
}

export interface AgentInfo {
  agent_id: string;
  type: string;
  status: string;
  active_tasks: number;
  capacity: number;
}

export interface AuditEvent {
  id: string;
  type: string;
  principal_id?: string;
  action: string;
  result: string;
  timestamp: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  steps: string[];
  params?: Array<{ name: string; type: string; required?: boolean }>;
}

export function useGridData() {
  const { data: executionsRaw, refresh: refreshExecutions } = usePolling(
    () => api.cortex.governanceExecutions(),
    3000,
  );
  const { data: orchStats, refresh: refreshOrch } = usePolling(
    () => api.cortex.orchestrationStats(),
    5000,
  );
  const { data: auditRaw, refresh: refreshAudit } = usePolling(
    () => api.cortex.governanceAudit(50),
    10000,
  );
  const { data: activeTasks } = usePolling(
    () => api.cortex.tasksActive(),
    3000,
  );
  const { data: workflowsRaw } = usePolling(
    () => api.cortex.governanceWorkflows(),
    30000,
  );

  const executions = useMemo<WorkflowExecution[]>(() => {
    if (!executionsRaw) return [];
    const list = (executionsRaw as Record<string, unknown>)?.executions;
    return Array.isArray(list) ? list as WorkflowExecution[] : [];
  }, [executionsRaw]);

  const agents = useMemo<AgentInfo[]>(() => {
    if (!orchStats) return [];
    const pool = (orchStats as Record<string, unknown>)?.agent_pool;
    return Array.isArray(pool) ? pool as AgentInfo[] : [];
  }, [orchStats]);

  const auditEvents = useMemo<AuditEvent[]>(() => {
    if (!auditRaw) return [];
    const list = (auditRaw as Record<string, unknown>)?.events ?? (auditRaw as Record<string, unknown>)?.audit;
    if (!Array.isArray(list)) return [];
    return list.map((e: any) => ({
      id: e.event_id ?? e.id ?? '',
      type: e.kind ?? e.type ?? '',
      principal_id: e.subject_id ?? e.principal_id,
      action: e.action ?? '',
      result: e.outcome ?? e.result ?? '',
      timestamp: e.timestamp ?? '',
    }));
  }, [auditRaw]);

  const workflows = useMemo<WorkflowDefinition[]>(() => {
    if (!workflowsRaw) return [];
    const list = (workflowsRaw as Record<string, unknown>)?.workflows;
    return Array.isArray(list) ? list as WorkflowDefinition[] : [];
  }, [workflowsRaw]);

  const activeTaskCount = useMemo(() => {
    if (!activeTasks) return 0;
    const execs = (activeTasks as Record<string, unknown>)?.executions;
    return Array.isArray(execs) ? execs.length : 0;
  }, [activeTasks]);

  return {
    executions,
    agents,
    auditEvents,
    workflows,
    activeTaskCount,
    refreshExecutions,
    refreshOrch,
    refreshAudit,
  };
}
