// web/cortex/lib/personalAI/financeAccountsClient.ts

const BASE = '/api/personal/finance/accounts';

async function req<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error(`Accounts API ${res.status}: ${path}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (null as T);
}

export interface ConnectedAccount {
  id: string;
  institution_name: string;
  account_name: string;
  account_type: string;
  mask: string;
  balance: number | null;
  last_synced: string | null;
}

export const financeAccountsApi = {
  getLinkToken: () => req<{ link_token: string }>('/link-token'),
  exchangeToken: (public_token: string, plaid_account_id: string) =>
    req<ConnectedAccount>('/exchange', {
      method: 'POST',
      body: JSON.stringify({ public_token, plaid_account_id }),
    }),
  listAccounts: () => req<ConnectedAccount[]>('/'),
  syncAccount: (id: string) =>
    req<{ synced: number; account_id: string }>(`/${id}/sync`, { method: 'POST' }),
  deleteAccount: (id: string) =>
    req<{ deleted: string }>(`/${id}`, { method: 'DELETE' }),
};
