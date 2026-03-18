'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { ExpenseWithCategory } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'draft' | 'submitted' | 'approved' | 'paid' | 'rejected' | 'void';

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    submitted: 'bg-blue-500/10 text-blue-400',
    approved: 'bg-emerald-500/10 text-emerald-400',
    paid: 'bg-violet-500/10 text-violet-400',
    rejected: 'bg-red-500/10 text-red-400',
    void: 'bg-arc-bg-3 text-arc-text-3',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${map[status] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function formatCents(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

export default function ExpensesPage() {
  const { isAuthenticated } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminExpenses.list(statusFilter !== 'all' ? { status: statusFilter } : undefined) : Promise.resolve(null)),
    [isAuthenticated, statusFilter],
  );

  const expenses: ExpenseWithCategory[] = data?.data?.expenses ?? [];
  const total = data?.data?.total ?? 0;

  const thisMonth = new Date().toISOString().slice(0, 7);
  const monthlyExpenses = expenses.filter((e) => e.expense_date.startsWith(thisMonth));
  const totalThisMonth = monthlyExpenses.reduce((sum, e) => sum + e.amount_cents, 0);
  const pendingApproval = expenses.filter((e) => e.status === 'submitted').length;
  const paid = expenses.filter((e) => e.status === 'paid').length;
  const rejected = expenses.filter((e) => e.status === 'rejected').length;

  const tabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'draft', label: 'Draft' },
    { key: 'submitted', label: 'Submitted' },
    { key: 'approved', label: 'Approved' },
    { key: 'paid', label: 'Paid' },
    { key: 'rejected', label: 'Rejected' },
    { key: 'void', label: 'Void' },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Expenses</h1>
          <p className="mt-2 text-arc-text-2">Track and approve company expenses</p>
        </div>
        <Link
          href="/expenses/new"
          className="px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          New Expense
        </Link>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total This Month', value: formatCents(totalThisMonth) },
          { label: 'Pending Approval', value: String(pendingApproval) },
          { label: 'Paid', value: String(paid) },
          { label: 'Rejected', value: String(rejected) },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
            <p className="text-xs text-arc-text-3 uppercase tracking-wider">{kpi.label}</p>
            <p className="mt-2 text-2xl font-bold text-arc-text-1">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Status Tabs */}
      <div className="flex gap-1 mb-6 border-b border-arc-bg-3">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              statusFilter === tab.key
                ? 'text-[#b17ce3] border-b-2 border-[#b17ce3]'
                : 'text-arc-text-2 hover:text-arc-text-1'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="text-center py-12 text-arc-text-3">Loading expenses…</div>
      ) : error ? (
        <div className="text-center py-12 text-red-400">Failed to load expenses</div>
      ) : expenses.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">No expenses found</div>
      ) : (
        <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-bg-3 text-arc-text-3 text-xs uppercase tracking-wider">
                <th className="px-4 py-3 text-left">Number</th>
                <th className="px-4 py-3 text-left">Vendor</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr key={expense.expense_id} className="border-b border-arc-bg-3 hover:bg-arc-bg-3/30 transition-colors">
                  <td className="px-4 py-3 font-mono text-arc-text-2 text-xs">
                    {expense.expense_number ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-arc-text-1 font-medium">{expense.vendor_name}</td>
                  <td className="px-4 py-3 text-arc-text-2">{expense.category.name}</td>
                  <td className="px-4 py-3 text-right text-arc-text-1 font-medium">
                    {formatCents(expense.amount_cents, expense.currency)}
                  </td>
                  <td className="px-4 py-3 text-arc-text-2">{expense.expense_date}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={expense.status} />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/expenses/${expense.expense_id}`}
                      className="text-[#b17ce3] hover:text-[#9d4edd] text-xs font-medium"
                    >
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {total > expenses.length && (
            <div className="px-4 py-3 text-xs text-arc-text-3 border-t border-arc-bg-3">
              Showing {expenses.length} of {total} expenses
            </div>
          )}
        </div>
      )}
    </div>
  );
}
