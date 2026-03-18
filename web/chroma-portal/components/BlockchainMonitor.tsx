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
      pending: 'bg-arc-warning/15 text-arc-warning border border-arc-warning/30',
      confirmed: 'bg-arc-success/15 text-arc-success border border-arc-success/30',
      failed: 'bg-arc-danger/15 text-arc-danger border border-arc-danger/30',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const getTypeBadge = (type: BlockchainTransaction['type']) => {
    const colors = {
      mint: 'bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30',
      transfer: 'bg-arc-info/15 text-arc-info border border-arc-info/30',
      list: 'bg-arc-success/15 text-arc-success border border-arc-success/30',
      sale: 'bg-arc-gold-1/15 text-arc-gold-1 border border-arc-gold-1/30',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${colors[type]}`}>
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
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8] mb-4">Gas Price Monitor</h2>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-arc-success/5 border border-arc-success/20 rounded-[var(--arc-radius-small)] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-success mb-1">Safe</p>
              <p className="text-2xl font-bold text-arc-text-1 font-display tabular-nums">{gasMetrics.safe_gas_price}</p>
              <p className="text-xs text-arc-text-3">Gwei</p>
            </div>

            <div className="bg-arc-info/5 border border-arc-info/20 rounded-[var(--arc-radius-small)] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-info mb-1">Standard</p>
              <p className="text-2xl font-bold text-arc-text-1 font-display tabular-nums">{gasMetrics.current_gas_price}</p>
              <p className="text-xs text-arc-text-3">Gwei</p>
            </div>

            <div className="bg-arc-warning/5 border border-arc-warning/20 rounded-[var(--arc-radius-small)] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-warning mb-1">Fast</p>
              <p className="text-2xl font-bold text-arc-text-1 font-display tabular-nums">{gasMetrics.fast_gas_price}</p>
              <p className="text-xs text-arc-text-3">Gwei</p>
            </div>

            <div className="bg-arc-danger/5 border border-arc-danger/20 rounded-[var(--arc-radius-small)] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-danger mb-1">Instant</p>
              <p className="text-2xl font-bold text-arc-text-1 font-display tabular-nums">{gasMetrics.instant_gas_price}</p>
              <p className="text-xs text-arc-text-3">Gwei</p>
            </div>
          </div>

          <p className="text-xs text-arc-text-3 mt-4">
            Last updated: {new Date(gasMetrics.last_updated).toLocaleTimeString()}
          </p>
        </section>
      )}

      {/* Recent Transactions */}
      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8]">Recent Blockchain Transactions</h2>

          <button
            onClick={fetchData}
            className="px-4 py-2 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
          >
            Refresh
          </button>
        </div>

        {isLoading && transactions.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin h-8 w-8 border-4 border-[#00b4d8] border-t-transparent rounded-full"></div>
          </div>
        ) : transactions.length === 0 ? (
          <div className="text-center py-12 text-arc-text-3 text-sm">
            No blockchain transactions found
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-arc-border-1">
                  <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                    Transaction Hash
                  </th>
                  <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                    Type
                  </th>
                  <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                    Status
                  </th>
                  <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                    Gas Price
                  </th>
                  <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                    Time
                  </th>
                  <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id} className="border-b border-arc-border-1 last:border-b-0 hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="text-sm font-mono text-arc-text-1">{shortenAddress(tx.transaction_hash)}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {getTypeBadge(tx.type)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {getStatusBadge(tx.status)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-sm text-arc-text-2 font-mono tabular-nums">
                      {tx.gas_price} Gwei
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-sm text-arc-text-3">
                      {new Date(tx.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-sm">
                      <button
                        onClick={() => setSelectedTx(tx)}
                        className="text-[#00b4d8] hover:text-[#0096b7] font-medium transition-colors"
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
      </section>

      {/* Transaction Details Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-arc-text-1">Transaction Details</h3>
              <button
                onClick={() => setSelectedTx(null)}
                className="text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Transaction Hash</p>
                  <p className="text-sm text-arc-text-1 font-mono break-all">{selectedTx.transaction_hash}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Type</p>
                  {getTypeBadge(selectedTx.type)}
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Status</p>
                  {getStatusBadge(selectedTx.status)}
                </div>

                <div className="col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">From Address</p>
                  <p className="text-sm text-arc-text-1 font-mono break-all">{selectedTx.from_address}</p>
                </div>

                {selectedTx.to_address && (
                  <div className="col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">To Address</p>
                    <p className="text-sm text-arc-text-1 font-mono break-all">{selectedTx.to_address}</p>
                  </div>
                )}

                {selectedTx.token_id && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Token ID</p>
                    <p className="text-sm text-arc-text-1 font-mono">#{selectedTx.token_id}</p>
                  </div>
                )}

                {selectedTx.block_number && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Block Number</p>
                    <p className="text-sm text-arc-text-1 font-mono tabular-nums">{selectedTx.block_number}</p>
                  </div>
                )}

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Gas Price</p>
                  <p className="text-sm text-arc-text-1">{selectedTx.gas_price} Gwei</p>
                </div>

                {selectedTx.gas_used && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Gas Used</p>
                    <p className="text-sm text-arc-text-1">{selectedTx.gas_used}</p>
                  </div>
                )}

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Timestamp</p>
                  <p className="text-sm text-arc-text-1">{new Date(selectedTx.timestamp).toLocaleString()}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-arc-border-1">
                <a
                  href={`https://etherscan.io/tx/${selectedTx.transaction_hash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-4 py-2 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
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
