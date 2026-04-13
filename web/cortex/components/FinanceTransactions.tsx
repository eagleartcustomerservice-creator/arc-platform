'use client';

import { useState, useEffect } from 'react';
import type { UseFinanceReturn } from '@/lib/personalAI/useFinance';
import type { Transaction } from '@/lib/personalAI/financeClient';

function fmt(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface Props {
  finance: UseFinanceReturn;
  addingOpen: boolean;
  setAddingOpen: (v: boolean) => void;
}

export function FinanceTransactions({ finance, addingOpen, setAddingOpen }: Props) {
  const { transactions, addTransaction, removeTransaction, selectedMonth } = finance;

  const [addDate, setAddDate] = useState(localToday());
  const [addAmount, setAddAmount] = useState('');
  const [addCategory, setAddCategory] = useState('');
  const [addDescription, setAddDescription] = useState('');
  const [addType, setAddType] = useState<'income' | 'expense'>('expense');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (addingOpen) {
      const today = localToday();
      const currentMonth = today.slice(0, 7);
      setAddDate(currentMonth === selectedMonth ? today : `${selectedMonth}-01`);
    }
  }, [addingOpen, selectedMonth]);

  const handleAdd = async () => {
    const amount = parseFloat(addAmount);
    if (isNaN(amount) || amount <= 0 || !addCategory || !addDescription) return;
    setSubmitting(true);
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
      setSubmitting(false);
    }
  };

  // Group by date descending
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
  const grouped: Record<string, Transaction[]> = {};
  for (const txn of sorted) {
    if (!grouped[txn.date]) grouped[txn.date] = [];
    grouped[txn.date].push(txn);
  }
  const dates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  return (
    <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">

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
            onClick={handleAdd}
            disabled={submitting}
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

      {dates.length === 0 && (
        <p className="text-white/20 text-[11px]">No transactions this month. Press + Add to log one.</p>
      )}

      {dates.map((date) => (
        <div key={date}>
          <div className="text-[9px] uppercase tracking-widest text-white/30 mb-1 px-1">{date}</div>
          <div className="flex flex-col gap-1">
            {grouped[date].map((txn) => (
              <div
                key={txn.id}
                className="group flex justify-between items-center bg-white/5 rounded px-3 py-2 hover:bg-white/10 transition-colors"
              >
                <div>
                  <div className="text-[11px] text-white/80">
                    {txn.description}
                    {txn.recurring_id && <span className="ml-1 text-[9px] text-white/40">↻</span>}
                  </div>
                  <div className="text-[9px] text-white/30">{txn.category}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className={`text-[12px] font-semibold ${txn.type === 'income' ? 'text-green-400' : 'text-red-400'}`}>
                    {txn.type === 'income' ? '+' : '-'}${fmt(txn.amount)}
                  </div>
                  <button
                    onClick={() => removeTransaction(txn.id)}
                    className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 text-[10px] transition-all"
                    aria-label={`delete ${txn.id}`}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
