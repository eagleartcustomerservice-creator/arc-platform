// web/cortex/components/FinanceOverview.tsx
'use client';

import { useState, useEffect, useRef } from 'react';
import { useFinanceAccounts } from '@/lib/personalAI/useFinanceAccounts';
import { getTransactions } from '@/lib/personalAI/financeClient';
import type { Transaction } from '@/lib/personalAI/financeClient';
import type { ConnectedAccount } from '@/lib/personalAI/financeAccountsClient';

function fmt(n: number): string {
  return Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function fmtDate(raw: string): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const d = new Date(raw + 'T00:00:00');
  if (d >= today) return 'Today';
  if (d >= yesterday) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function groupByDate(txns: Transaction[]): Array<{ label: string; items: Transaction[] }> {
  const map = new Map<string, Transaction[]>();
  for (const txn of txns) {
    const label = fmtDate(txn.date);
    if (!map.has(label)) map.set(label, []);
    map.get(label)!.push(txn);
  }
  return Array.from(map.entries()).map(([label, items]) => ({ label, items }));
}

function AccountCard({
  account,
  onSelect,
  onDelete,
}: {
  account: ConnectedAccount;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const isCredit = account.account_type === 'credit';
  const balanceColor = isCredit ? 'text-red-400' : 'text-cyan-400';
  const displayBalance = account.balance ?? 0;
  return (
    <div
      onClick={onSelect}
      className="shrink-0 w-36 bg-white/4 border border-white/10 rounded-lg p-3 cursor-pointer hover:bg-white/6 hover:border-cyan-500/20 transition-colors group relative"
    >
      <div className="text-[10px] text-white/30 truncate mb-1">
        {account.institution_name}
      </div>
      <div className="text-[11px] text-white/60 truncate mb-1">{account.account_name}</div>
      <div className={`text-base font-semibold ${balanceColor}`}>
        {account.balance === null
          ? '—'
          : (() => {
              const isNeg = displayBalance < 0 || isCredit;
              return `${isNeg ? '-' : ''}$${fmt(displayBalance)}`;
            })()
        }
      </div>
      {account.mask && (
        <div className="text-[9px] text-white/20 mt-1">····{account.mask}</div>
      )}
      <button
        onClick={e => { e.stopPropagation(); onDelete(); }}
        className="absolute top-1.5 right-1.5 text-[9px] text-white/10 hover:text-red-400/60 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        ✕
      </button>
    </div>
  );
}

export function FinanceOverview({ onSelectAccount }: { onSelectAccount: (id: string) => void }) {
  const { accounts, loading: acctLoading, error, fetchAccounts, openPlaidLink, syncAccount, deleteAccount } = useFinanceAccounts();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const hasSynced = useRef(false);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  // Silent background sync on first mount — once only
  useEffect(() => {
    if (accounts.length > 0 && !hasSynced.current) {
      hasSynced.current = true;
      accounts.forEach(a => syncAccount(a.id));
    }
  }, [accounts, syncAccount]);

  // Refresh transaction feed whenever accounts list changes
  useEffect(() => {
    let cancelled = false;
    getTransactions().then(txns => {
      if (cancelled) return;
      const sorted = [...txns].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 75);
      setTransactions(sorted);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [accounts]);

  const netWorth = accounts.reduce((sum, a) => sum + (a.balance ?? 0), 0);
  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const grouped = groupByDate(transactions);

  return (
    <div className="flex flex-col h-full min-h-0">

      {/* Net Worth Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/8 shrink-0">
        <div>
          <div className="text-[9px] text-white/30 uppercase tracking-wider mb-0.5">Net Worth</div>
          <div className="text-xl font-bold text-white/90">
            {netWorth >= 0 ? '' : '-'}${fmt(netWorth)}
          </div>
        </div>
        <button
          onClick={openPlaidLink}
          className="text-xs text-cyan-400 px-3 py-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 transition-colors"
        >
          + Connect Account
        </button>
      </div>

      {error && (
        <div className="px-4 py-1.5 text-xs text-red-400/80 shrink-0">{error}</div>
      )}

      {/* Account Cards Row */}
      {(accounts.length > 0 || acctLoading) && (
        <div className="flex gap-3 px-4 py-3 overflow-x-auto border-b border-white/6 shrink-0">
          {acctLoading && accounts.length === 0 && (
            <div className="text-xs text-white/20 py-2">Loading accounts…</div>
          )}
          {accounts.map(acct => (
            <AccountCard
              key={acct.id}
              account={acct}
              onSelect={() => onSelectAccount(acct.id)}
              onDelete={() => deleteAccount(acct.id)}
            />
          ))}
        </div>
      )}

      {/* Empty state — no accounts */}
      {accounts.length === 0 && !acctLoading && (
        <div className="flex flex-col items-center justify-center flex-1 gap-3 text-center px-6">
          <div className="text-white/20 text-sm">No accounts connected</div>
          <div className="text-white/10 text-xs max-w-[240px]">
            Click &ldquo;Connect Account&rdquo; to link your bank, credit card, or Venmo
          </div>
        </div>
      )}

      {/* Unified Transaction Feed */}
      {accounts.length > 0 && (
        <div className="flex-1 overflow-y-auto px-4 py-2">
          {transactions.length === 0 && (
            <div className="text-xs text-white/20 text-center py-8">
              Syncing transactions…
            </div>
          )}
          {grouped.map(({ label, items }) => (
            <div key={label} className="mb-4">
              <div className="text-[9px] text-white/25 uppercase tracking-wider mb-2">{label}</div>
              <div className="flex flex-col gap-1">
                {items.map(txn => {
                  const acct = accountMap.get(txn.account_id ?? '');
                  return (
                    <div
                      key={txn.id}
                      className="flex items-center gap-3 px-3 py-2 rounded-md hover:bg-white/3 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-white/75 truncate">{txn.description}</div>
                        <div className="text-[9px] text-white/25 truncate">
                          {acct?.account_name ?? 'Unknown'} · {txn.category}
                        </div>
                      </div>
                      <div className={`text-xs font-medium shrink-0 ${txn.type === 'income' ? 'text-cyan-400' : 'text-red-400'}`}>
                        {txn.type === 'income' ? '+' : '-'}${fmt(txn.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
