'use client';

import { useState } from 'react';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { ExpenseCategory } from '@arc/shared/lib/types';

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
      active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-arc-bg-3 text-arc-text-3'
    }`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

const GL_ACCOUNTS = [
  { code: '5050', label: '5050 — General Operating' },
  { code: '5060', label: '5060 — Vendor Expenses' },
  { code: '5070', label: '5070 — Employee Reimbursements' },
  { code: '5080', label: '5080 — Software & Subscriptions' },
  { code: '5090', label: '5090 — Office & Supplies' },
  { code: '5100', label: '5100 — Travel & Entertainment' },
];

export default function ExpenseCategoriesPage() {
  const { isAuthenticated } = useAuth();
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newForm, setNewForm] = useState({ name: '', code: '', gl_account_code: '5060', description: '' });

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated ? api.adminExpenseCategories.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const categories: ExpenseCategory[] = data?.data?.categories ?? [];
  const activeCount = categories.filter((c) => c.is_active).length;

  const setNew = (key: string, value: string) => setNewForm((f) => ({ ...f, [key]: value }));

  const handleCreate = async () => {
    if (!newForm.name || !newForm.code || !newForm.gl_account_code) {
      setActionError('Name, code, and GL account are required.');
      return;
    }
    setCreating(true);
    setActionError(null);
    try {
      await api.adminExpenseCategories.create({
        name: newForm.name,
        code: newForm.code.toUpperCase(),
        gl_account_code: newForm.gl_account_code,
        description: newForm.description || undefined,
      });
      setNewForm({ name: '', code: '', gl_account_code: '5060', description: '' });
      refetch();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to create category');
    } finally {
      setCreating(false);
    }
  };

  const handleDeactivate = async (categoryId: string) => {
    try {
      await api.adminExpenseCategories.deactivate(categoryId);
      refetch();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-arc-text-1">Expense Categories</h1>
        <p className="mt-2 text-arc-text-2">Manage expense categories and their GL account mappings</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
        {[
          { label: 'Total Categories', value: String(categories.length) },
          { label: 'Active', value: String(activeCount) },
          { label: 'Inactive', value: String(categories.length - activeCount) },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
            <p className="text-xs text-arc-text-3 uppercase tracking-wider">{kpi.label}</p>
            <p className="mt-2 text-2xl font-bold text-arc-text-1">{kpi.value}</p>
          </div>
        ))}
      </div>

      {actionError && (
        <div className="mb-4 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">
          {actionError}
        </div>
      )}

      {/* New Category Form */}
      <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 p-6 mb-6">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-4">New Category</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <input
            type="text"
            value={newForm.name}
            onChange={(e) => setNew('name', e.target.value)}
            placeholder="Name *"
            className="bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#f77f00] placeholder:text-arc-text-3"
          />
          <input
            type="text"
            value={newForm.code}
            onChange={(e) => setNew('code', e.target.value.toUpperCase())}
            placeholder="Code * (e.g. TRAVEL)"
            className="bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#f77f00] placeholder:text-arc-text-3"
          />
          <select
            value={newForm.gl_account_code}
            onChange={(e) => setNew('gl_account_code', e.target.value)}
            className="bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
          >
            {GL_ACCOUNTS.map((a) => (
              <option key={a.code} value={a.code}>{a.label}</option>
            ))}
          </select>
          <input
            type="text"
            value={newForm.description}
            onChange={(e) => setNew('description', e.target.value)}
            placeholder="Description (optional)"
            className="bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#f77f00] placeholder:text-arc-text-3"
          />
        </div>
        <button
          onClick={handleCreate}
          disabled={creating}
          className="mt-4 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#f77f00] rounded-lg hover:bg-[#d62828] transition-colors disabled:opacity-50"
        >
          {creating ? 'Creating…' : 'Create Category'}
        </button>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="text-center py-12 text-arc-text-3">Loading categories…</div>
      ) : error ? (
        <div className="text-center py-12 text-red-400">Failed to load categories</div>
      ) : (
        <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-bg-3 text-arc-text-3 text-xs uppercase tracking-wider">
                <th className="px-4 py-3 text-left">Code</th>
                <th className="px-4 py-3 text-left">Name</th>
                <th className="px-4 py-3 text-left">GL Account</th>
                <th className="px-4 py-3 text-left">Description</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.category_id} className="border-b border-arc-bg-3 hover:bg-arc-bg-3/30 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-arc-text-2">{cat.code}</td>
                  <td className="px-4 py-3 text-arc-text-1 font-medium">{cat.name}</td>
                  <td className="px-4 py-3 text-arc-text-2 font-mono text-xs">{cat.gl_account_code}</td>
                  <td className="px-4 py-3 text-arc-text-2 text-xs">{cat.description ?? '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge active={Boolean(cat.is_active)} />
                  </td>
                  <td className="px-4 py-3">
                    {cat.is_active ? (
                      <button
                        onClick={() => handleDeactivate(cat.category_id)}
                        className="text-red-400 hover:text-red-300 text-xs font-medium"
                      >
                        Deactivate
                      </button>
                    ) : (
                      <span className="text-arc-text-3 text-xs">Inactive</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {categories.length === 0 && (
            <div className="text-center py-12 text-arc-text-3">No categories yet</div>
          )}
        </div>
      )}
    </div>
  );
}
