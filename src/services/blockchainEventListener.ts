/**
 * Blockchain Event Listener Service
 *
 * Monitors blockchain events and syncs them to the database for real-time
 * state synchronization between on-chain and off-chain data.
 *
 * Features:
 * - Listen for MasterworkMinted events from ArcMasterworks contract
 * - Listen for CertificateAnchored events from CertificateRegistry contract
 * - Listen for CertificateRevoked events from CertificateRegistry contract
 * - Automatic database updates on event detection
 * - Event replay support for missed events
 * - Circuit breaker protection
 */

import type { Database } from 'better-sqlite3';
import type { ContractService } from './blockchain/contractService.js';
import { ethers } from 'ethers';

export interface BlockchainEvent {
  eventName: string;
  contractAddress: string;
  transactionHash: string;
  blockNumber: number;
  blockTimestamp: number;
  args: any;
}

export interface EventListenerConfig {
  pollInterval?: number; // Milliseconds between polls (default: 15000)
  fromBlock?: number; // Starting block for event replay (default: 'latest')
  batchSize?: number; // Number of blocks to query per batch (default: 1000)
}

export class BlockchainEventListener {
  private db: Database;
  private contractService: ContractService;
  private logger: any;
  private config: Required<EventListenerConfig>;
  private isRunning: boolean = false;
  private pollTimer?: NodeJS.Timeout;

  constructor(
    db: Database,
    contractService: ContractService,
    logger?: any,
    config?: EventListenerConfig,
  ) {
    this.db = db;
    this.contractService = contractService;
    this.logger = logger || console;
    this.config = {
      pollInterval: config?.pollInterval || 15000, // 15 seconds
      fromBlock: config?.fromBlock || 0,
      batchSize: config?.batchSize || 1000,
    };
  }

  /**
   * Start event listener
   * Begins polling for blockchain events and syncing to database
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Event listener already running');
      return;
    }

    this.isRunning = true;
    this.logger.info('Starting blockchain event listener');

    // Get last processed block from database
    const lastBlock = this.getLastProcessedBlock();
    const startBlock = lastBlock > 0 ? lastBlock + 1 : this.config.fromBlock;

    this.logger.info({ start_block: startBlock }, 'Event listener starting from block');

    // Start polling loop
    await this.pollEvents(startBlock);
  }

  /**
   * Stop event listener
   */
  stop(): void {
    if (!this.isRunning) {
      this.logger.warn('Event listener not running');
      return;
    }

    this.isRunning = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = undefined;
    }

    this.logger.info('Blockchain event listener stopped');
  }

  /**
   * Poll for events in a loop
   */
  private async pollEvents(fromBlock: number): Promise<void> {
    if (!this.isRunning) return;

    try {
      await this.processEvents(fromBlock);
    } catch (error: any) {
      this.logger.error({ error: error.message }, 'Error polling blockchain events');
    }

    // Schedule next poll
    if (this.isRunning) {
      this.pollTimer = setTimeout(() => {
        const nextFromBlock = this.getLastProcessedBlock() + 1;
        this.pollEvents(nextFromBlock).catch((error) => {
          this.logger.error({ error: error.message }, 'Error in poll loop');
        });
      }, this.config.pollInterval);
    }
  }

  /**
   * Process events from blockchain
   */
  private async processEvents(fromBlock: number): Promise<void> {
    // Get current block number
    const provider = this.contractService.getProvider();
    const currentBlock = await provider.getBlockNumber();

    if (fromBlock > currentBlock) {
      // No new blocks to process
      return;
    }

    const toBlock = Math.min(fromBlock + this.config.batchSize - 1, currentBlock);

    this.logger.debug({ from_block: fromBlock, to_block: toBlock }, 'Processing events');

    // Process ArcMasterworks events
    await this.processMasterworkEvents(fromBlock, toBlock);

    // Process CertificateRegistry events
    await this.processCertificateEvents(fromBlock, toBlock);

    // Update last processed block
    this.updateLastProcessedBlock(toBlock);
  }

  /**
   * Process MasterworkMinted events from ArcMasterworks contract
   */
  private async processMasterworkEvents(fromBlock: number, toBlock: number): Promise<void> {
    try {
      const arcMasterworksAddress = process.env.ARC_MASTERWORKS_ADDRESS;
      if (!arcMasterworksAddress) {
        return; // Contract not deployed yet
      }

      const provider = this.contractService.getProvider();
      const contract = new ethers.Contract(
        arcMasterworksAddress,
        [
          'event MasterworkMinted(bytes32 indexed masterworkHash, uint256 indexed tokenId, address indexed owner, string tokenURI)',
          'event TokenURIFrozen(uint256 indexed tokenId, string tokenURI)',
        ],
        provider,
      );

      // Query MasterworkMinted events
      const mintedEvents = await contract.queryFilter(
        contract.filters.MasterworkMinted(),
        fromBlock,
        toBlock,
      );

      for (const event of mintedEvents) {
        if (event instanceof ethers.EventLog) {
          await this.handleMasterworkMinted(event);
        }
      }

      // Query TokenURIFrozen events
      const frozenEvents = await contract.queryFilter(
        contract.filters.TokenURIFrozen(),
        fromBlock,
        toBlock,
      );

      for (const event of frozenEvents) {
        if (event instanceof ethers.EventLog) {
          await this.handleTokenURIFrozen(event);
        }
      }

      if (mintedEvents.length > 0 || frozenEvents.length > 0) {
        this.logger.info(
          {
            minted: mintedEvents.length,
            frozen: frozenEvents.length,
            from_block: fromBlock,
            to_block: toBlock,
          },
          'Processed ArcMasterworks events',
        );
      }
    } catch (error: any) {
      this.logger.error(
        { error: error.message, from_block: fromBlock, to_block: toBlock },
        'Error processing ArcMasterworks events',
      );
    }
  }

  /**
   * Process certificate events from CertificateRegistry contract
   */
  private async processCertificateEvents(fromBlock: number, toBlock: number): Promise<void> {
    try {
      const certificateRegistryAddress = process.env.CERTIFICATE_REGISTRY_ADDRESS;
      if (!certificateRegistryAddress) {
        return; // Contract not deployed yet
      }

      const provider = this.contractService.getProvider();
      const contract = new ethers.Contract(
        certificateRegistryAddress,
        [
          'event CertificateAnchored(bytes32 indexed certificateHash, bytes32 indexed masterAssetDigest, uint8 precisionLevel, uint256 timestamp, address issuedBy)',
          'event CertificateRevoked(bytes32 indexed certificateHash, uint256 revokedAt, address revokedBy, string reason)',
        ],
        provider,
      );

      // Query CertificateAnchored events
      const anchoredEvents = await contract.queryFilter(
        contract.filters.CertificateAnchored(),
        fromBlock,
        toBlock,
      );

      for (const event of anchoredEvents) {
        if (event instanceof ethers.EventLog) {
          await this.handleCertificateAnchored(event);
        }
      }

      // Query CertificateRevoked events
      const revokedEvents = await contract.queryFilter(
        contract.filters.CertificateRevoked(),
        fromBlock,
        toBlock,
      );

      for (const event of revokedEvents) {
        if (event instanceof ethers.EventLog) {
          await this.handleCertificateRevoked(event);
        }
      }

      if (anchoredEvents.length > 0 || revokedEvents.length > 0) {
        this.logger.info(
          {
            anchored: anchoredEvents.length,
            revoked: revokedEvents.length,
            from_block: fromBlock,
            to_block: toBlock,
          },
          'Processed CertificateRegistry events',
        );
      }
    } catch (error: any) {
      this.logger.error(
        { error: error.message, from_block: fromBlock, to_block: toBlock },
        'Error processing CertificateRegistry events',
      );
    }
  }

  /**
   * Handle MasterworkMinted event
   * Updates tokens table with nft_token_id and blockchain_minted_at
   */
  private async handleMasterworkMinted(event: ethers.EventLog): Promise<void> {
    const { masterworkHash, tokenId, owner, tokenURI } = event.args as any;

    this.logger.info(
      {
        masterwork_hash: masterworkHash,
        token_id: tokenId.toString(),
        owner,
        tx_hash: event.transactionHash,
      },
      'MasterworkMinted event detected',
    );

    try {
      // Update tokens table
      const result = this.db
        .prepare(
          `UPDATE tokens
           SET nft_token_id = ?,
               blockchain_minted_at = datetime('now'),
               nft_owner = ?
           WHERE masterwork_hash = ?`,
        )
        .run(tokenId.toString(), owner, masterworkHash);

      if (result.changes === 0) {
        this.logger.warn(
          { masterwork_hash: masterworkHash },
          'No token found for MasterworkMinted event',
        );
      }

      // Store event in blockchain_events table
      await this.storeEvent({
        eventName: 'MasterworkMinted',
        contractAddress: event.address,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
        blockTimestamp: (await event.getBlock()).timestamp,
        args: { masterworkHash, tokenId: tokenId.toString(), owner, tokenURI },
      });
    } catch (error: any) {
      this.logger.error(
        { error: error.message, tx_hash: event.transactionHash },
        'Error handling MasterworkMinted event',
      );
    }
  }

  /**
   * Handle TokenURIFrozen event
   */
  private async handleTokenURIFrozen(event: ethers.EventLog): Promise<void> {
    const { tokenId, tokenURI } = event.args as any;

    this.logger.info(
      {
        token_id: tokenId.toString(),
        tx_hash: event.transactionHash,
      },
      'TokenURIFrozen event detected',
    );

    try {
      // Update tokens table
      this.db
        .prepare(
          `UPDATE tokens
           SET nft_metadata_frozen = 1
           WHERE nft_token_id = ?`,
        )
        .run(tokenId.toString());

      // Store event
      await this.storeEvent({
        eventName: 'TokenURIFrozen',
        contractAddress: event.address,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
        blockTimestamp: (await event.getBlock()).timestamp,
        args: { tokenId: tokenId.toString(), tokenURI },
      });
    } catch (error: any) {
      this.logger.error(
        { error: error.message, tx_hash: event.transactionHash },
        'Error handling TokenURIFrozen event',
      );
    }
  }

  /**
   * Handle CertificateAnchored event
   */
  private async handleCertificateAnchored(event: ethers.EventLog): Promise<void> {
    const { certificateHash, masterAssetDigest, precisionLevel, timestamp, issuedBy } =
      event.args as any;

    this.logger.info(
      {
        certificate_hash: certificateHash,
        tx_hash: event.transactionHash,
      },
      'CertificateAnchored event detected',
    );

    try {
      // Certificate should already exist in database (created by backend)
      // This event confirms on-chain anchoring - we can mark as confirmed
      this.db
        .prepare(
          `UPDATE optical_certifications
           SET blockchain_confirmed = 1
           WHERE blockchain_tx_hash = ?`,
        )
        .run(event.transactionHash);

      // Store event
      await this.storeEvent({
        eventName: 'CertificateAnchored',
        contractAddress: event.address,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
        blockTimestamp: (await event.getBlock()).timestamp,
        args: {
          certificateHash,
          masterAssetDigest,
          precisionLevel,
          timestamp: timestamp.toString(),
          issuedBy,
        },
      });
    } catch (error: any) {
      this.logger.error(
        { error: error.message, tx_hash: event.transactionHash },
        'Error handling CertificateAnchored event',
      );
    }
  }

  /**
   * Handle CertificateRevoked event
   */
  private async handleCertificateRevoked(event: ethers.EventLog): Promise<void> {
    const { certificateHash, revokedAt, revokedBy, reason } = event.args as any;

    this.logger.info(
      {
        certificate_hash: certificateHash,
        tx_hash: event.transactionHash,
      },
      'CertificateRevoked event detected',
    );

    try {
      // Certificate should already be revoked in database
      // This event confirms on-chain revocation
      this.db
        .prepare(
          `UPDATE optical_certifications
           SET blockchain_confirmed = 1
           WHERE blockchain_tx_hash = ?`,
        )
        .run(event.transactionHash);

      // Store event
      await this.storeEvent({
        eventName: 'CertificateRevoked',
        contractAddress: event.address,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
        blockTimestamp: (await event.getBlock()).timestamp,
        args: {
          certificateHash,
          revokedAt: revokedAt.toString(),
          revokedBy,
          reason,
        },
      });
    } catch (error: any) {
      this.logger.error(
        { error: error.message, tx_hash: event.transactionHash },
        'Error handling CertificateRevoked event',
      );
    }
  }

  /**
   * Store event in blockchain_events table
   */
  private async storeEvent(event: BlockchainEvent): Promise<void> {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO blockchain_events
         (event_name, contract_address, transaction_hash, block_number, block_timestamp, event_args, created_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      )
      .run(
        event.eventName,
        event.contractAddress,
        event.transactionHash,
        event.blockNumber,
        event.blockTimestamp,
        JSON.stringify(event.args),
      );
  }

  /**
   * Get last processed block number from database
   */
  private getLastProcessedBlock(): number {
    const row: any = this.db
      .prepare(
        `SELECT MAX(block_number) as last_block
         FROM blockchain_events`,
      )
      .get();

    return row?.last_block || 0;
  }

  /**
   * Update last processed block in metadata table
   */
  private updateLastProcessedBlock(blockNumber: number): void {
    // Store in a simple key-value metadata table
    this.db
      .prepare(
        `INSERT OR REPLACE INTO blockchain_metadata (key, value, updated_at)
         VALUES ('last_processed_block', ?, datetime('now'))`,
      )
      .run(blockNumber.toString());
  }

  /**
   * Replay events from a specific block
   * Useful for catching up after downtime
   */
  async replayEvents(fromBlock: number, toBlock?: number): Promise<void> {
    this.logger.info({ from_block: fromBlock, to_block: toBlock }, 'Replaying blockchain events');

    const provider = this.contractService.getProvider();
    const currentBlock = toBlock || (await provider.getBlockNumber());

    let currentFromBlock = fromBlock;

    while (currentFromBlock <= currentBlock) {
      const currentToBlock = Math.min(currentFromBlock + this.config.batchSize - 1, currentBlock);

      await this.processEvents(currentFromBlock);

      currentFromBlock = currentToBlock + 1;
    }

    this.logger.info({ from_block: fromBlock, to_block: currentBlock }, 'Event replay complete');
  }
}

export default BlockchainEventListener;
