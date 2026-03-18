'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ForumThread, ForumReply } from '../lib/forumTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface ThreadDetail {
  thread: ForumThread;
  replies: ForumReply[];
}

interface UseForumThreadResult {
  detail: ThreadDetail | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  postReply: (body: string, parentReplyId?: string) => Promise<boolean>;
  vote: (threadId: string | null, replyId: string | null, value: 1 | -1) => Promise<boolean>;
  acceptAnswer: (replyId: string) => Promise<boolean>;
}

export function useForumThread(threadId: string | null): UseForumThreadResult {
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchThread = useCallback(async () => {
    if (!threadId) { setIsLoading(false); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads/${threadId}`, { headers, signal: controller.signal });
      const json = await res.json();
      if (json.ok) setDetail(json.data);
      else setError(json.error ?? 'Thread not found');
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [threadId]);

  useEffect(() => { fetchThread(); }, [fetchThread]);

  const mutate = useCallback(async (url: string, body: Record<string, unknown>, method = 'POST'): Promise<boolean> => {
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(url, { method, headers, body: JSON.stringify(body) });
      const json = await res.json();
      if (json.ok) { fetchThread(); return true; }
      setError(json.error ?? 'Operation failed');
      return false;
    } catch (err: unknown) {
      setError((err as Error).message);
      return false;
    }
  }, [fetchThread]);

  const postReply = useCallback((body: string, parentReplyId?: string) =>
    mutate(`${API_BASE}/v1/hub/forum/threads/${threadId}/replies`, { body, parent_reply_id: parentReplyId }),
  [mutate, threadId]);

  const vote = useCallback((tid: string | null, replyId: string | null, value: 1 | -1) =>
    mutate(`${API_BASE}/v1/hub/forum/votes`, { thread_id: tid, reply_id: replyId, value }),
  [mutate]);

  const acceptAnswer = useCallback((replyId: string) =>
    mutate(`${API_BASE}/v1/hub/forum/threads/${threadId}/accept`, { reply_id: replyId }, 'PATCH'),
  [mutate, threadId]);

  return { detail, isLoading, error, refresh: fetchThread, postReply, vote, acceptAnswer };
}
