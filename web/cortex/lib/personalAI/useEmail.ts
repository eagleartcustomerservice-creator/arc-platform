// web/cortex/lib/personalAI/useEmail.ts
'use client';

import { useState, useEffect, useCallback } from 'react';
import { emailApi } from './emailClient';
import type {
  ThreadListItem, EmailThread, EmailLabel, Signature,
  EmailAuthStatus, SendRequest, ReplyRequest, ForwardRequest, ModifyRequest,
} from './emailClient';

export interface UseEmailReturn {
  threads: ThreadListItem[];
  selectedThread: EmailThread | null;
  labels: EmailLabel[];
  selectedLabelId: string;
  loading: boolean;
  threadLoading: boolean;
  error: string | null;
  authStatus: EmailAuthStatus | null;
  signatures: Signature[];
  nextPageToken: string | null;
  selectLabel: (labelId: string) => void;
  search: (query: string) => void;
  loadMore: () => Promise<void>;
  selectThread: (threadId: string) => Promise<void>;
  sendEmail: (req: SendRequest) => Promise<void>;
  replyToThread: (threadId: string, req: ReplyRequest) => Promise<void>;
  forwardThread: (threadId: string, req: ForwardRequest) => Promise<void>;
  modifyThread: (threadId: string, req: ModifyRequest) => Promise<void>;
  trashThread: (threadId: string) => Promise<void>;
  createSignature: (name: string, html: string, isDefault: boolean) => Promise<void>;
  updateSignature: (id: string, data: Partial<Omit<Signature, 'id'>>) => Promise<void>;
  deleteSignature: (id: string) => Promise<void>;
  refreshAuthStatus: () => Promise<EmailAuthStatus>;
  getAuthUrl: () => Promise<string>;
}

export function useEmail(): UseEmailReturn {
  const [threads, setThreads] = useState<ThreadListItem[]>([]);
  const [selectedThread, setSelectedThread] = useState<EmailThread | null>(null);
  const [labels, setLabels] = useState<EmailLabel[]>([]);
  const [selectedLabelId, setSelectedLabelId] = useState('INBOX');
  const [activeQuery, setActiveQuery] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<EmailAuthStatus | null>(null);
  const [signatures, setSignatures] = useState<Signature[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);

  const refreshAuthStatus = useCallback(async (): Promise<EmailAuthStatus> => {
    const status = await emailApi.authStatus();
    setAuthStatus(status);
    return status;
  }, []);

  const fetchLabels = useCallback(async () => {
    const list = await emailApi.listLabels();
    setLabels(list);
  }, []);

  const fetchThreads = useCallback(async (labelId: string, q?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await emailApi.listThreads(labelId, q);
      setThreads(result.threads);
      setNextPageToken(result.next_page_token);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSignatures = useCallback(async () => {
    const sigs = await emailApi.listSignatures();
    setSignatures(sigs);
  }, []);

  useEffect(() => {
    refreshAuthStatus().then((status) => {
      if (status.authenticated) {
        fetchLabels();
        fetchThreads('INBOX');
        fetchSignatures();
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectLabel = useCallback((labelId: string) => {
    setSelectedLabelId(labelId);
    setSelectedThread(null);
    setActiveQuery(undefined);
    fetchThreads(labelId);
  }, [fetchThreads]);

  const search = useCallback((q: string) => {
    setActiveQuery(q || undefined);
    setSelectedThread(null);
    fetchThreads(selectedLabelId, q || undefined);
  }, [selectedLabelId, fetchThreads]);

  const loadMore = useCallback(async () => {
    if (!nextPageToken) return;
    setLoading(true);
    try {
      const result = await emailApi.listThreads(selectedLabelId, activeQuery, nextPageToken);
      setThreads(prev => [...prev, ...result.threads]);
      setNextPageToken(result.next_page_token);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [nextPageToken, selectedLabelId, activeQuery]);

  const selectThread = useCallback(async (threadId: string) => {
    setThreadLoading(true);
    try {
      const thread = await emailApi.getThread(threadId);
      setSelectedThread(thread);
      setThreads(prev =>
        prev.map(t =>
          t.id === threadId
            ? { ...t, unread: false, labels: t.labels.filter(l => l !== 'UNREAD') }
            : t
        )
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setThreadLoading(false);
    }
  }, []);

  const sendEmail = useCallback(async (req: SendRequest) => {
    setError(null);
    await emailApi.send(req);
    fetchThreads(selectedLabelId, activeQuery);
  }, [selectedLabelId, activeQuery, fetchThreads]);

  const replyToThread = useCallback(async (threadId: string, req: ReplyRequest) => {
    setError(null);
    await emailApi.reply(threadId, req);
    const updated = await emailApi.getThread(threadId);
    setSelectedThread(updated);
    fetchThreads(selectedLabelId, activeQuery);
  }, [selectedLabelId, activeQuery, fetchThreads]);

  const forwardThread = useCallback(async (threadId: string, req: ForwardRequest) => {
    setError(null);
    await emailApi.forward(threadId, req);
  }, []);

  const modifyThread = useCallback(async (threadId: string, req: ModifyRequest) => {
    setError(null);
    await emailApi.modify(threadId, req);
    if (req.remove_labels?.includes('INBOX') || req.remove_labels?.includes(selectedLabelId)) {
      setThreads(prev => prev.filter(t => t.id !== threadId));
      if (selectedThread?.id === threadId) setSelectedThread(null);
    }
  }, [selectedLabelId, selectedThread]);

  const trashThread = useCallback(async (threadId: string) => {
    setError(null);
    await emailApi.trash(threadId);
    setThreads(prev => prev.filter(t => t.id !== threadId));
    if (selectedThread?.id === threadId) setSelectedThread(null);
  }, [selectedThread]);

  const createSignature = useCallback(async (name: string, html: string, isDefault: boolean) => {
    setError(null);
    await emailApi.createSignature({ name, html, is_default: isDefault });
    fetchSignatures();
  }, [fetchSignatures]);

  const updateSignature = useCallback(async (id: string, data: Partial<Omit<Signature, 'id'>>) => {
    setError(null);
    await emailApi.updateSignature(id, data);
    fetchSignatures();
  }, [fetchSignatures]);

  const deleteSignature = useCallback(async (id: string) => {
    setError(null);
    await emailApi.deleteSignature(id);
    fetchSignatures();
  }, [fetchSignatures]);

  const getAuthUrl = useCallback(async (): Promise<string> => {
    const res = await emailApi.authUrl();
    return res.url;
  }, []);

  return {
    threads, selectedThread, labels, selectedLabelId,
    loading, threadLoading, error, authStatus, signatures, nextPageToken,
    selectLabel, search, loadMore, selectThread,
    sendEmail, replyToThread, forwardThread, modifyThread, trashThread,
    createSignature, updateSignature, deleteSignature,
    refreshAuthStatus, getAuthUrl,
  };
}
