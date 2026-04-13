'use client';

import { useState, useEffect } from 'react';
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

export function FinanceGoals({ finance, addingOpen, setAddingOpen }: Props) {
  const { goals, addGoal, depositToGoal, removeGoal, selectedMonth } = finance;

  const [addTitle, setAddTitle] = useState('');
  const [addTarget, setAddTarget] = useState('');
  const [addColor, setAddColor] = useState<ColorKey>('gold');
  const [submitting, setSubmitting] = useState(false);

  const [depositGoalId, setDepositGoalId] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositDate, setDepositDate] = useState(localToday());
  const [depositSubmitting, setDepositSubmitting] = useState(false);

  // Reset deposit date to selectedMonth when form opens
  useEffect(() => {
    if (depositGoalId !== null) {
      const today = localToday();
      const currentMonth = today.slice(0, 7);
      setDepositDate(currentMonth === selectedMonth ? today : `${selectedMonth}-01`);
    }
  }, [depositGoalId, selectedMonth]);

  const handleAddGoal = async () => {
    const target_amount = parseFloat(addTarget);
    if (isNaN(target_amount) || target_amount <= 0 || !addTitle.trim()) return;
    setSubmitting(true);
    try {
      await addGoal({ title: addTitle, target_amount, color: addColor });
      setAddTitle('');
      setAddTarget('');
      setAddColor('gold');
      setAddingOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeposit = async (id: string) => {
    const amount = parseFloat(depositAmount);
    if (isNaN(amount) || amount <= 0 || !depositDate) return;
    setDepositSubmitting(true);
    try {
      await depositToGoal(id, amount, depositDate);
      setDepositAmount('');
      setDepositDate(localToday());
      setDepositGoalId(null);
    } finally {
      setDepositSubmitting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">

      {addingOpen && (
        <div className="bg-white/5 border border-white/10 rounded-lg p-3 flex flex-wrap gap-2 items-end">
          <input
            placeholder="Goal name (e.g. Emergency Fund)"
            value={addTitle}
            onChange={(e) => setAddTitle(e.target.value)}
            className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 flex-1 min-w-40"
          />
          <input
            placeholder="Target amount $"
            type="number"
            value={addTarget}
            onChange={(e) => setAddTarget(e.target.value)}
            className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 w-36"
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
            onClick={handleAddGoal}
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

      {goals.length === 0 && (
        <p className="text-white/20 text-[11px]">No goals yet. Press + Add to create one.</p>
      )}

      {goals.map((goal) => {
        const pct = goal.target_amount > 0
          ? Math.min((goal.current_amount / goal.target_amount) * 100, 100)
          : 0;
        const color = COLOR_HEX[goal.color] ?? '#e8c97a';
        const isDepositing = depositGoalId === goal.id;

        return (
          <div key={goal.id} className="group bg-white/5 rounded-lg p-3">
            <div className="flex justify-between items-start mb-2">
              <div>
                <div className="text-[12px] font-medium text-white/80">{goal.title}</div>
                <div className="text-[9px] text-white/30">
                  ${fmt(goal.current_amount)} saved of ${fmt(goal.target_amount)} target
                </div>
              </div>
              <div className="flex gap-2 items-center">
                <button
                  onClick={() => {
                    setDepositGoalId(isDepositing ? null : goal.id);
                    setDepositAmount('');
                  }}
                  className="text-[10px] px-2 py-0.5 rounded border border-white/10 text-white/40 hover:text-white/70 hover:border-white/30 transition-colors"
                >
                  Deposit
                </button>
                <button
                  onClick={() => removeGoal(goal.id)}
                  className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 text-[12px] transition-all"
                  aria-label={`delete ${goal.title} goal`}
                >
                  ×
                </button>
              </div>
            </div>

            <div className="h-[6px] bg-white/10 rounded-full mb-1">
              <div
                className="h-[6px] rounded-full transition-all"
                style={{ width: `${pct}%`, background: color }}
              />
            </div>
            <div className="text-[8px] text-white/30">
              {pct.toFixed(0)}% · ${fmt(goal.target_amount - goal.current_amount)} to go
            </div>

            {isDepositing && (
              <div className="mt-2 flex gap-2 items-center flex-wrap">
                <input
                  type="number"
                  placeholder="Amount $"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 w-24"
                />
                <input
                  type="date"
                  value={depositDate}
                  onChange={(e) => setDepositDate(e.target.value)}
                  className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80"
                />
                <button
                  onClick={() => handleDeposit(goal.id)}
                  disabled={depositSubmitting}
                  className="px-3 py-1 text-[11px] rounded text-white/80 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ background: `${color}22`, border: `1px solid ${color}44` }}
                >
                  Save
                </button>
                <button
                  onClick={() => setDepositGoalId(null)}
                  className="px-2 py-1 text-[10px] text-white/30 hover:text-white/60"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
