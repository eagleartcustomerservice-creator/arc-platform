'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Invitation, InviteStats } from '../lib/invitationTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseInvitationsResult {
  sent: Invitation[];
  received: Invitation[];
  stats: InviteStats | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  sendInvitation: (tier: string, email?: string, message?: string) => Promise<Invitation | null>;
  revokeInvitation: (id: string) => Promise<boolean>;
}

export function useInvitations(): UseInvitationsResult {
  const [sent, setSent] = useState<Invitation[]>([]);
  const [received, setReceived] = useState<Invitation[]>([]);
  const [stats, setStats] = useState<InviteStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const getHeaders = () => {
    const token = localStorage.getItem('arc_access_token');
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const fetchAll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const headers = getHeaders();
      const opts = { headers, signal: controller.signal };
      const [sentRes, recvRes, statsRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/invitations/sent`, opts),
        fetch(`${API_BASE}/v1/hub/invitations/received`, opts),
        fetch(`${API_BASE}/v1/hub/invitations/stats`, opts),
      ]);
      const [sentJson, recvJson, statsJson] = await Promise.all([
        sentRes.json(), recvRes.json(), statsRes.json(),
      ]);
      if (sentJson.ok) setSent(sentJson.data);
      if (recvJson.ok) setReceived(recvJson.data);
      if (statsJson.ok) setStats(statsJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const sendInvitation = useCallback(async (tier: string, email?: string, message?: string) => {
    try {
      const res = await fetch(`${API_BASE}/v1/hub/invitations`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ tier, email, message }),
      });
      const json = await res.json();
      if (json.ok) { fetchAll(); return json.data as Invitation; }
      setError(json.error ?? 'Failed to send');
      return null;
    } catch (err: unknown) {
      setError((err as Error).message);
      return null;
    }
  }, [fetchAll]);

  const revokeInvitation = useCallback(async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/v1/hub/invitations/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      const json = await res.json();
      if (json.ok) { fetchAll(); return true; }
      setError(json.error ?? 'Failed to revoke');
      return false;
    } catch (err: unknown) {
      setError((err as Error).message);
      return false;
    }
  }, [fetchAll]);

  return { sent, received, stats, isLoading, error, refresh: fetchAll, sendInvitation, revokeInvitation };
}
