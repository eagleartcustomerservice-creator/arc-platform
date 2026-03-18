'use client';

/**
 * Blockchain Operations Page
 *
 * Comprehensive blockchain management interface with minting queue,
 * transaction monitoring, and gas price tracking
 */

import { MintingQueue } from '../../components/MintingQueue';
import { BlockchainMonitor } from '../../components/BlockchainMonitor';

export default function BlockchainPage() {
  const handleMintingAction = (jobId: string, action: 'retry' | 'cancel') => {
    // TODO: Implement actual minting job actions via API
    console.log(`Minting action: ${action} for job: ${jobId}`);

    // Mock implementation for development
    switch (action) {
      case 'retry':
        console.log('Retrying minting job...');
        // TODO: Call API endpoint to retry failed minting job
        alert(`Retrying minting job ${jobId} (mock action)`);
        break;

      case 'cancel':
        console.log('Cancelling minting job...');
        // TODO: Call API endpoint to cancel pending minting job
        alert(`Cancelled minting job ${jobId} (mock action)`);
        break;

      default:
        console.warn(`Unknown action: ${action}`);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-arc-text-1">Blockchain Operations</h1>
        <p className="mt-2 text-arc-text-2">
          Monitor NFT minting, track transactions, and optimize gas usage
        </p>
      </div>

      <div className="space-y-8">
        {/* Blockchain Monitor (Gas Price Monitor + Transactions) */}
        <BlockchainMonitor />

        {/* Minting Queue */}
        <MintingQueue onAction={handleMintingAction} />

        {/* TODO: Add additional blockchain features */}
        {/* - Contract deployment and upgrade management */}
        {/* - Token metadata management */}
        {/* - Batch minting operations */}
        {/* - Gas optimization recommendations */}
        {/* - Network congestion alerts */}
      </div>
    </div>
  );
}
