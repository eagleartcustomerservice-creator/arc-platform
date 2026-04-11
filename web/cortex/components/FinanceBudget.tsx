'use client';

import { useState, useMemo } from 'react';
import type { UseFinanceReturn } from '@/lib/personalAI/useFinance';

const COLORS = ['blue', 'gold', 'green', 'purple', 'orange'] as const;
type ColorKey = typeof COLORS[number];

const COLOR_HEX: Record<ColorKey, string> = {
  blue: '#3b82f6', gold: '#e8c97a', green: '#22c55e',
  purple: '#a855f7', orange: '#f97316',
};

function fmt(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

interface Props {
  finance: UseFinanceReturn;
  addingOpen: boolean;
  setAddingOpen: (v: boolean) => void;
}

export function FinanceBudget({ finance, addingOpen, setAddingOpen }: Props) {
  const { budgets, transactions, addBudget, removeBudget, selectedMonth } = finance;

  const [addCategory, setAddCategory] = useState('');
  const [addLimit, setAddLimit] = useState('');
  const [addColor, setAddColor] = useState<ColorKey>('blue');
  const [submitting, setSubmitting] = useState(false);

  const handleAdd = async () => {
    const monthly_limit = parseFloat(addLimit);
    if (isNaN(monthly_limit) || monthly_limit <= 0 || !addCategory.trim()) return;
    setSubmitting(true);
    try {
      await addBudget({ category: addCategory, monthly_limit, color: addColor });
      setAddCategory('');
      setAddLimit('');
      setAddColor('blue');
      setAddingOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  // Compute spending per category from this month's expense transactions
  const spending = useMemo(() => {
    const result: Record<string, number> = {};
    for (const txn of transactions) {
      if (txn.type === 'expense' && txn.date.startsWith(selectedMonth)) {
        result[txn.category] = (result[txn.category] ?? 0) + txn.amount;
      }
    }
    return result;
  }, [transactions, selectedMonth]);

  return (
    <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">

      {addingOpen && (
        <div className="bg-white/5 border border-white/10 rounded-lg p-3 flex flex-wrap gap-2 items-end">
          <input
            placeholder="Category (e.g. Groceries)"
            value={addCategory}
            onChange={(e) => setAddCategory(e.target.value)}
            className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 flex-1 min-w-32"
          />
          <input
            placeholder="Monthly limit $"
            type="number"
            value={addLimit}
            onChange={(e) => setAddLimit(e.target.value)}
            className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 w-32"
          />
          <div className="flex gap-1 items-center">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setAddColor(c)}
                className="w-5 h-5 rounded-full border-2 transition-all"
                style={{
                  background: COLOR_HEX[c],
                  borderColor: addColor === c ? '#fff' : 'transparent',
                }}
                aria-label={c}
              />
            ))}
          </div>
          <button
            onClick={handleAdd}
            disabled={submitting}
            className="px-3 py-1 bg-arc-gold-1/20 text-arc-gold-1 text-[11px] rounded hover:bg-arc-gold-1/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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

      {budgets.length === 0 && (
        <p className="text-white/20 text-[11px]">No budgets yet. Press + Add to create one.</p>
      )}

      {budgets.map((budget) => {
        const spent = spending[budget.category] ?? 0;
        const pct = budget.monthly_limit > 0
          ? Math.min((spent / budget.monthly_limit) * 100, 100)
          : 0;
        const over = spent > budget.monthly_limit;
        const barColor = over ? '#ef4444' : (COLOR_HEX[budget.color] ?? '#3b82f6');

        return (
          <div key={budget.id} className="group bg-white/5 rounded-lg p-3">
            <div className="flex justify-between items-start mb-2">
              <div>
                <div className={`text-[12px] font-medium ${over ? 'text-red-400' : 'text-white/80'}`}>
                  {budget.category}
                  {over && <span className="ml-1 text-[10px]">⚠ over budget</span>}
                </div>
                <div className="text-[9px] text-white/30">
                  ${fmt(spent)} spent of ${fmt(budget.monthly_limit)} limit
                </div>
              </div>
              <button
                onClick={() => removeBudget(budget.id)}
                className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 text-[12px] transition-all"
                aria-label={`delete ${budget.category} budget`}
              >
                ×
              </button>
            </div>
            <div className="h-[5px] bg-white/10 rounded-full">
              <div
                className="h-[5px] rounded-full transition-all"
                style={{ width: `${pct}%`, background: barColor }}
              />
            </div>
            <div className="text-[8px] text-white/30 mt-1">
              {pct.toFixed(0)}% used · ${fmt(Math.max(budget.monthly_limit - spent, 0))} remaining
            </div>
          </div>
        );
      })}
    </div>
  );
}
