'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { WorkspaceDetail } from '../lib/workspaceTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseWorkspaceDetailResult {
  detail: WorkspaceDetail | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  addMember: (personId: string, role?: string) => Promise<boolean>;
  removeMember: (personId: string) => Promise<boolean>;
  addAsset: (masterId: string, note?: string) => Promise<boolean>;
  updateAssetStatus: (masterId: string, status: string) => Promise<boolean>;
}

export function useWorkspaceDetail(workspaceId: string | null): UseWorkspaceDetailResult {
  const [detail, setDetail] = useState<WorkspaceDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchDetail = useCallback(async () => {
    if (!workspaceId) { setIsLoading(false); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/workspaces/${workspaceId}`, { headers, signal: controller.signal });
      const json = await res.json();
      if (json.ok) setDetail(json.data);
      else setError(json.error ?? 'Workspace not found');
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => { fetchDetail(); }, [fetchDetail]);

  const mutate = useCallback(async (url: string, method: string, body?: Record<string, unknown>): Promise<boolean> => {
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json();
      if (json.ok) { fetchDetail(); return true; }
      setError(json.error ?? 'Operation failed');
      return false;
    } catch (err: unknown) {
      setError((err as Error).message);
      return false;
    }
  }, [fetchDetail]);

  const addMember = useCallback((personId: string, role = 'viewer') =>
    mutate(`${API_BASE}/v1/hub/workspaces/${workspaceId}/members`, 'POST', { person_id: personId, role }),
  [mutate, workspaceId]);

  const removeMember = useCallback((personId: string) =>
    mutate(`${API_BASE}/v1/hub/workspaces/${workspaceId}/members/${personId}`, 'DELETE'),
  [mutate, workspaceId]);

  const addAsset = useCallback((masterId: string, note?: string) =>
    mutate(`${API_BASE}/v1/hub/workspaces/${workspaceId}/assets`, 'POST', { master_id: masterId, note }),
  [mutate, workspaceId]);

  const updateAssetStatus = useCallback((masterId: string, status: string) =>
    mutate(`${API_BASE}/v1/hub/workspaces/${workspaceId}/assets/${masterId}`, 'PATCH', { status }),
  [mutate, workspaceId]);

  return { detail, isLoading, error, refresh: fetchDetail, addMember, removeMember, addAsset, updateAssetStatus };
}
