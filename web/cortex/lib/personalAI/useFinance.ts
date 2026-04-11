'use client';

import { useState, useEffect, useCallback } from 'react';
import type {
  Transaction, Budget, Goal, RecurringTemplate, MonthlySummary,
} from './financeClient';
import {
  getSummary, getTransactions, createTransaction, deleteTransaction,
  getBudgets, createBudget, deleteBudget,
  getGoals, createGoal, depositGoal as apiDepositGoal, deleteGoal,
  getRecurring, createRecurring, deleteRecurring,
} from './financeClient';

function currentMonthStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export interface UseFinanceReturn {
  summary: MonthlySummary | null;
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  recurring: RecurringTemplate[];
  loading: boolean;
  error: string | null;
  selectedMonth: string;
  setMonth: (m: string) => void;
  addTransaction: (data: Omit<Transaction, 'id'>) => Promise<void>;
  removeTransaction: (id: string) => Promise<void>;
  addBudget: (data: Omit<Budget, 'id'>) => Promise<void>;
  removeBudget: (id: string) => Promise<void>;
  addGoal: (data: Pick<Goal, 'title' | 'target_amount' | 'color'>) => Promise<void>;
  depositToGoal: (id: string, amount: number, date: string) => Promise<void>;
  removeGoal: (id: string) => Promise<void>;
  addRecurring: (data: Omit<RecurringTemplate, 'id'>) => Promise<void>;
  removeRecurring: (id: string) => Promise<void>;
}

export function useFinance(): UseFinanceReturn {
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [recurring, setRecurring] = useState<RecurringTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshMonth = useCallback(async (month: string) => {
    setLoading(true);
    setError(null);
    try {
      const [sum, txns] = await Promise.all([
        getSummary(month),
        getTransactions(month),
      ]);
      setSummary(sum);
      setTransactions(txns);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch static data (budgets, goals, recurring) once on mount
  useEffect(() => {
    let cancelled = false;
    Promise.all([getBudgets(), getGoals(), getRecurring()])
      .then(([b, g, r]) => {
        if (cancelled) return;
        setBudgets(b);
        setGoals(g);
        setRecurring(r);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => { cancelled = true; };
  }, []);

  // Refresh month data whenever selectedMonth changes
  useEffect(() => {
    refreshMonth(selectedMonth);
  }, [selectedMonth, refreshMonth]);

  const setMonth = useCallback((m: string) => setSelectedMonth(m), []);

  const addTransaction = useCallback(async (data: Omit<Transaction, 'id'>) => {
    const txn = await createTransaction(data);
    setTransactions((prev) => [txn, ...prev]);
    const sum = await getSummary(selectedMonth);
    setSummary(sum);
  }, [selectedMonth]);

  const removeTransaction = useCallback(async (id: string) => {
    await deleteTransaction(id);
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    const sum = await getSummary(selectedMonth);
    setSummary(sum);
  }, [selectedMonth]);

  const addBudget = useCallback(async (data: Omit<Budget, 'id'>) => {
    const b = await createBudget(data);
    setBudgets((prev) => [...prev, b]);
  }, []);

  const removeBudget = useCallback(async (id: string) => {
    await deleteBudget(id);
    setBudgets((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const addGoal = useCallback(
    async (data: Pick<Goal, 'title' | 'target_amount' | 'color'>) => {
      const g = await createGoal(data);
      setGoals((prev) => [...prev, g]);
    },
    [],
  );

  const depositToGoal = useCallback(
    async (id: string, amount: number, date: string) => {
      const updated = await apiDepositGoal(id, amount, date);
      setGoals((prev) => prev.map((g) => (g.id === id ? updated : g)));
      const sum = await getSummary(selectedMonth);
      setSummary(sum);
    },
    [selectedMonth],
  );

  const removeGoal = useCallback(async (id: string) => {
    await deleteGoal(id);
    setGoals((prev) => prev.filter((g) => g.id !== id));
  }, []);

  const addRecurring = useCallback(async (data: Omit<RecurringTemplate, 'id'>) => {
    const r = await createRecurring(data);
    setRecurring((prev) => [...prev, r]);
  }, []);

  const removeRecurring = useCallback(async (id: string) => {
    await deleteRecurring(id);
    setRecurring((prev) => prev.filter((r) => r.id !== id));
  }, []);

  return {
    summary, transactions, budgets, goals, recurring,
    loading, error, selectedMonth, setMonth,
    addTransaction, removeTransaction,
    addBudget, removeBudget,
    addGoal, depositToGoal, removeGoal,
    addRecurring, removeRecurring,
  };
}
