'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Workspace, WorkspaceType } from '../lib/workspaceTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseWorkspacesResult {
  workspaces: Workspace[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  createWorkspace: (title: string, description: string | null, workspaceType: WorkspaceType) => Promise<boolean>;
}

export function useWorkspaces(): UseWorkspacesResult {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchWorkspaces = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/workspaces`, { headers, signal: controller.signal });
      const json = await res.json();
      if (json.ok) setWorkspaces(json.data);
      else setError(json.error ?? 'Failed to load workspaces');
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchWorkspaces(); }, [fetchWorkspaces]);

  const createWorkspace = useCallback(async (title: string, description: string | null, workspaceType: WorkspaceType): Promise<boolean> => {
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/v1/hub/workspaces`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title, description, workspace_type: workspaceType }),
      });
      const json = await res.json();
      if (json.ok) { fetchWorkspaces(); return true; }
      setError(json.error ?? 'Failed to create workspace');
      return false;
    } catch (err: unknown) {
      setError((err as Error).message);
      return false;
    }
  }, [fetchWorkspaces]);

  return { workspaces, isLoading, error, refresh: fetchWorkspaces, createWorkspace };
}
