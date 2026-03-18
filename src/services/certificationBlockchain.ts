/**
 * Certification Blockchain Service
 *
 * Integrates optical certification system with CertificateRegistry smart contract
 * for immutable on-chain certificate anchoring and verification.
 *
 * Features:
 * - Anchor certificate hashes to blockchain post-issuance
 * - On-chain verification for public trust
 * - Transaction confirmation monitoring
 * - Revocation support
 */

import type { Database } from 'better-sqlite3';
import type { ContractService } from './blockchain/contractService.js';
import { createHash } from 'crypto';

export interface BlockchainAnchorResult {
  certificate_id: string;
  certificate_hash: string;
  tx_hash: string;
  network: string;
  anchored_at: string;
  confirmed: boolean;
}

export interface OnChainVerificationResult {
  on_chain: boolean;
  certificate_hash?: string;
  master_asset_digest?: string;
  precision_level?: number;
  issued_at?: number;
  issued_by?: string;
  revoked?: boolean;
  revoked_at?: number;
  revoked_by?: string;
  revocation_reason?: string;
}

export class CertificationBlockchainService {
  constructor(
    private db: Database,
    private contractService: ContractService,
    private logger?: any,
  ) {
    this.logger = logger || console;
  }

  /**
   * Generate certificate hash for blockchain anchoring
   * Uses SHA-256 of certificate_id for deterministic hashing
   */
  private generateCertificateHash(certificateId: string): string {
    const hash = createHash('sha256').update(certificateId).digest();
    return '0x' + hash.toString('hex');
  }

  /**
   * Generate master asset digest from master_id
   * Uses SHA-256 of master_id for deterministic hashing
   */
  private generateMasterAssetDigest(masterId: string): string {
    const hash = createHash('sha256').update(masterId).digest();
    return '0x' + hash.toString('hex');
  }

  /**
   * Anchor certificate to blockchain
   * Called after certificate issuance to create immutable on-chain record
   */
  async anchorCertificate(
    certificateId: string,
    actorPersonId: string,
  ): Promise<BlockchainAnchorResult> {
    this.logger.info({ certificate_id: certificateId }, 'Anchoring certificate to blockchain');

    // Get certificate details
    const cert: any = this.db
      .prepare(`SELECT * FROM optical_certifications WHERE certificate_id = ?`)
      .get(certificateId);

    if (!cert) {
      throw new Error(`Certificate ${certificateId} not found`);
    }

    if (cert.blockchain_tx_hash) {
      this.logger.warn({ certificate_id: certificateId }, 'Certificate already anchored');
      return {
        certificate_id: certificateId,
        certificate_hash: this.generateCertificateHash(certificateId),
        tx_hash: cert.blockchain_tx_hash,
        network: cert.blockchain_network,
        anchored_at: cert.blockchain_anchored_at,
        confirmed: cert.blockchain_confirmed === 1,
      };
    }

    // Generate hashes
    const certificateHash = this.generateCertificateHash(certificateId);
    const masterAssetDigest = this.generateMasterAssetDigest(cert.master_id);

    // Map precision level string to number (1-5)
    const precisionLevelMap: Record<string, number> = {
      museum: 5,
      gallery: 4,
      professional: 3,
      standard: 2,
      basic: 1,
    };
    const precisionLevel = precisionLevelMap[cert.precision_level?.toLowerCase()] || 3;

    try {
      // Call smart contract to anchor certificate
      const tx = await this.contractService.anchorCertificate(
        certificateHash,
        masterAssetDigest,
        precisionLevel,
      );

      const network = process.env.BLOCKCHAIN_NETWORK || 'polygon-amoy';
      const anchoredAt = new Date().toISOString();

      // Update database with blockchain info
      this.db
        .prepare(
          `UPDATE optical_certifications
           SET blockchain_tx_hash = ?,
               blockchain_anchored_at = ?,
               blockchain_network = ?,
               blockchain_confirmed = 0
           WHERE certificate_id = ?`,
        )
        .run(tx.hash, anchoredAt, network, certificateId);

      this.logger.info(
        { certificate_id: certificateId, tx_hash: tx.hash, network },
        'Certificate anchored to blockchain',
      );

      // Start monitoring for confirmation (async)
      this.monitorTransactionConfirmation(certificateId, tx.hash).catch((error) => {
        this.logger.error(
          { certificate_id: certificateId, tx_hash: tx.hash, error: error.message },
          'Failed to monitor transaction confirmation',
        );
      });

      return {
        certificate_id: certificateId,
        certificate_hash: certificateHash,
        tx_hash: tx.hash,
        network,
        anchored_at: anchoredAt,
        confirmed: false,
      };
    } catch (error: any) {
      this.logger.error(
        { certificate_id: certificateId, error: error.message },
        'Failed to anchor certificate to blockchain',
      );
      throw new Error(`Blockchain anchoring failed: ${error.message}`);
    }
  }

  /**
   * Monitor transaction confirmation
   * Updates blockchain_confirmed flag when transaction is confirmed
   */
  private async monitorTransactionConfirmation(
    certificateId: string,
    txHash: string,
  ): Promise<void> {
    try {
      // Wait for transaction confirmation (default: 2 confirmations)
      const receipt = await this.contractService.waitForTransaction(txHash, 2);

      if (receipt.status === 1) {
        // Success
        this.db
          .prepare(
            `UPDATE optical_certifications
             SET blockchain_confirmed = 1
             WHERE certificate_id = ?`,
          )
          .run(certificateId);

        this.logger.info(
          { certificate_id: certificateId, tx_hash: txHash, confirmations: 2 },
          'Certificate blockchain transaction confirmed',
        );
      } else {
        // Reverted
        this.logger.error(
          { certificate_id: certificateId, tx_hash: txHash },
          'Certificate blockchain transaction reverted',
        );
      }
    } catch (error: any) {
      this.logger.error(
        { certificate_id: certificateId, tx_hash: txHash, error: error.message },
        'Transaction confirmation monitoring failed',
      );
    }
  }

  /**
   * Verify certificate on-chain
   * Checks blockchain for certificate record and returns on-chain data
   */
  async verifyOnChain(certificateId: string): Promise<OnChainVerificationResult> {
    const certificateHash = this.generateCertificateHash(certificateId);

    try {
      const { isValid, cert } = await this.contractService.verifyCertificate(certificateHash);

      if (!isValid) {
        return { on_chain: false };
      }

      return {
        on_chain: true,
        certificate_hash: cert.certificateHash,
        master_asset_digest: cert.masterAssetDigest,
        precision_level: cert.precisionLevel,
        issued_at: cert.issuedAt,
        issued_by: cert.issuedBy,
        revoked: cert.revoked,
        revoked_at: cert.revokedAt,
        revoked_by: cert.revokedBy,
        revocation_reason: cert.revocationReason,
      };
    } catch (error: any) {
      this.logger.error(
        { certificate_id: certificateId, error: error.message },
        'On-chain verification failed',
      );
      return { on_chain: false };
    }
  }

  /**
   * Revoke certificate on-chain
   * Updates blockchain record to mark certificate as revoked
   */
  async revokeCertificateOnChain(
    certificateId: string,
    reason: string,
    actorPersonId: string,
  ): Promise<{ tx_hash: string; revoked_at: string }> {
    this.logger.info({ certificate_id: certificateId, reason }, 'Revoking certificate on blockchain');

    const certificateHash = this.generateCertificateHash(certificateId);

    try {
      const tx = await this.contractService.revokeCertificate(certificateHash, reason);

      const revokedAt = new Date().toISOString();

      // Wait for confirmation
      await this.contractService.waitForTransaction(tx.hash, 2);

      this.logger.info(
        { certificate_id: certificateId, tx_hash: tx.hash },
        'Certificate revoked on blockchain',
      );

      return {
        tx_hash: tx.hash,
        revoked_at: revokedAt,
      };
    } catch (error: any) {
      this.logger.error(
        { certificate_id: certificateId, error: error.message },
        'Failed to revoke certificate on blockchain',
      );
      throw new Error(`Blockchain revocation failed: ${error.message}`);
    }
  }

  /**
   * Get blockchain status for certificate
   */
  getBlockchainStatus(certificateId: string): {
    anchored: boolean;
    tx_hash?: string;
    network?: string;
    anchored_at?: string;
    confirmed: boolean;
  } {
    const cert: any = this.db
      .prepare(
        `SELECT blockchain_tx_hash, blockchain_network, blockchain_anchored_at, blockchain_confirmed
         FROM optical_certifications
         WHERE certificate_id = ?`,
      )
      .get(certificateId);

    if (!cert) {
      throw new Error(`Certificate ${certificateId} not found`);
    }

    return {
      anchored: !!cert.blockchain_tx_hash,
      tx_hash: cert.blockchain_tx_hash,
      network: cert.blockchain_network,
      anchored_at: cert.blockchain_anchored_at,
      confirmed: cert.blockchain_confirmed === 1,
    };
  }

  /**
   * Get all unconfirmed blockchain transactions
   * Useful for monitoring and retry logic
   */
  getUnconfirmedTransactions(): Array<{
    certificate_id: string;
    tx_hash: string;
    network: string;
    anchored_at: string;
  }> {
    return this.db
      .prepare(
        `SELECT certificate_id, blockchain_tx_hash AS tx_hash, blockchain_network AS network, blockchain_anchored_at AS anchored_at
         FROM optical_certifications
         WHERE blockchain_tx_hash IS NOT NULL AND blockchain_confirmed = 0
         ORDER BY blockchain_anchored_at DESC`,
      )
      .all() as any[];
  }

  /**
   * Retry confirmation check for stuck transactions
   */
  async retryConfirmationCheck(certificateId: string): Promise<boolean> {
    const cert: any = this.db
      .prepare(
        `SELECT blockchain_tx_hash, blockchain_confirmed
         FROM optical_certifications
         WHERE certificate_id = ?`,
      )
      .get(certificateId);

    if (!cert?.blockchain_tx_hash || cert.blockchain_confirmed === 1) {
      return cert?.blockchain_confirmed === 1;
    }

    try {
      const receipt = await this.contractService.getTransactionReceipt(cert.blockchain_tx_hash);

      if (receipt && receipt.status === 1) {
        this.db
          .prepare(
            `UPDATE optical_certifications
             SET blockchain_confirmed = 1
             WHERE certificate_id = ?`,
          )
          .run(certificateId);

        this.logger.info(
          { certificate_id: certificateId, tx_hash: cert.blockchain_tx_hash },
          'Transaction confirmation updated',
        );
        return true;
      }

      return false;
    } catch (error: any) {
      this.logger.error(
        { certificate_id: certificateId, error: error.message },
        'Retry confirmation check failed',
      );
      return false;
    }
  }
}

export default CertificationBlockchainService;
