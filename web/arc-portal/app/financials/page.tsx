'use client';

/**
 * Financial Controls Page
 *
 * Tabbed interface for financial management: analytics, transactions,
 * disputes, reconciliation, and payout freeze management.
 */

import { useState } from 'react';
import { Tabs, TabPanel } from '../../../shared/components/Tabs';
import type { TabItem } from '../../../shared/components/Tabs';
import { TransactionHistory } from '../../components/TransactionHistory';
import { FinancialAnalytics } from '../../components/FinancialAnalytics';
import { DisputeManagement } from '../../components/financials/DisputeManagement';
import { ReconciliationDashboard } from '../../components/financials/ReconciliationDashboard';
import { PayoutFreezeManager } from '../../components/financials/PayoutFreezeManager';

const TABS: TabItem[] = [
  { id: 'analytics', label: 'Analytics' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'disputes', label: 'Disputes' },
  { id: 'reconciliation', label: 'Reconciliation' },
  { id: 'freezes', label: 'Payout Freezes' },
];

export default function FinancialsPage() {
  const [activeTab, setActiveTab] = useState('analytics');

  const handleRefund = (transactionId: string) => {
    console.log(`Processing refund for transaction: ${transactionId}`);
    alert(`Processing refund for transaction ${transactionId} (mock action)`);
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-arc-text-1">Financial Controls</h1>
        <p className="mt-2 text-arc-text-2">
          Monitor transactions, analyze revenue, manage disputes and reconciliation
        </p>
      </div>

      <Tabs tabs={TABS} value={activeTab} onChange={setActiveTab} />

      <div className="mt-6">
        <TabPanel tabId="analytics" activeTab={activeTab}>
          <FinancialAnalytics />
        </TabPanel>
        <TabPanel tabId="transactions" activeTab={activeTab}>
          <TransactionHistory onRefund={handleRefund} />
        </TabPanel>
        <TabPanel tabId="disputes" activeTab={activeTab}>
          <DisputeManagement />
        </TabPanel>
        <TabPanel tabId="reconciliation" activeTab={activeTab}>
          <ReconciliationDashboard />
        </TabPanel>
        <TabPanel tabId="freezes" activeTab={activeTab}>
          <PayoutFreezeManager />
        </TabPanel>
      </div>
    </div>
  );
}
