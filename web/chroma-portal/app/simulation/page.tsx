'use client';

import { useEffect, useState } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';
import { TrendIndicator, TrendSummary } from '../../components/TrendIndicator';
import { SimulationControls } from '../../components/SimulationControls';
import { SimulationExport } from '../../components/SimulationExport';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

interface SimulationReport {
  generated_at: string;
  orders: {
    total_orders: number;
    total_revenue: number;
    avg_order_value: number;
    min_order: number;
    max_order: number;
    by_status: Array<{ status: string; count: number }>;
  };
  revenue_by_artist: Array<{
    artist_name: string;
    tokens_sold: number;
    total_revenue: number;
    avg_sale_price: number;
  }>;
  top_artworks: Array<{
    title: string;
    artist_name: string;
    sales_count: number;
    total_revenue: number;
    avg_price: number;
  }>;
  customers: {
    total_customers: number;
    active_customers: number;
    conversion_rate: string;
    top_buyers: Array<{
      customer_name: string;
      order_count: number;
      total_spent: number;
    }>;
  };
  listings: {
    total_listings: number;
    active_listings: number;
    sold_listings: number;
    sell_through_rate: string;
    avg_listing_price: number;
  };
  price_history: Array<{
    event_type: string;
    event_count: number;
    avg_price: number;
    min_price: number;
    max_price: number;
  }>;
}

export default function SimulationPage() {
  const [report, setReport] = useState<SimulationReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runOutput, setRunOutput] = useState<string | null>(null);
  const [trends, setTrends] = useState<any>(null);

  async function fetchReport() {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/simulation/report');
      if (!response.ok) {
        throw new Error(`Failed to load simulation report: ${response.statusText}`);
      }
      const data = await response.json();
      setReport(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load simulation report');
    } finally {
      setIsLoading(false);
    }
  }

  async function fetchTrends() {
    try {
      const response = await fetch('/api/simulation/trends');
      if (response.ok) {
        const data = await response.json();
        setTrends(data);
      }
    } catch (err: unknown) {
      // Trends are optional, so we don't show an error
      console.log('Trends not available:', err);
    }
  }

  async function runSimulation() {
    setIsRunning(true);
    setRunOutput(null);
    setError(null);

    try {
      const response = await fetch('/api/simulation/run', { method: 'POST' });
      const result = await response.json();

      if (result.ok) {
        setRunOutput('✅ Simulation completed successfully!');
        // Refresh the report and trends after simulation
        await fetchReport();
        await fetchTrends();
      } else {
        setError(result.message || 'Simulation failed');
        setRunOutput(result.errors || result.error || 'Unknown error');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to run simulation');
    } finally {
      setIsRunning(false);
    }
  }

  useEffect(() => {
    fetchReport();
    fetchTrends();
  }, []);

  if (isLoading) {
    return (
      <div className="p-8">
        <h1 className="text-2xl font-bold mb-6">Simulation Dashboard</h1>
        <div className="animate-pulse">
          <div className="h-32 bg-arc-bg-3 rounded mb-4"></div>
          <div className="h-32 bg-arc-bg-3 rounded mb-4"></div>
          <div className="h-32 bg-arc-bg-3 rounded"></div>
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="p-8">
        <h1 className="text-2xl font-bold mb-6">Simulation Dashboard</h1>
        <div className="bg-arc-danger-dim border border-arc-danger rounded p-6">
          <h2 className="text-lg font-semibold text-arc-danger mb-2">Error Loading Report</h2>
          <p className="text-arc-danger mb-4">{error || 'No report data available'}</p>
          <p className="text-sm text-arc-text-2 mb-4">
            Make sure you've run the simulation first:
          </p>
          <code className="block bg-arc-bg-2 p-3 rounded text-sm">
            npm run sim:seed    # Populate data<br />
            npm run sim:run     # Run simulation<br />
            npm run sim:report  # Generate report
          </code>
          <button
            onClick={fetchReport}
            className="mt-4 px-4 py-2 bg-arc-info text-white rounded hover:bg-arc-info"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const generatedAt = new Date(report.generated_at).toLocaleString();

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Simulation Dashboard</h1>
        <div className="flex items-center gap-4">
          {report && <SimulationExport reportData={report} filename="simulation-report" />}
          <button
            onClick={runSimulation}
            disabled={isRunning}
            className={`px-6 py-2 rounded-[var(--arc-radius-button)] font-semibold transition ${
              isRunning
                ? 'bg-arc-border-2 text-arc-text-2 cursor-not-allowed'
                : 'bg-arc-info text-white hover:bg-arc-info active:bg-arc-info'
            }`}
          >
            {isRunning ? 'Running...' : '▶️ Run Demo'}
          </button>
          <div className="text-sm text-arc-text-2">
            Generated: {generatedAt}
          </div>
        </div>
      </div>

      {/* Run Output */}
      {runOutput && (
        <div className={`mb-6 p-4 rounded-[var(--arc-radius-button)] ${
          runOutput.startsWith('✅') ? 'bg-arc-success-dim border border-arc-success' : 'bg-arc-warning-dim border border-arc-warning'
        }`}>
          <pre className="text-sm whitespace-pre-wrap">{runOutput}</pre>
        </div>
      )}

      {/* Advanced Simulation Controls */}
      <div className="mb-8">
        <SimulationControls
          onRunSimulation={async (params, batchCount) => {
            // TODO: Implement custom parameter support in API
            console.log('Running simulation with params:', params, 'batch:', batchCount);
            await runSimulation();
          }}
          isRunning={isRunning}
        />
      </div>

      {/* Trend Summary */}
      {trends?.has_historical_data && (
        <div className="mb-8">
          <TrendSummary
            improving={trends.summary.improving}
            declining={trends.summary.declining}
            stable={trends.summary.stable}
            highlights={trends.summary.highlights}
          />
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <TrendIndicator
          label="Total Orders"
          value={report.orders.total_orders}
          previousValue={trends?.comparison?.trends?.find((t: any) => t.metric === 'total_orders')?.previous_value}
        />

        <TrendIndicator
          label="Total Revenue"
          value={report.orders.total_revenue || 0}
          previousValue={trends?.comparison?.trends?.find((t: any) => t.metric === 'total_revenue')?.previous_value}
          format="currency"
        />

        <TrendIndicator
          label="Avg Order Value"
          value={report.orders.avg_order_value || 0}
          previousValue={trends?.comparison?.trends?.find((t: any) => t.metric === 'avg_order_value')?.previous_value}
          format="currency"
        />

        <TrendIndicator
          label="Conversion Rate"
          value={parseFloat(report.customers.conversion_rate) || 0}
          previousValue={trends?.comparison?.trends?.find((t: any) => t.metric === 'conversion_rate')?.previous_value}
          format="percentage"
        />
      </div>

      {/* Order Status */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6 mb-8">
        <h2 className="text-xl font-bold mb-4">Order Status Breakdown</h2>
        <div className="space-y-3">
          {report.orders.by_status.map(({ status, count }) => (
            <div key={status} className="flex items-center">
              <div className="w-32 text-sm font-medium text-arc-text-2 capitalize">
                {status.replace(/_/g, ' ')}
              </div>
              <div className="flex-1 bg-arc-bg-3 rounded-full h-6 relative">
                <div
                  className="bg-arc-info-dim0 h-6 rounded-full flex items-center justify-end pr-2"
                  style={{ width: `${(count / report.orders.total_orders) * 100}%` }}
                >
                  <span className="text-xs font-semibold text-white">{count}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Revenue by Artist */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6 mb-8">
        <h2 className="text-xl font-bold mb-4">Revenue by Artist</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-arc-border-1">
            <thead>
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Artist</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-arc-text-3 uppercase">Tokens Sold</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-arc-text-3 uppercase">Total Revenue</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-arc-text-3 uppercase">Avg Sale Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {report.revenue_by_artist.map((artist) => (
                <tr key={artist.artist_name}>
                  <td className="px-4 py-3 text-sm font-medium text-arc-text-1">{artist.artist_name}</td>
                  <td className="px-4 py-3 text-sm text-right text-arc-text-2">{artist.tokens_sold}</td>
                  <td className="px-4 py-3 text-sm text-right font-semibold text-arc-success">
                    ${artist.total_revenue.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-arc-text-2">
                    ${artist.avg_sale_price.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top Performing Artworks */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6 mb-8">
        <h2 className="text-xl font-bold mb-4">Top Performing Artworks</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {report.top_artworks.slice(0, 6).map((artwork) => (
            <div key={`${artwork.title}-${artwork.artist_name}`} className="border rounded-[var(--arc-radius-button)] p-4">
              <h3 className="font-semibold text-lg mb-1">{artwork.title}</h3>
              <p className="text-sm text-arc-text-2 mb-3">by {artwork.artist_name}</p>
              <div className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <div className="text-arc-text-3">Sales</div>
                  <div className="font-semibold">{artwork.sales_count}</div>
                </div>
                <div>
                  <div className="text-arc-text-3">Revenue</div>
                  <div className="font-semibold text-arc-success">${artwork.total_revenue.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-arc-text-3">Avg Price</div>
                  <div className="font-semibold">${artwork.avg_price.toFixed(2)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Customer Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-bold mb-4">Customer Overview</h2>
          <div className="space-y-3">
            <div className="flex justify-between">
              <span className="text-arc-text-2">Total Customers</span>
              <span className="font-semibold">{report.customers.total_customers}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-arc-text-2">Active Customers</span>
              <span className="font-semibold">{report.customers.active_customers}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-arc-text-2">Conversion Rate</span>
              <span className="font-semibold text-arc-success">{report.customers.conversion_rate}</span>
            </div>
          </div>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <h2 className="text-xl font-bold mb-4">Marketplace Stats</h2>
          <div className="space-y-3">
            <div className="flex justify-between">
              <span className="text-arc-text-2">Total Listings</span>
              <span className="font-semibold">{report.listings.total_listings}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-arc-text-2">Active Listings</span>
              <span className="font-semibold">{report.listings.active_listings}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-arc-text-2">Sell-Through Rate</span>
              <span className="font-semibold text-arc-success">{report.listings.sell_through_rate}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Top Buyers */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h2 className="text-xl font-bold mb-4">Top Buyers</h2>
        <div className="space-y-3">
          {report.customers.top_buyers.map((buyer, idx) => (
            <div key={buyer.customer_name} className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center">
                <div className="w-8 h-8 bg-arc-info-dim0 rounded-full flex items-center justify-center text-white font-bold mr-3">
                  {idx + 1}
                </div>
                <div>
                  <div className="font-medium">{buyer.customer_name}</div>
                  <div className="text-sm text-arc-text-3">{buyer.order_count} orders</div>
                </div>
              </div>
              <div className="text-lg font-semibold text-arc-success">
                ${buyer.total_spent.toFixed(2)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-8 bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-6">
        <h3 className="font-semibold mb-3">Simulation Commands</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div>
            <code className="block bg-arc-bg-2 p-3 rounded border">npm run sim:seed</code>
            <p className="text-arc-text-2 mt-1">Populate demo data</p>
          </div>
          <div>
            <code className="block bg-arc-bg-2 p-3 rounded border">npm run sim:run</code>
            <p className="text-arc-text-2 mt-1">Execute order flows</p>
          </div>
          <div>
            <code className="block bg-arc-bg-2 p-3 rounded border">npm run sim:report</code>
            <p className="text-arc-text-2 mt-1">Generate metrics</p>
          </div>
        </div>
      </div>
    </div>
  );
}
