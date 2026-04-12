// web/cortex/lib/personalAI/useFinanceAccounts.ts
'use client';

import { useState, useCallback, useEffect } from 'react';
import { usePlaidLink } from 'react-plaid-link';
import { financeAccountsApi } from './financeAccountsClient';
import type { ConnectedAccount } from './financeAccountsClient';

export interface UseFinanceAccountsReturn {
  accounts: ConnectedAccount[];
  loading: boolean;
  syncing: Set<string>;
  error: string | null;
  fetchAccounts: () => Promise<void>;
  openPlaidLink: () => Promise<void>;
  syncAccount: (id: string) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
}

export function useFinanceAccounts(): UseFinanceAccountsReturn {
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [linkToken, setLinkToken] = useState<string | null>(null);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await financeAccountsApi.listAccounts();
      setAccounts(list);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const { open: openLink, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: async (public_token, metadata) => {
      setError(null);
      try {
        const plaid_account_id = metadata.accounts[0]?.id ?? '';
        await financeAccountsApi.exchangeToken(public_token, plaid_account_id);
        await fetchAccounts();
      } catch (e) {
        setError(String(e));
      } finally {
        setLinkToken(null);
      }
    },
  });

  useEffect(() => {
    if (linkToken && ready) openLink();
  }, [linkToken, ready, openLink]);

  const openPlaidLink = useCallback(async () => {
    setError(null);
    try {
      const { link_token } = await financeAccountsApi.getLinkToken();
      setLinkToken(link_token);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const syncAccount = useCallback(async (id: string) => {
    setSyncing(prev => new Set([...prev, id]));
    try {
      await financeAccountsApi.syncAccount(id);
      await fetchAccounts();
    } catch (e) {
      setError(String(e));
    } finally {
      setSyncing(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, [fetchAccounts]);

  const deleteAccount = useCallback(async (id: string) => {
    setError(null);
    try {
      await financeAccountsApi.deleteAccount(id);
      setAccounts(prev => prev.filter(a => a.id !== id));
    } catch (e) {
      setError(String(e));
    }
  }, []);

  return { accounts, loading, syncing, error, fetchAccounts, openPlaidLink, syncAccount, deleteAccount };
}
