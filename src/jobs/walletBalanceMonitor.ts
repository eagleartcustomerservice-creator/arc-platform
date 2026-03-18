/**
 * Wallet Balance Monitor
 *
 * Monitors operator wallet balance and fires alerts when balance drops below threshold.
 * Critical for ensuring uninterrupted blockchain operations (minting, anchoring, revocation).
 *
 * Features:
 * - Hourly balance checks
 * - Configurable alert threshold
 * - Critical alerts via fireAlert
 * - Balance tracking in database
 */

import type { ContractService } from '../services/blockchain/contractService.js';
import { fireAlert } from '../services/observability.js';
import { ethers } from 'ethers';
import type { Database } from 'better-sqlite3';

export interface WalletBalanceConfig {
  checkInterval?: number; // Milliseconds between checks (default: 3600000 = 1 hour)
  alertThreshold?: string; // Balance threshold in MATIC (default: '0.5')
  criticalThreshold?: string; // Critical threshold in MATIC (default: '0.1')
}

export class WalletBalanceMonitor {
  private contractService: ContractService;
  private db: Database;
  private logger: any;
  private config: Required<WalletBalanceConfig>;
  private isRunning: boolean = false;
  private checkTimer?: NodeJS.Timeout;

  constructor(
    contractService: ContractService,
    db: Database,
    logger?: any,
    config?: WalletBalanceConfig,
  ) {
    this.contractService = contractService;
    this.db = db;
    this.logger = logger || console;
    this.config = {
      checkInterval: config?.checkInterval || 3600000, // 1 hour
      alertThreshold: config?.alertThreshold || '0.5',
      criticalThreshold: config?.criticalThreshold || '0.1',
    };
  }

  /**
   * Start wallet balance monitoring
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Wallet balance monitor already running');
      return;
    }

    this.isRunning = true;
    this.logger.info('Starting wallet balance monitor');

    // Perform initial check
    await this.checkBalance();

    // Schedule periodic checks
    this.scheduleNextCheck();
  }

  /**
   * Stop wallet balance monitoring
   */
  stop(): void {
    if (!this.isRunning) {
      this.logger.warn('Wallet balance monitor not running');
      return;
    }

    this.isRunning = false;
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = undefined;
    }

    this.logger.info('Wallet balance monitor stopped');
  }

  /**
   * Schedule next balance check
   */
  private scheduleNextCheck(): void {
    if (!this.isRunning) return;

    this.checkTimer = setTimeout(() => {
      this.checkBalance().catch((error) => {
        this.logger.error({ error: error.message }, 'Error checking wallet balance');
      });

      this.scheduleNextCheck();
    }, this.config.checkInterval);
  }

  /**
   * Check wallet balance and fire alerts if below threshold
   */
  async checkBalance(): Promise<void> {
    try {
      const provider = this.contractService.getProvider();
      const walletAddress = process.env.PLATFORM_WALLET_ADDRESS;

      if (!walletAddress) {
        this.logger.warn('Platform wallet address not configured');
        return;
      }

      // Get current balance
      const balanceWei = await provider.getBalance(walletAddress);
      const balanceEther = ethers.formatEther(balanceWei);

      this.logger.info(
        { wallet_address: walletAddress, balance_matic: balanceEther },
        'Operator wallet balance checked',
      );

      // Store balance in database
      this.storeBalanceHistory(walletAddress, balanceEther);

      // Check thresholds and fire alerts
      const alertThreshold = parseFloat(this.config.alertThreshold);
      const criticalThreshold = parseFloat(this.config.criticalThreshold);
      const currentBalance = parseFloat(balanceEther);

      if (currentBalance < criticalThreshold) {
        // Critical alert
        await fireAlert(
          'critical',
          'blockchain_wallet_critical_balance',
          `Operator wallet balance critically low: ${balanceEther} MATIC (threshold: ${this.config.criticalThreshold} MATIC)`,
          {
            wallet_address: walletAddress,
            current_balance: balanceEther,
            threshold: this.config.criticalThreshold,
            network: process.env.BLOCKCHAIN_NETWORK || 'unknown',
          },
          this.logger,
        );

        this.logger.error(
          {
            wallet_address: walletAddress,
            balance_matic: balanceEther,
            critical_threshold: this.config.criticalThreshold,
          },
          'CRITICAL: Operator wallet balance below critical threshold',
        );
      } else if (currentBalance < alertThreshold) {
        // Warning alert
        await fireAlert(
          'warning',
          'blockchain_wallet_low_balance',
          `Operator wallet balance low: ${balanceEther} MATIC (threshold: ${this.config.alertThreshold} MATIC)`,
          {
            wallet_address: walletAddress,
            current_balance: balanceEther,
            threshold: this.config.alertThreshold,
            network: process.env.BLOCKCHAIN_NETWORK || 'unknown',
          },
          this.logger,
        );

        this.logger.warn(
          {
            wallet_address: walletAddress,
            balance_matic: balanceEther,
            alert_threshold: this.config.alertThreshold,
          },
          'Operator wallet balance below alert threshold',
        );
      }
    } catch (error: any) {
      this.logger.error({ error: error.message }, 'Failed to check wallet balance');
      throw error;
    }
  }

  /**
   * Store balance history in database
   */
  private storeBalanceHistory(walletAddress: string, balanceEther: string): void {
    try {
      this.db
        .prepare(
          `INSERT INTO wallet_balance_history (wallet_address, balance_matic, network, checked_at)
           VALUES (?, ?, ?, datetime('now'))`,
        )
        .run(walletAddress, balanceEther, process.env.BLOCKCHAIN_NETWORK || 'unknown');
    } catch (error: any) {
      this.logger.error({ error: error.message }, 'Failed to store balance history');
    }
  }

  /**
   * Get balance history for wallet
   */
  getBalanceHistory(walletAddress: string, limit: number = 100): Array<{
    balance_matic: string;
    network: string;
    checked_at: string;
  }> {
    return this.db
      .prepare(
        `SELECT balance_matic, network, checked_at
         FROM wallet_balance_history
         WHERE wallet_address = ?
         ORDER BY checked_at DESC
         LIMIT ?`,
      )
      .all(walletAddress, limit) as any[];
  }

  /**
   * Get current balance (latest from history)
   */
  getCurrentBalance(walletAddress: string): { balance_matic: string; checked_at: string } | null {
    return (
      (this.db
        .prepare(
          `SELECT balance_matic, checked_at
         FROM wallet_balance_history
         WHERE wallet_address = ?
         ORDER BY checked_at DESC
         LIMIT 1`,
        )
        .get(walletAddress) as any) || null
    );
  }
}

export default WalletBalanceMonitor;
