import { randomUUID, createHash } from 'crypto';
import MetadataBuilder from './metadataBuilder.js';
import ContractService from './contractService.js';
import type { EnqueueResult, MintStatus } from './types.js';

/**
 * BlockchainService
 *
 * Main orchestrator for NFT minting on Polygon with IPFS
 * - Enqueues tokens for minting (called from MarketplaceService)
 * - Checks mint status
 * - Handles retry logic
 */

export class BlockchainService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Check if blockchain is enabled
   * Reads from platform_config table for runtime control
   */
  isEnabled(): boolean {
    try {
      const config: any = this.db
        .prepare(
          `
        SELECT config_value
        FROM platform_config
        WHERE config_key = 'blockchain_enabled'
      `,
        )
        .get();

      return config?.config_value === 'true';
    } catch (error: any) {
      this.logger.error({ error: error.message }, 'Failed to check blockchain_enabled config');
      return false;
    }
  }

  /**
   * Enqueue a token for NFT minting
   * Called after token ownership transfer in MarketplaceService.settleOrder()
   *
   * CRITICAL: This method NEVER throws - returns { ok: false } on error
   */
  enqueueMint(tokenId: string, priority: number = 5): EnqueueResult {
    if (!this.isEnabled()) {
      return {
        ok: false,
        error: 'BLOCKCHAIN_DISABLED',
        reason: 'Blockchain minting is disabled in platform_config',
      };
    }

    try {
      // Check if token exists
      const token: any = this.db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(tokenId);

      if (!token) {
        return {
          ok: false,
          error: 'TOKEN_NOT_FOUND',
          reason: `Token '${tokenId}' not found`,
        };
      }

      // Check if already enqueued or minted
      const existing: any = this.db
        .prepare(
          `
        SELECT * FROM blockchain_mint_queue
        WHERE token_id = ? AND state IN ('pending', 'processing', 'completed')
      `,
        )
        .get(tokenId);

      if (existing) {
        return {
          ok: false,
          error: 'ALREADY_ENQUEUED',
          reason: `Token already in mint queue with state: ${existing.state}`,
        };
      }

      // Check if already minted
      if (token.blockchain_tx_hash) {
        return {
          ok: false,
          error: 'ALREADY_MINTED',
          reason: 'Token already has blockchain transaction hash',
        };
      }

      // Build metadata preview (will be rebuilt during processing)
      const metadataBuilder = new MetadataBuilder(this.db);
      const metadata = metadataBuilder.buildMetadata(tokenId);

      if (!metadata) {
        return {
          ok: false,
          error: 'METADATA_BUILD_FAILED',
          reason: 'Failed to build NFT metadata',
        };
      }

      // Insert into queue
      const queueId = randomUUID();
      const now = new Date().toISOString();

      this.db
        .prepare(
          `
        INSERT INTO blockchain_mint_queue (
          queue_id, token_id, priority, state,
          metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(queueId, tokenId, priority, 'pending', JSON.stringify(metadata), now, now);

      // Store masterwork hash for on-chain idempotency pre-flight during processing
      try {
        const master: any = this.db
          .prepare('SELECT fingerprint_hash FROM master_assets WHERE master_id = ?')
          .get(token.master_id);
        if (master?.fingerprint_hash) {
          const hash = createHash('sha256').update(master.fingerprint_hash).digest('hex');
          const bytes32 = '0x' + hash.padStart(64, '0');
          this.db
            .prepare('UPDATE blockchain_mint_queue SET masterwork_hash_bytes32 = ? WHERE queue_id = ?')
            .run(bytes32, queueId);
        }
      } catch {
        // Non-critical — queue entry still valid without hash
      }

      this.logger.info(
        {
          queue_id: queueId,
          token_id: tokenId,
          priority,
        },
        'Token enqueued for blockchain minting',
      );

      return {
        ok: true,
        queueId,
      };
    } catch (error: any) {
      this.logger.error(
        {
          error: error.message,
          token_id: tokenId,
        },
        'Failed to enqueue token for minting',
      );

      return {
        ok: false,
        error: 'ENQUEUE_FAILED',
        reason: error.message,
      };
    }
  }

  /**
   * Get mint status for a token
   */
  getMintStatus(tokenId: string): MintStatus | null {
    try {
      const queue: any = this.db
        .prepare(
          `
        SELECT * FROM blockchain_mint_queue
        WHERE token_id = ?
        ORDER BY created_at DESC
        LIMIT 1
      `,
        )
        .get(tokenId);

      if (!queue) {
        return null;
      }

      return {
        queueId: queue.queue_id,
        tokenId: queue.token_id,
        state: queue.state,
        ipfsUri: queue.ipfs_uri || undefined,
        txHash: queue.tx_hash || undefined,
        nftTokenId: queue.nft_token_id || undefined,
        attempts: queue.attempts,
        lastError: queue.last_error || undefined,
        createdAt: queue.created_at,
        completedAt: queue.completed_at || undefined,
        nextRetryAt: queue.next_retry_at || undefined,
      };
    } catch (error: any) {
      this.logger.error(
        {
          error: error.message,
          token_id: tokenId,
        },
        'Failed to get mint status',
      );

      return null;
    }
  }

  /**
   * Retry a failed mint (admin only)
   */
  async retryMint(queueId: string): Promise<EnqueueResult> {
    if (!this.isEnabled()) {
      return {
        ok: false,
        error: 'BLOCKCHAIN_DISABLED',
        reason: 'Blockchain minting is disabled',
      };
    }

    try {
      const queue: any = this.db
        .prepare(
          `
        SELECT * FROM blockchain_mint_queue
        WHERE queue_id = ?
      `,
        )
        .get(queueId);

      if (!queue) {
        return {
          ok: false,
          error: 'QUEUE_NOT_FOUND',
          reason: `Queue entry '${queueId}' not found`,
        };
      }

      if (queue.state !== 'failed' && queue.state !== 'abandoned') {
        return {
          ok: false,
          error: 'INVALID_STATE',
          reason: `Cannot retry mint in state: ${queue.state}`,
        };
      }

      // Safety: verify prior TX hasn't actually succeeded on-chain
      if (queue.tx_hash) {
        try {
          const contractService = new ContractService(this.logger);
          if (contractService.isAvailable()) {
            const txStatus = await contractService.getTransactionStatus(queue.tx_hash);
            if (txStatus.confirmed && !txStatus.failed) {
              // TX actually succeeded — mark completed instead of retrying
              this.db
                .prepare(
                  `
                UPDATE blockchain_mint_queue
                SET state = 'completed', completed_at = datetime('now'), updated_at = datetime('now')
                WHERE queue_id = ?
              `,
                )
                .run(queueId);
              return {
                ok: false,
                error: 'ALREADY_CONFIRMED',
                reason: `TX ${queue.tx_hash} already confirmed on-chain`,
              };
            }
          }
        } catch {
          // Contract service unavailable — allow retry
        }
      }

      // Reset to pending with high priority
      const now = new Date().toISOString();

      this.db
        .prepare(
          `
        UPDATE blockchain_mint_queue
        SET state = 'pending',
            priority = 1,
            next_retry_at = NULL,
            updated_at = ?
        WHERE queue_id = ?
      `,
        )
        .run(now, queueId);

      this.logger.info(
        {
          queue_id: queueId,
          token_id: queue.token_id,
        },
        'Mint retry initiated',
      );

      return {
        ok: true,
        queueId,
      };
    } catch (error: any) {
      this.logger.error(
        {
          error: error.message,
          queue_id: queueId,
        },
        'Failed to retry mint',
      );

      return {
        ok: false,
        error: 'RETRY_FAILED',
        reason: error.message,
      };
    }
  }

  /**
   * Get platform blockchain configuration
   */
  getConfig(key: string, defaultValue: any): any {
    try {
      const config: any = this.db
        .prepare(
          `
        SELECT config_value, value_type
        FROM platform_config
        WHERE config_key = ?
      `,
        )
        .get(key);

      if (!config) {
        return defaultValue;
      }

      switch (config.value_type) {
        case 'number':
          return parseFloat(config.config_value);
        case 'boolean':
          return config.config_value === 'true';
        case 'json':
          return JSON.parse(config.config_value);
        default:
          return config.config_value;
      }
    } catch (error) {
      return defaultValue;
    }
  }
}

export default BlockchainService;
