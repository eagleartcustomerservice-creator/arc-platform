'use client';

/**
 * Transaction History Component
 *
 * Displays platform transactions with filtering and refund capabilities
 */

import { useState, useEffect } from 'react';

interface Transaction {
  id: string;
  type: 'payment' | 'refund' | 'payout' | 'fee';
  amount: number;
  currency: string;
  status: 'completed' | 'pending' | 'failed' | 'refunded';
  user_name: string;
  user_email: string;
  description: string;
  created_at: string;
  payment_method?: string;
  provider: 'stripe' | 'paypal' | 'crypto';
  metadata?: Record<string, any>;
}

interface TransactionHistoryProps {
  onRefund?: (transactionId: string) => void;
}

export function TransactionHistory({ onRefund }: TransactionHistoryProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | Transaction['type']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | Transaction['status']>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | Transaction['provider']>('all');
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);

  useEffect(() => {
    fetchTransactions();
  }, [typeFilter, statusFilter, providerFilter]);

  const fetchTransactions = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.append('type', typeFilter);
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (providerFilter !== 'all') params.append('provider', providerFilter);

      const response = await fetch(`/api/transactions?${params}`);
      if (!response.ok) throw new Error('Failed to fetch transactions');

      const data = await response.json();
      setTransactions(Array.isArray(data) ? data : data.transactions || []);
    } catch (error) {
      console.error('Failed to fetch transactions:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getTypeBadge = (type: Transaction['type']) => {
    const colors = {
      payment: 'bg-arc-success-dim text-arc-success',
      refund: 'bg-arc-danger-dim text-arc-danger',
      payout: 'bg-arc-info-dim text-arc-info',
      fee: 'bg-arc-bg-2 text-arc-text-1',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[type]}`}>
        {type.charAt(0).toUpperCase() + type.slice(1)}
      </span>
    );
  };

  const getStatusBadge = (status: Transaction['status']) => {
    const colors = {
      completed: 'bg-arc-success-dim text-arc-success',
      pending: 'bg-arc-warning-dim text-arc-warning',
      failed: 'bg-arc-danger-dim text-arc-danger',
      refunded: 'bg-arc-bg-2 text-arc-text-1',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const formatAmount = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amount);
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold mb-4">Transaction History</h2>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Type</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Types</option>
              <option value="payment">Payments</option>
              <option value="refund">Refunds</option>
              <option value="payout">Payouts</option>
              <option value="fee">Fees</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Provider</label>
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Providers</option>
              <option value="stripe">Stripe</option>
              <option value="paypal">PayPal</option>
              <option value="crypto">Crypto</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              onClick={fetchTransactions}
              className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Transactions Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : transactions.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No transactions found
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-arc-border-1">
            <thead className="bg-arc-bg-1">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Transaction
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  User
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Amount
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Type
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Date
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
              {transactions.map((txn) => (
                <tr key={txn.id} className="hover:bg-arc-bg-1">
                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-arc-text-1">{txn.description}</div>
                    <div className="text-sm text-arc-text-3">{txn.provider}</div>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="text-sm text-arc-text-1">{txn.user_name}</div>
                    <div className="text-sm text-arc-text-3">{txn.user_email}</div>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm font-semibold text-arc-text-1">
                    {formatAmount(txn.amount, txn.currency)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getTypeBadge(txn.type)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getStatusBadge(txn.status)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(txn.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedTransaction(txn)}
                      className="text-arc-info hover:text-arc-info font-medium"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Transaction Details Modal */}
      {selectedTransaction && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedTransaction(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Transaction Details</h3>
              <button
                onClick={() => setSelectedTransaction(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-arc-text-2">Transaction ID</p>
                  <p className="text-sm text-arc-text-1 font-mono">{selectedTransaction.id}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Amount</p>
                  <p className="text-sm text-arc-text-1 font-semibold">
                    {formatAmount(selectedTransaction.amount, selectedTransaction.currency)}
                  </p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Type</p>
                  {getTypeBadge(selectedTransaction.type)}
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Status</p>
                  {getStatusBadge(selectedTransaction.status)}
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Provider</p>
                  <p className="text-sm text-arc-text-1">{selectedTransaction.provider}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Payment Method</p>
                  <p className="text-sm text-arc-text-1">{selectedTransaction.payment_method || 'N/A'}</p>
                </div>

                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">Description</p>
                  <p className="text-sm text-arc-text-1">{selectedTransaction.description}</p>
                </div>

                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">User</p>
                  <p className="text-sm text-arc-text-1">{selectedTransaction.user_name}</p>
                  <p className="text-sm text-arc-text-3">{selectedTransaction.user_email}</p>
                </div>
              </div>

              {/* Refund Action */}
              {selectedTransaction.type === 'payment' &&
               selectedTransaction.status === 'completed' && (
                <div className="pt-4 border-t border-arc-border-1">
                  <p className="text-sm font-medium text-arc-text-2 mb-3">Actions</p>
                  <button
                    onClick={() => {
                      if (confirm('Process refund for this transaction?')) {
                        onRefund?.(selectedTransaction.id);
                        setSelectedTransaction(null);
                        fetchTransactions();
                      }
                    }}
                    className="px-4 py-2 bg-arc-danger text-white rounded-[var(--arc-radius-button)] hover:bg-arc-danger font-medium text-sm"
                  >
                    Process Refund
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
