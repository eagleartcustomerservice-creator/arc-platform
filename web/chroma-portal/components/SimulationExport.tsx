'use client';

/**
 * Simulation Export Component
 *
 * Provides export functionality for simulation reports
 * Supports CSV and JSON formats
 */

import { useState } from 'react';

interface SimulationExportProps {
  reportData: any;
  filename?: string;
}

export function SimulationExport({ reportData, filename = 'simulation-report' }: SimulationExportProps) {
  const [isExporting, setIsExporting] = useState(false);

  const exportToJSON = () => {
    setIsExporting(true);
    try {
      const dataStr = JSON.stringify(reportData, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename}-${Date.now()}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to export JSON:', error);
      alert('Failed to export JSON');
    } finally {
      setIsExporting(false);
    }
  };

  const exportToCSV = () => {
    setIsExporting(true);
    try {
      // Convert report data to CSV format
      const csvData = convertToCSV(reportData);
      const dataBlob = new Blob([csvData], { type: 'text/csv' });
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename}-${Date.now()}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to export CSV:', error);
      alert('Failed to export CSV');
    } finally {
      setIsExporting(false);
    }
  };

  const convertToCSV = (data: any): string => {
    const lines: string[] = [];

    // Header
    lines.push('Simulation Report Summary');
    lines.push(`Generated at,${data.generated_at}`);
    lines.push('');

    // Orders Summary
    lines.push('Orders Summary');
    lines.push('Metric,Value');
    lines.push(`Total Orders,${data.orders?.total_orders || 0}`);
    lines.push(`Total Revenue,$${data.orders?.total_revenue?.toFixed(2) || '0.00'}`);
    lines.push(`Average Order Value,$${data.orders?.avg_order_value?.toFixed(2) || '0.00'}`);
    lines.push(`Min Order,$${data.orders?.min_order?.toFixed(2) || '0.00'}`);
    lines.push(`Max Order,$${data.orders?.max_order?.toFixed(2) || '0.00'}`);
    lines.push('');

    // Order Status Breakdown
    if (data.orders?.by_status) {
      lines.push('Order Status Breakdown');
      lines.push('Status,Count');
      data.orders.by_status.forEach((item: any) => {
        lines.push(`${item.status},${item.count}`);
      });
      lines.push('');
    }

    // Revenue by Artist
    if (data.revenue_by_artist) {
      lines.push('Revenue by Artist');
      lines.push('Artist,Tokens Sold,Total Revenue,Avg Sale Price');
      data.revenue_by_artist.forEach((item: any) => {
        lines.push(`${item.artist_name},${item.tokens_sold},$${item.total_revenue.toFixed(2)},$${item.avg_sale_price.toFixed(2)}`);
      });
      lines.push('');
    }

    // Top Artworks
    if (data.top_artworks) {
      lines.push('Top Performing Artworks');
      lines.push('Title,Artist,Sales Count,Total Revenue,Avg Price');
      data.top_artworks.forEach((item: any) => {
        lines.push(`"${item.title}",${item.artist_name},${item.sales_count},$${item.total_revenue.toFixed(2)},$${item.avg_price.toFixed(2)}`);
      });
      lines.push('');
    }

    // Customer Metrics
    if (data.customers) {
      lines.push('Customer Metrics');
      lines.push('Metric,Value');
      lines.push(`Total Customers,${data.customers.total_customers}`);
      lines.push(`Active Customers,${data.customers.active_customers}`);
      lines.push(`Conversion Rate,${data.customers.conversion_rate}`);
      lines.push('');

      if (data.customers.top_buyers) {
        lines.push('Top Buyers');
        lines.push('Customer,Order Count,Total Spent');
        data.customers.top_buyers.forEach((item: any) => {
          lines.push(`${item.customer_name},${item.order_count},$${item.total_spent.toFixed(2)}`);
        });
        lines.push('');
      }
    }

    // Marketplace Stats
    if (data.listings) {
      lines.push('Marketplace Stats');
      lines.push('Metric,Value');
      lines.push(`Total Listings,${data.listings.total_listings}`);
      lines.push(`Active Listings,${data.listings.active_listings}`);
      lines.push(`Sold Listings,${data.listings.sold_listings}`);
      lines.push(`Sell-Through Rate,${data.listings.sell_through_rate}`);
      lines.push(`Avg Listing Price,$${data.listings.avg_listing_price?.toFixed(2) || '0.00'}`);
    }

    return lines.join('\n');
  };

  if (!reportData) {
    return null;
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={exportToJSON}
        disabled={isExporting}
        className="px-4 py-2 bg-arc-bg-2 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3 font-medium text-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
        title="Export as JSON"
      >
        📄 Export JSON
      </button>
      <button
        onClick={exportToCSV}
        disabled={isExporting}
        className="px-4 py-2 bg-arc-bg-2 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3 font-medium text-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
        title="Export as CSV"
      >
        📊 Export CSV
      </button>
    </div>
  );
}
