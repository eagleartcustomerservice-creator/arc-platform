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

export function useFinance(accountId?: string): UseFinanceReturn {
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
        getSummary(month, accountId),
        getTransactions(month, undefined, accountId),
      ]);
      setSummary(sum);
      setTransactions(txns);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [accountId]);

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

  // Refresh month data whenever selectedMonth or accountId changes
  useEffect(() => {
    refreshMonth(selectedMonth);
  }, [selectedMonth, refreshMonth]);

  const setMonth = useCallback((m: string) => setSelectedMonth(m), []);

  const addTransaction = useCallback(async (data: Omit<Transaction, 'id'>) => {
    setError(null);
    try {
      const txn = await createTransaction(data);
      setTransactions((prev) => [txn, ...prev]);
      const sum = await getSummary(selectedMonth, accountId);
      setSummary(sum);
    } catch (e) {
      setError(String(e));
    }
  }, [selectedMonth, accountId]);

  const removeTransaction = useCallback(async (id: string) => {
    setError(null);
    try {
      await deleteTransaction(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      const sum = await getSummary(selectedMonth, accountId);
      setSummary(sum);
    } catch (e) {
      setError(String(e));
    }
  }, [selectedMonth, accountId]);

  const addBudget = useCallback(async (data: Omit<Budget, 'id'>) => {
    setError(null);
    try {
      const b = await createBudget(data);
      setBudgets((prev) => [...prev, b]);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const removeBudget = useCallback(async (id: string) => {
    setError(null);
    try {
      await deleteBudget(id);
      setBudgets((prev) => prev.filter((b) => b.id !== id));
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const addGoal = useCallback(
    async (data: Pick<Goal, 'title' | 'target_amount' | 'color'>) => {
      setError(null);
      try {
        const g = await createGoal(data);
        setGoals((prev) => [...prev, g]);
      } catch (e) {
        setError(String(e));
      }
    },
    [],
  );

  const depositToGoal = useCallback(
    async (id: string, amount: number, date: string) => {
      setError(null);
      try {
        const updated = await apiDepositGoal(id, amount, date);
        setGoals((prev) => prev.map((g) => (g.id === id ? updated : g)));
        const sum = await getSummary(selectedMonth, accountId);
        setSummary(sum);
      } catch (e) {
        setError(String(e));
      }
    },
    [selectedMonth, accountId],
  );

  const removeGoal = useCallback(async (id: string) => {
    setError(null);
    try {
      await deleteGoal(id);
      setGoals((prev) => prev.filter((g) => g.id !== id));
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const addRecurring = useCallback(async (data: Omit<RecurringTemplate, 'id'>) => {
    setError(null);
    try {
      const r = await createRecurring(data);
      setRecurring((prev) => [...prev, r]);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const removeRecurring = useCallback(async (id: string) => {
    setError(null);
    try {
      await deleteRecurring(id);
      setRecurring((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      setError(String(e));
    }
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
