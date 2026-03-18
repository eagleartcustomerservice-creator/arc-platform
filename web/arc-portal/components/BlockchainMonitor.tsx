'use client';

/**
 * Blockchain Monitor Component
 *
 * Real-time monitoring of blockchain transactions and gas prices
 */

import { useState, useEffect } from 'react';

interface BlockchainTransaction {
  id: string;
  type: 'mint' | 'transfer' | 'list' | 'sale';
  transaction_hash: string;
  status: 'pending' | 'confirmed' | 'failed';
  from_address: string;
  to_address?: string;
  token_id?: number;
  gas_used?: string;
  gas_price: string;
  block_number?: number;
  timestamp: string;
}

interface GasMetrics {
  current_gas_price: number;
  safe_gas_price: number;
  fast_gas_price: number;
  instant_gas_price: number;
  last_updated: string;
}

export function BlockchainMonitor() {
  const [transactions, setTransactions] = useState<BlockchainTransaction[]>([]);
  const [gasMetrics, setGasMetrics] = useState<GasMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedTx, setSelectedTx] = useState<BlockchainTransaction | null>(null);

  useEffect(() => {
    fetchData();
    // Auto-refresh every 15 seconds
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      // Fetch both transactions and gas metrics in parallel
      const [txResponse, gasResponse] = await Promise.all([
        fetch('/api/blockchain/transactions?limit=20'),
        fetch('/api/blockchain/gas-metrics'),
      ]);

      if (txResponse.ok) {
        const txData = await txResponse.json();
        setTransactions(txData.transactions || []);
      }

      if (gasResponse.ok) {
        const gasData = await gasResponse.json();
        setGasMetrics(gasData.metrics);
      }
    } catch (error) {
      console.error('Failed to fetch blockchain data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusBadge = (status: BlockchainTransaction['status']) => {
    const colors = {
      pending: 'bg-arc-warning-dim text-arc-warning',
      confirmed: 'bg-arc-success-dim text-arc-success',
      failed: 'bg-arc-danger-dim text-arc-danger',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const getTypeBadge = (type: BlockchainTransaction['type']) => {
    const colors = {
      mint: 'bg-arc-gold-dim text-arc-gold-3',
      transfer: 'bg-arc-info-dim text-arc-info',
      list: 'bg-arc-success-dim text-arc-success',
      sale: 'bg-arc-warning-dim text-arc-warning',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[type]}`}>
        {type.charAt(0).toUpperCase() + type.slice(1)}
      </span>
    );
  };

  const shortenAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  return (
    <div className="space-y-6">
      {/* Gas Price Monitor */}
      {gasMetrics && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-bold mb-4">Gas Price Monitor</h2>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4">
              <p className="text-sm font-medium text-arc-success mb-1">Safe</p>
              <p className="text-2xl font-bold text-arc-success">{gasMetrics.safe_gas_price}</p>
              <p className="text-xs text-arc-success">Gwei</p>
            </div>

            <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4">
              <p className="text-sm font-medium text-arc-info mb-1">Standard</p>
              <p className="text-2xl font-bold text-arc-info">{gasMetrics.current_gas_price}</p>
              <p className="text-xs text-arc-info">Gwei</p>
            </div>

            <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4">
              <p className="text-sm font-medium text-arc-warning mb-1">Fast</p>
              <p className="text-2xl font-bold text-arc-warning">{gasMetrics.fast_gas_price}</p>
              <p className="text-xs text-arc-warning">Gwei</p>
            </div>

            <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4">
              <p className="text-sm font-medium text-arc-danger mb-1">Instant</p>
              <p className="text-2xl font-bold text-arc-danger">{gasMetrics.instant_gas_price}</p>
              <p className="text-xs text-arc-danger">Gwei</p>
            </div>
          </div>

          <p className="text-xs text-arc-text-3 mt-4">
            Last updated: {new Date(gasMetrics.last_updated).toLocaleTimeString()}
          </p>
        </div>
      )}

      {/* Recent Transactions */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Recent Blockchain Transactions</h2>

          <button
            onClick={fetchData}
            className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
          >
            Refresh
          </button>
        </div>

        {isLoading && transactions.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
          </div>
        ) : transactions.length === 0 ? (
          <div className="text-center py-12 text-arc-text-3">
            No blockchain transactions found
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-arc-border-1">
              <thead className="bg-arc-bg-1">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                    Transaction Hash
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                    Type
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                    Gas Price
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                    Time
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-arc-bg-1">
                    <td className="px-4 py-4 whitespace-nowrap">
                      <div className="text-sm font-mono text-arc-text-1">{shortenAddress(tx.transaction_hash)}</div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      {getTypeBadge(tx.type)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      {getStatusBadge(tx.status)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-1">
                      {tx.gas_price} Gwei
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                      {new Date(tx.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm">
                      <button
                        onClick={() => setSelectedTx(tx)}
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
      </div>

      {/* Transaction Details Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Transaction Details</h3>
              <button
                onClick={() => setSelectedTx(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">Transaction Hash</p>
                  <p className="text-sm text-arc-text-1 font-mono break-all">{selectedTx.transaction_hash}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Type</p>
                  {getTypeBadge(selectedTx.type)}
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Status</p>
                  {getStatusBadge(selectedTx.status)}
                </div>

                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">From Address</p>
                  <p className="text-sm text-arc-text-1 font-mono break-all">{selectedTx.from_address}</p>
                </div>

                {selectedTx.to_address && (
                  <div className="col-span-2">
                    <p className="text-sm font-medium text-arc-text-2">To Address</p>
                    <p className="text-sm text-arc-text-1 font-mono break-all">{selectedTx.to_address}</p>
                  </div>
                )}

                {selectedTx.token_id && (
                  <div>
                    <p className="text-sm font-medium text-arc-text-2">Token ID</p>
                    <p className="text-sm text-arc-text-1">#{selectedTx.token_id}</p>
                  </div>
                )}

                {selectedTx.block_number && (
                  <div>
                    <p className="text-sm font-medium text-arc-text-2">Block Number</p>
                    <p className="text-sm text-arc-text-1">{selectedTx.block_number}</p>
                  </div>
                )}

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Gas Price</p>
                  <p className="text-sm text-arc-text-1">{selectedTx.gas_price} Gwei</p>
                </div>

                {selectedTx.gas_used && (
                  <div>
                    <p className="text-sm font-medium text-arc-text-2">Gas Used</p>
                    <p className="text-sm text-arc-text-1">{selectedTx.gas_used}</p>
                  </div>
                )}

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Timestamp</p>
                  <p className="text-sm text-arc-text-1">{new Date(selectedTx.timestamp).toLocaleString()}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-arc-border-1">
                <a
                  href={`https://etherscan.io/tx/${selectedTx.transaction_hash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
                >
                  View on Etherscan →
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
