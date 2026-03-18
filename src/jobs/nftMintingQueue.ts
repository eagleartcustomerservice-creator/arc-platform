import { getDatabase } from '../db/migrate.js';
import BlockchainService from '../services/blockchain/index.js';
import MetadataBuilder from '../services/blockchain/metadataBuilder.js';
import IPFSService from '../services/blockchain/ipfsService.js';
import ContractService from '../services/blockchain/contractService.js';
import { alertMintBacklog } from '../services/observability.js';
import { createEvent } from '../services/dataLakeWriter.js';
import type { NftMintCompletedEvent, NftMintFailedEvent } from '../types/events.js';

/**
 * NFT Minting Queue Job
 *
 * Processes pending blockchain mint jobs:
 * 1. Build metadata
 * 2. Upload to IPFS
 * 3. Mint NFT on-chain
 * 4. Update token record
 *
 * Runs every 2 minutes
 * Follows same pattern as holderRewardUnlock.ts (native Node.js timers)
 */

interface MintQueueJob {
  queue_id: string;
  token_id: string;
  priority: number;
  state: string;
  attempts: number;
  max_attempts: number;
  metadata_json: string;
  next_retry_at: string | null;
  tx_hash: string | null;
}

/**
 * Process a single mint job
 */
async function processSingleMint(db: any, logger: any, job: MintQueueJob, dataLakeWriter: any): Promise<void> {
  const startTime = Date.now();

  // Retry safety: verify prior TX if exists (prevents double-mint on reorg/RPC error)
  if (job.tx_hash) {
    try {
      const contractService = new ContractService(logger);
      if (contractService.isAvailable()) {
        const txStatus = await contractService.getTransactionStatus(job.tx_hash);
        if (txStatus.confirmed && !txStatus.failed) {
          db.prepare(
            `
            UPDATE blockchain_mint_queue
            SET state = 'completed',
                completed_at = datetime('now'),
                updated_at = datetime('now')
            WHERE queue_id = ?
          `,
          ).run(job.queue_id);
          logger.info(
            { queue_id: job.queue_id, tx_hash: job.tx_hash },
            'Prior mint TX confirmed on-chain, marking complete',
          );
          return;
        }
      }
    } catch {
      // Contract service may not be configured — proceed with re-mint
    }
  }

  // Mark as processing
  db.prepare(
    `
    UPDATE blockchain_mint_queue
    SET state = 'processing',
        updated_at = datetime('now')
    WHERE queue_id = ?
  `,
  ).run(job.queue_id);

  try {
    // Step 1: Build fresh metadata (in case token data changed)
    const metadataBuilder = new MetadataBuilder(db);
    const metadata = metadataBuilder.buildMetadata(job.token_id);

    if (!metadata) {
      throw new Error('Failed to build metadata - token may have been deleted');
    }

    // Step 2: Upload metadata to IPFS
    const ipfsService = new IPFSService(logger);
    const ipfsResult = await ipfsService.pinJSON(metadata);

    if (!ipfsResult.ok) {
      throw new Error(`IPFS upload failed: ${ipfsResult.reason}`);
    }

    // Step 3: Get token owner info
    const token: any = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(job.token_id);

    if (!token) {
      throw new Error('Token not found');
    }

    const ownerPersonId = token.owner_person_id;
    const ownerIdentity: any = ownerPersonId
      ? db.prepare('SELECT wallet_address FROM people WHERE person_id = ?').get(ownerPersonId)
      : null;

    const ownerWallet = typeof ownerIdentity?.wallet_address === 'string' ? ownerIdentity.wallet_address.trim() : '';
    const fallbackWallet = (
      process.env.PLATFORM_WALLET_ADDRESS ||
      process.env.PLATFORM_WALLET_PRIVATE_KEY ||
      ''
    ).trim();
    const configuredRecipient = ownerWallet || fallbackWallet;

    if (!configuredRecipient) {
      throw new Error('No recipient wallet configured (owner wallet_address or platform wallet)');
    }

    // Accept either a direct EVM address or a private key.
    let recipientAddress = configuredRecipient;
    if (configuredRecipient.startsWith('0x') && configuredRecipient.length > 42) {
      const { Wallet } = await import('ethers');
      const wallet = new Wallet(configuredRecipient);
      recipientAddress = wallet.address;
    }

    if (!/^0x[a-fA-F0-9]{40}$/.test(recipientAddress)) {
      throw new Error('Recipient wallet address is invalid');
    }

    const blockchainService = new BlockchainService(db, logger);
    const network = String(
      blockchainService.getConfig('blockchain_network', process.env.BLOCKCHAIN_NETWORK || 'polygon-amoy') ||
        'polygon-amoy',
    ).trim();
    // Prefer ARC_MASTERWORKS_ADDRESS over legacy NFT_CONTRACT_ADDRESS
    const contractAddress = String(
      blockchainService.getConfig(
        'arc_masterworks_address',
        process.env.ARC_MASTERWORKS_ADDRESS || process.env.NFT_CONTRACT_ADDRESS || '',
      ) || '',
    ).trim();

    // Step 4: Mint NFT on-chain
    const contractService = new ContractService(logger, { contractAddress });
    const mintResult = await contractService.mintNFT(recipientAddress, ipfsResult.ipfsUri!);

    if (!mintResult.ok) {
      throw new Error(`Blockchain mint failed: ${mintResult.reason}`);
    }

    // Step 5: Update token record with blockchain info
    db.prepare(
      `
      UPDATE tokens
      SET nft_contract_address = ?,
          nft_token_id = ?,
          nft_chain = ?,
          ipfs_metadata_uri = ?,
          blockchain_minted_at = datetime('now'),
          blockchain_tx_hash = ?
      WHERE token_id = ?
    `,
    ).run(contractAddress, mintResult.nftTokenId, network, ipfsResult.ipfsUri, mintResult.txHash, job.token_id);

    // Step 6: Update queue to completed
    db.prepare(
      `
      UPDATE blockchain_mint_queue
      SET state = 'completed',
          ipfs_uri = ?,
          tx_hash = ?,
          nft_token_id = ?,
          block_number = ?,
          completed_at = datetime('now'),
          updated_at = datetime('now')
      WHERE queue_id = ?
    `,
    ).run(ipfsResult.ipfsUri, mintResult.txHash, mintResult.nftTokenId, mintResult.blockNumber || null, job.queue_id);

    // Step 7: Cross-reference with mint_operations for governance audit trail
    try {
      const { recordMintAttempt, recordMintResult } = await import('../services/mintGovernance.js');
      const mintId = recordMintAttempt(db, {
        tokenId: job.token_id,
        masterId: token.master_id,
        requestedBy: 'system:mint_queue',
      });
      recordMintResult(db, mintId, {
        txHash: mintResult.txHash,
        status: 'confirmed',
      });
      // Link queue_id
      db.prepare('UPDATE mint_operations SET queue_id = ? WHERE mint_id = ?').run(job.queue_id, mintId);
    } catch {
      // mint_operations table may not exist in older schemas — non-blocking
    }

    const duration = Date.now() - startTime;

    logger.info(
      {
        queue_id: job.queue_id,
        token_id: job.token_id,
        owner_person_id: ownerPersonId || null,
        recipient_source: ownerWallet ? 'owner_wallet' : 'platform_wallet',
        recipient_address: recipientAddress,
        tx_hash: mintResult.txHash,
        nft_token_id: mintResult.nftTokenId,
        ipfs_uri: ipfsResult.ipfsUri,
        duration_ms: duration,
      },
      'NFT minted successfully',
    );

    // Emit NFT mint completed event
    try {
      const event = createEvent<NftMintCompletedEvent>(
        'nft.mint_completed',
        'nft',
        {
          mint_id: job.queue_id,
          artwork_id: job.token_id, // Using token_id as artwork_id
          artist_person_id: ownerPersonId || 'unknown',
          buyer_person_id: ownerPersonId || undefined,
          token_id: String(mintResult.nftTokenId),
          contract_address: contractAddress,
          blockchain_tx_hash: mintResult.txHash!, // Always present when ok=true
          gas_used: 0, // Gas metrics not available in current implementation
          gas_price_gwei: 0,
        },
        {
          person_id: 'system:mint_queue',
          role: 'system',
          session_id: undefined,
          ip_address: undefined,
          user_agent: 'background-job',
        },
      );
      await dataLakeWriter.writeEvent(event);
    } catch (eventError: any) {
      logger.warn({ error: eventError.message }, 'Failed to emit NFT mint completed event');
    }
  } catch (error: any) {
    // Handle failure with exponential backoff retry
    const attempts = job.attempts + 1;
    const blockchainService = new BlockchainService(db, logger);
    const backoffMinutes = blockchainService.getConfig('blockchain_retry_backoff_minutes', 5);

    // Exponential backoff: 5, 15, 45, 135, 405 minutes
    const delayMinutes = backoffMinutes * Math.pow(3, attempts - 1);
    const nextRetry = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString();

    // Determine new state
    let newState = 'pending';
    if (attempts >= job.max_attempts) {
      newState = 'failed';
    }

    db.prepare(
      `
      UPDATE blockchain_mint_queue
      SET state = ?,
          attempts = ?,
          last_error = ?,
          last_attempt_at = datetime('now'),
          next_retry_at = ?,
          updated_at = datetime('now')
      WHERE queue_id = ?
    `,
    ).run(
      newState,
      attempts,
      error.message.substring(0, 500), // Limit error message length
      newState === 'failed' ? null : nextRetry,
      job.queue_id,
    );

    logger.error(
      {
        queue_id: job.queue_id,
        token_id: job.token_id,
        attempts,
        max_attempts: job.max_attempts,
        next_retry: newState === 'failed' ? null : nextRetry,
        error: error.message,
      },
      `NFT mint attempt ${attempts} failed`,
    );

    // Emit NFT mint failed event
    try {
      const event = createEvent<NftMintFailedEvent>(
        'nft.mint_failed',
        'nft',
        {
          mint_id: job.queue_id,
          artwork_id: job.token_id, // Using token_id as artwork_id
          artist_person_id: 'unknown', // Not available in error context
          failure_reason: error.message,
          error_code: error.code || 'UNKNOWN',
          retry_count: attempts,
        },
        {
          person_id: 'system:mint_queue',
          role: 'system',
          session_id: undefined,
          ip_address: undefined,
          user_agent: 'background-job',
        },
      );
      await dataLakeWriter.writeEvent(event);
    } catch (eventError: any) {
      logger.warn({ error: eventError.message }, 'Failed to emit NFT mint failed event');
    }
  }
}

/**
 * Process mint queue (up to batchSize jobs)
 */
async function processMintQueue(db: any, logger: any): Promise<void> {
  try {
    // Check if blockchain is enabled
    const blockchainService = new BlockchainService(db, logger);
    if (!blockchainService.isEnabled()) {
      logger.debug('Blockchain minting disabled, skipping queue processing');
      return;
    }

    const batchSize = blockchainService.getConfig('blockchain_mint_batch_size', 10);

    // Initialize data lake writer for event emission
    const { createDataLakeWriter } = await import('../services/dataLakeWriter.js');
    const dataLakeWriter = createDataLakeWriter();

    // Get pending jobs ready for processing
    const jobs: MintQueueJob[] = db
      .prepare(
        `
      SELECT *
      FROM blockchain_mint_queue
      WHERE state = 'pending'
        AND (next_retry_at IS NULL OR next_retry_at <= datetime('now'))
        AND attempts < max_attempts
      ORDER BY priority ASC, created_at ASC
      LIMIT ?
    `,
      )
      .all(batchSize);

    // Check total pending count (not just this batch) for backlog alert
    const totalPending: number =
      (
        db
          .prepare(
            `
      SELECT COUNT(*) as cnt
      FROM blockchain_mint_queue
      WHERE state = 'pending'
        AND attempts < max_attempts
    `,
          )
          .get() as any
      )?.cnt ?? 0;

    if (totalPending > 50) {
      alertMintBacklog(totalPending, logger).catch(() => {});
    }

    if (jobs.length === 0) {
      logger.debug('No pending mint jobs');
      return;
    }

    logger.info(
      {
        pending_jobs: jobs.length,
        batch_size: batchSize,
      },
      'Processing mint queue',
    );

    // Process jobs sequentially (to avoid rate limits)
    for (const job of jobs) {
      await processSingleMint(db, logger, job, dataLakeWriter);
    }

    // Flush events to ensure all minting events are written
    await dataLakeWriter.flushAll();

    logger.info(
      {
        processed: jobs.length,
      },
      'Mint queue processing complete',
    );
  } catch (error: any) {
    logger.error(
      {
        error: error.message,
        stack: error.stack,
      },
      'Mint queue processing failed',
    );
  }
}

/**
 * Start NFT minting queue job
 * Runs every 2 minutes
 *
 * Returns object with stop() method for graceful shutdown
 */
export function startNFTMintingQueue(logger?: any): { stop: () => void } {
  const log = logger || console;
  const db = getDatabase();

  // Check if blockchain is enabled before starting
  const blockchainService = new BlockchainService(db, log);
  if (!blockchainService.isEnabled()) {
    log.info('NFT minting queue disabled (blockchain_enabled=false)');
    return { stop: () => {} };
  }

  const runQueue = async () => {
    await processMintQueue(db, log);
  };

  // Run immediately on startup, then every 2 minutes
  runQueue().catch((error: any) => {
    log.error({ error: error.message }, 'Initial mint queue run failed');
  });

  const interval = setInterval(
    () => {
      runQueue().catch((error: any) => {
        log.error({ error: error.message }, 'Scheduled mint queue run failed');
      });
    },
    2 * 60 * 1000,
  ); // 2 minutes

  log.info('NFT minting queue started (runs every 2 minutes)');

  return {
    stop() {
      if (interval) {
        clearInterval(interval);
        log.info('NFT minting queue stopped');
      }
    },
  };
}

export default startNFTMintingQueue;
