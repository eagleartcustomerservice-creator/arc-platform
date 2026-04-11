'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  contactsApi,
  Contact,
  AuthStatus,
  SyncPreview,
  SyncApplyRequest,
  SyncApplyResult,
} from './contactsClient';

export interface UseContactsReturn {
  contacts: Contact[];
  loading: boolean;
  error: string | null;
  authStatus: AuthStatus | null;
  createContact: (data: Omit<Partial<Contact>, 'id' | 'source' | 'created_at' | 'updated_at'>) => Promise<void>;
  updateContact: (id: string, data: Omit<Partial<Contact>, 'id' | 'created_at' | 'updated_at'>) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
  getAuthUrl: () => Promise<string>;
  getSyncPreview: () => Promise<SyncPreview>;
  applySync: (req: SyncApplyRequest) => Promise<SyncApplyResult>;
  search: (query: string) => void;
  filterByTag: (tag: string | null) => void;
}

export function useContacts(): UseContactsReturn {
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setAllContacts(await contactsApi.list());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    try {
      setAuthStatus(await contactsApi.authStatus());
    } catch {
      // non-fatal — auth status failure should not break contacts list
    }
  }, []);

  useEffect(() => {
    fetchAll();
    fetchAuthStatus();
  }, [fetchAll, fetchAuthStatus]);

  const contacts = useMemo(() => {
    let result = allContacts;
    if (query) {
      const q = query.toLowerCase();
      result = result.filter(
        c =>
          c.name.toLowerCase().includes(q) ||
          c.company.toLowerCase().includes(q) ||
          c.emails.some(e => e.value.toLowerCase().includes(q))
      );
    }
    if (activeTag) {
      result = result.filter(c => c.tags.includes(activeTag));
    }
    return result;
  }, [allContacts, query, activeTag]);

  const createContact = useCallback(
    async (data: Omit<Partial<Contact>, 'id' | 'source' | 'created_at' | 'updated_at'>) => {
      setError(null);
      await contactsApi.create(data);
      await fetchAll();
    },
    [fetchAll]
  );

  const updateContact = useCallback(
    async (id: string, data: Omit<Partial<Contact>, 'id' | 'created_at' | 'updated_at'>) => {
      setError(null);
      await contactsApi.update(id, data);
      await fetchAll();
    },
    [fetchAll]
  );

  const deleteContact = useCallback(
    async (id: string) => {
      setError(null);
      await contactsApi.delete(id);
      await fetchAll();
    },
    [fetchAll]
  );

  const refreshAuthStatus = useCallback(async () => {
    await fetchAuthStatus();
  }, [fetchAuthStatus]);

  const getAuthUrl = useCallback(async () => {
    const { url } = await contactsApi.authUrl();
    return url;
  }, []);

  const getSyncPreview = useCallback(async () => contactsApi.syncPreview(), []);

  const applySync = useCallback(
    async (req: SyncApplyRequest) => {
      const result = await contactsApi.syncApply(req);
      await fetchAll();
      await fetchAuthStatus();
      return result;
    },
    [fetchAll, fetchAuthStatus]
  );

  return {
    contacts,
    loading,
    error,
    authStatus,
    createContact,
    updateContact,
    deleteContact,
    refreshAuthStatus,
    getAuthUrl,
    getSyncPreview,
    applySync,
    search: setQuery,
    filterByTag: setActiveTag,
  };
}
