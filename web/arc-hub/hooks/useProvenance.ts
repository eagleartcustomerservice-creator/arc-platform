'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ProvenanceLineage, ProvenanceReport, ProvenanceBookmark, ProvenanceStats } from '../lib/provenanceTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const getHeaders = () => {
  const token = localStorage.getItem('arc_access_token');
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
};

export function useProvenanceLineage(masterId: string | null) {
  const [lineage, setLineage] = useState<ProvenanceLineage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetch_ = useCallback(async () => {
    if (!masterId) { setIsLoading(false); return; }
    abortRef.current?.abort();
    const c = new AbortController();
    abortRef.current = c;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/hub/provenance/${masterId}/lineage`, { headers: getHeaders(), signal: c.signal });
      const json = await res.json();
      if (json.ok) setLineage(json.data);
      else setError(json.error);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally { setIsLoading(false); }
  }, [masterId]);

  useEffect(() => { fetch_(); }, [fetch_]);
  return { lineage, isLoading, error, refresh: fetch_ };
}

export function useProvenanceStats() {
  const [stats, setStats] = useState<ProvenanceStats | null>(null);
  const [bookmarks, setBookmarks] = useState<ProvenanceBookmark[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetch_ = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = getHeaders();
      const [statsRes, bkRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/provenance/stats`, { headers }),
        fetch(`${API_BASE}/v1/hub/provenance/bookmarks`, { headers }),
      ]);
      const [statsJson, bkJson] = await Promise.all([statsRes.json(), bkRes.json()]);
      if (statsJson.ok) setStats(statsJson.data);
      if (bkJson.ok) setBookmarks(bkJson.data);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally { setIsLoading(false); }
  }, []);

  useEffect(() => { fetch_(); }, [fetch_]);
  return { stats, bookmarks, isLoading, error, refresh: fetch_ };
}

export function useProvenanceReports(masterId: string | null) {
  const [reports, setReports] = useState<ProvenanceReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetch_ = useCallback(async () => {
    if (!masterId) { setIsLoading(false); return; }
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/hub/provenance/${masterId}/reports`, { headers: getHeaders() });
      const json = await res.json();
      if (json.ok) setReports(json.data);
    } catch { /* ignore */ } finally { setIsLoading(false); }
  }, [masterId]);

  useEffect(() => { fetch_(); }, [fetch_]);

  const generateReport = useCallback(async (reportType: string) => {
    if (!masterId) return;
    await fetch(`${API_BASE}/v1/hub/provenance/${masterId}/report`, {
      method: 'POST', headers: getHeaders(), body: JSON.stringify({ report_type: reportType }),
    });
    fetch_();
  }, [masterId, fetch_]);

  return { reports, isLoading, generateReport, refresh: fetch_ };
}
