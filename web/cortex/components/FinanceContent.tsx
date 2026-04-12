'use client';

import { useState, useEffect } from 'react';
import { useFinance } from '@/lib/personalAI/useFinance';
import type { Transaction, Budget, Goal } from '@/lib/personalAI/financeClient';
import { FinanceTransactions } from './FinanceTransactions';
import { FinanceBudget } from './FinanceBudget';
import { FinanceGoals } from './FinanceGoals';
import { FinanceOverview } from './FinanceOverview';

type SubTab = 'overview' | 'transactions' | 'budget' | 'goals';

const COLOR_HEX: Record<string, string> = {
  blue: '#3b82f6', gold: '#e8c97a', green: '#22c55e',
  purple: '#a855f7', orange: '#f97316',
};

function fmt(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function prevMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function nextMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function BudgetBar({ budget, spent }: { budget: Budget; spent: number }) {
  const pct = budget.monthly_limit > 0
    ? Math.min((spent / budget.monthly_limit) * 100, 100)
    : 0;
  const over = spent > budget.monthly_limit;
  const barColor = over ? '#ef4444' : COLOR_HEX[budget.color] ?? '#3b82f6';
  return (
    <div>
      <div className="flex justify-between text-[10px] mb-1">
        <span className={over ? 'text-red-400' : 'text-white/80'}>{budget.category}</span>
        <span className={over ? 'text-red-400' : 'text-white/40'}>
          ${fmt(spent)} / ${fmt(budget.monthly_limit)}{over ? ' ⚠' : ''}
        </span>
      </div>
      <div className="h-[4px] bg-white/10 rounded-full">
        <div
          className="h-[4px] rounded-full transition-all"
          style={{ width: `${pct}%`, background: barColor }}
        />
      </div>
    </div>
  );
}

function GoalBar({ goal }: { goal: Goal }) {
  const pct = goal.target_amount > 0
    ? Math.min((goal.current_amount / goal.target_amount) * 100, 100)
    : 0;
  return (
    <div className="flex-1 min-w-0">
      <div className="flex justify-between text-[10px] mb-1">
        <span className="text-white/80 truncate">{goal.title}</span>
        <span style={{ color: COLOR_HEX[goal.color] ?? '#e8c97a' }}>
          ${fmt(goal.current_amount)} / ${fmt(goal.target_amount)}
        </span>
      </div>
      <div className="h-[5px] bg-white/10 rounded-full">
        <div
          className="h-[5px] rounded-full transition-all"
          style={{ width: `${pct}%`, background: COLOR_HEX[goal.color] ?? '#e8c97a' }}
        />
      </div>
      <div className="text-[8px] text-white/30 mt-1">
        {pct.toFixed(0)}% · ${fmt(goal.target_amount - goal.current_amount)} to go
      </div>
    </div>
  );
}

function FinanceAccountView({ accountId, onBack }: { accountId: string; onBack: () => void }) {
  const finance = useFinance(accountId);
  const {
    summary, transactions, budgets, goals,
    loading, error, selectedMonth, setMonth,
    addTransaction,
  } = finance;

  const [activeSubTab, setActiveSubTab] = useState<SubTab>('overview');
  const [addingOpen, setAddingOpen] = useState(false);

  // Add transaction form state (used from overview and transactions tabs)
  const [addDate, setAddDate] = useState(localToday());
  const [addAmount, setAddAmount] = useState('');
  const [addCategory, setAddCategory] = useState('');
  const [addDescription, setAddDescription] = useState('');
  const [addType, setAddType] = useState<'income' | 'expense'>('expense');
  const [addSubmitting, setAddSubmitting] = useState(false);

  useEffect(() => {
    if (addingOpen) {
      const today = localToday();
      setAddDate(today.slice(0, 7) === selectedMonth ? today : `${selectedMonth}-01`);
    }
  }, [addingOpen, selectedMonth]);

  const handleAddTransaction = async () => {
    const amount = parseFloat(addAmount);
    if (isNaN(amount) || amount <= 0 || !addCategory || !addDescription) return;
    setAddSubmitting(true);
    try {
      await addTransaction({
        date: addDate, amount, category: addCategory,
        description: addDescription, type: addType, recurring_id: null,
      });
      setAddAmount('');
      setAddCategory('');
      setAddDescription('');
      setAddDate(localToday());
      setAddType('expense');
      setAddingOpen(false);
    } finally {
      setAddSubmitting(false);
    }
  };

  // Compute budget spending from current month transactions
  const budgetSpending: Record<string, number> = {};
  for (const txn of transactions) {
    if (txn.type === 'expense') {
      budgetSpending[txn.category] = (budgetSpending[txn.category] ?? 0) + txn.amount;
    }
  }

  const recentTransactions = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const SUB_TABS: { id: SubTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'transactions', label: 'Transactions' },
    { id: 'budget', label: 'Budget' },
    { id: 'goals', label: 'Goals' },
  ];

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">

      {/* Sub-tab bar */}
      <div className="flex items-center border-b border-white/10 px-4 shrink-0 h-9 gap-1">
        <button
          onClick={onBack}
          className="text-[11px] text-white/30 hover:text-white/60 mr-2 shrink-0"
        >
          ← Back
        </button>
        {SUB_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => { setActiveSubTab(tab.id); setAddingOpen(false); }}
            className={`px-3 h-full text-[11px] border-b-2 transition-colors ${
              activeSubTab === tab.id
                ? 'text-arc-gold-1 border-arc-gold-1'
                : 'text-white/40 border-transparent hover:text-white/70'
            }`}
          >
            {tab.label}
          </button>
        ))}
        {/* Month nav */}
        <div className="flex items-center gap-1 ml-auto">
          <button
            onClick={() => setMonth(prevMonth(selectedMonth))}
            className="text-white/40 hover:text-white/70 text-[12px] px-1"
          >
            ‹
          </button>
          <span className="text-[10px] text-white/40 w-28 text-center">{monthLabel(selectedMonth)}</span>
          <button
            onClick={() => setMonth(nextMonth(selectedMonth))}
            className="text-white/40 hover:text-white/70 text-[12px] px-1"
          >
            ›
          </button>
        </div>
        <button
          onClick={() => setAddingOpen((o) => !o)}
          className="ml-2 text-[10px] px-3 py-1 rounded border border-arc-gold-1/30 text-arc-gold-1 hover:bg-arc-gold-1/10 transition-colors"
        >
          + Add
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 py-2 text-red-400 text-[11px] shrink-0">
          Error: {error}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="px-4 py-3 text-white/30 text-[11px] shrink-0">Loading…</div>
      )}

      {/* Overview Dashboard */}
      {activeSubTab === 'overview' && !loading && (
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">

          {/* Add transaction inline form */}
          {addingOpen && (
            <div className="bg-white/5 border border-white/10 rounded-lg p-3 flex flex-wrap gap-2 items-end">
              <div className="flex gap-1 rounded border border-white/10 overflow-hidden shrink-0">
                {(['expense', 'income'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setAddType(t)}
                    className={`px-3 py-1 text-[10px] transition-colors ${
                      addType === t
                        ? t === 'expense' ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400'
                        : 'text-white/30 hover:text-white/60'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input
                type="date"
                value={addDate}
                onChange={(e) => setAddDate(e.target.value)}
                className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80"
              />
              <input
                placeholder="Amount"
                type="number"
                value={addAmount}
                onChange={(e) => setAddAmount(e.target.value)}
                className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 w-24"
              />
              <input
                placeholder="Category"
                value={addCategory}
                onChange={(e) => setAddCategory(e.target.value)}
                className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 w-28"
              />
              <input
                placeholder="Description"
                value={addDescription}
                onChange={(e) => setAddDescription(e.target.value)}
                className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 flex-1 min-w-32"
              />
              <button
                onClick={handleAddTransaction}
                disabled={addSubmitting}
                className="px-3 py-1 bg-arc-gold-1/20 text-arc-gold-1 text-[11px] rounded hover:bg-arc-gold-1/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Save
              </button>
              <button
                onClick={() => setAddingOpen(false)}
                className="px-3 py-1 text-white/30 text-[11px] hover:text-white/60"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Summary strip */}
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: 'Income', value: summary?.income ?? 0, color: '#22c55e' },
              { label: 'Spent', value: summary?.spent ?? 0, color: '#ef4444' },
              { label: 'Remaining', value: summary?.remaining ?? 0, color: '#e8c97a' },
              { label: 'Saved', value: summary?.saved ?? 0, color: '#a855f7' },
            ].map(({ label, value, color }) => (
              <div
                key={label}
                className="bg-white/5 rounded-lg p-3"
                style={{ borderLeft: `3px solid ${color}` }}
              >
                <div className="text-[9px] uppercase tracking-widest mb-1" style={{ color }}>
                  {label}
                </div>
                <div className="text-lg font-bold text-white">${fmt(value)}</div>
                <div className="text-[9px] text-white/30">this month</div>
              </div>
            ))}
          </div>

          {/* Middle row: budgets + recent transactions */}
          <div className="grid grid-cols-2 gap-3 flex-1">
            <div className="bg-white/5 rounded-lg p-3 flex flex-col gap-3">
              <div className="text-[9px] uppercase tracking-widest text-white/40">Budgets</div>
              {budgets.length === 0 && (
                <p className="text-white/20 text-[10px]">No budgets yet — go to Budget tab to add one.</p>
              )}
              {budgets.map((b) => (
                <BudgetBar key={b.id} budget={b} spent={budgetSpending[b.category] ?? 0} />
              ))}
            </div>

            <div className="bg-white/5 rounded-lg p-3 flex flex-col gap-2">
              <div className="text-[9px] uppercase tracking-widest text-white/40">Recent</div>
              {recentTransactions.length === 0 && (
                <p className="text-white/20 text-[10px]">No transactions this month.</p>
              )}
              {recentTransactions.map((txn) => (
                <div
                  key={txn.id}
                  className="flex justify-between items-center bg-black/20 rounded px-2 py-1.5"
                >
                  <div>
                    <div className="text-[10px] text-white/80">
                      {txn.description}
                      {txn.recurring_id && <span className="ml-1 text-[8px] text-white/40">↻</span>}
                    </div>
                    <div className="text-[8px] text-white/30">{txn.category} · {txn.date}</div>
                  </div>
                  <div className={`text-[11px] font-semibold ${txn.type === 'income' ? 'text-green-400' : 'text-red-400'}`}>
                    {txn.type === 'income' ? '+' : '-'}${fmt(txn.amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Goals row */}
          {goals.length > 0 && (
            <div className="bg-white/5 rounded-lg p-3">
              <div className="text-[9px] uppercase tracking-widest text-white/40 mb-3">Savings Goals</div>
              <div className="flex gap-4">
                {goals.map((g) => <GoalBar key={g.id} goal={g} />)}
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'transactions' && (
        <FinanceTransactions
          finance={finance}
          addingOpen={addingOpen}
          setAddingOpen={setAddingOpen}
        />
      )}
      {activeSubTab === 'budget' && (
        <FinanceBudget finance={finance} addingOpen={addingOpen} setAddingOpen={setAddingOpen} />
      )}
      {activeSubTab === 'goals' && (
        <FinanceGoals finance={finance} addingOpen={addingOpen} setAddingOpen={setAddingOpen} />
      )}
    </div>
  );
}

export function FinanceContent() {
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  if (selectedAccountId === null) {
    return <FinanceOverview onSelectAccount={setSelectedAccountId} />;
  }

  return (
    <FinanceAccountView
      accountId={selectedAccountId}
      onBack={() => setSelectedAccountId(null)}
    />
  );
}
