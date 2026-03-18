'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ForumThread, ForumReply } from '../lib/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseThreadResult {
  thread: ForumThread | null;
  replies: ForumReply[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  postReply: (body: string, parentReplyId?: string) => Promise<boolean>;
  vote: (threadId?: string, replyId?: string, value?: 1 | -1) => Promise<boolean>;
}

export function useThread(threadId: string): UseThreadResult {
  const [thread, setThread] = useState<ForumThread | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const getHeaders = () => {
    const token = localStorage.getItem('arc_access_token');
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const fetch_ = useCallback(async () => {
    abortRef.current?.abort();
    const c = new AbortController();
    abortRef.current = c;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads/${threadId}`, { headers, signal: c.signal });
      const json = await res.json();
      if (json.ok) {
        setThread(json.data.thread ?? json.data);
        setReplies(json.data.replies ?? []);
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [threadId]);

  useEffect(() => { fetch_(); }, [fetch_]);

  const postReply = useCallback(async (body: string, parentReplyId?: string) => {
    try {
      const payload: any = { body };
      if (parentReplyId) payload.parent_reply_id = parentReplyId;
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads/${threadId}/replies`, {
        method: 'POST', headers: getHeaders(), body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.ok) { fetch_(); return true; }
      return false;
    } catch { return false; }
  }, [threadId, fetch_]);

  const vote = useCallback(async (tId?: string, rId?: string, value: 1 | -1 = 1) => {
    try {
      const payload: any = { value };
      if (tId) payload.thread_id = tId;
      if (rId) payload.reply_id = rId;
      const res = await fetch(`${API_BASE}/v1/hub/forum/votes`, {
        method: 'POST', headers: getHeaders(), body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.ok) { fetch_(); return true; }
      return false;
    } catch { return false; }
  }, [fetch_]);

  return { thread, replies, isLoading, error, refresh: fetch_, postReply, vote };
}
