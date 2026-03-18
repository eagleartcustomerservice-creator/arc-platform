/**
 * Blockchain Client Service
 *
 * Purpose: Interact with deployed ArcMasterworks and ArcMinter contracts
 * Handles minting, freezing, and royalty operations
 *
 * Security:
 * - Uses provider (read-only) for queries
 * - Uses signer (hot wallet) for transactions
 * - OPERATOR_ROLE key stored securely (env var)
 * - Transaction receipts verified before marking complete
 */

import { ethers } from 'ethers';
import {
  checkMintAllowed,
  recordMintAttempt,
  recordMintResult,
  estimateGasCostUSD,
} from '../services/mintGovernance.js';

// =============================================================================
// TYPES
// =============================================================================

export interface ChainConfig {
  rpcUrl: string;
  chainId: number;
  operatorPrivateKey: string;
  arcMinterAddress: string;
  arcMasterworksAddress: string;
}

export interface MintRequest {
  to: string;
  masterworkHashBytes32: `0x${string}`;
  proofPolicyHashBytes32: `0x${string}`;
  tokenUri: string; // ipfs://... or ar://...
  editionId: bigint; // 0n if not an edition
  editionNo: number; // 0 if not an edition
  royaltyReceiver: string; // splitter address or address(0) for default
  royaltyBps: number; // e.g., 1000 = 10%
}

export interface MintResult {
  success: boolean;
  tokenId?: string;
  txHash: string;
  blockNumber?: number;
  gasUsed?: string;
  error?: string;
}

export interface FreezeResult {
  success: boolean;
  txHash: string;
  blockNumber?: number;
  error?: string;
}

export interface ProvenanceData {
  masterworkHash: string;
  proofPolicyHash: string;
  metadataFrozen: boolean;
  editionId: string;
  editionNo: number;
}

// =============================================================================
// CHAIN CLIENT
// =============================================================================

export class ArcChainClient {
  private provider: ethers.JsonRpcProvider;
  private signer: ethers.Wallet;
  private minterContract: ethers.Contract;
  private masterworksContract: ethers.Contract;

  constructor(config: ChainConfig, minterAbi: any[], masterworksAbi: any[]) {
    this.provider = new ethers.JsonRpcProvider(config.rpcUrl);
    this.signer = new ethers.Wallet(config.operatorPrivateKey, this.provider);

    this.minterContract = new ethers.Contract(config.arcMinterAddress, minterAbi, this.signer);

    this.masterworksContract = new ethers.Contract(
      config.arcMasterworksAddress,
      masterworksAbi,
      this.provider, // read-only for queries
    );
  }

  // ===========================================================================
  // MINTING
  // ===========================================================================

  /**
   * Mint a new masterwork token
   */
  async mint(request: MintRequest): Promise<MintResult> {
    try {
      // Call ArcMinter.mint()
      const tx = await this.minterContract.mint(
        request.to,
        request.masterworkHashBytes32,
        request.proofPolicyHashBytes32,
        request.tokenUri,
        request.editionId,
        request.editionNo,
        request.royaltyReceiver,
        request.royaltyBps,
      );

      // Wait for transaction to be mined
      const receipt = await tx.wait();

      if (receipt.status !== 1) {
        return {
          success: false,
          txHash: tx.hash,
          error: 'Transaction reverted',
        };
      }

      // Extract tokenId from MasterworkMinted event
      const event = receipt.logs
        .map((log: any) => {
          try {
            return this.masterworksContract.interface.parseLog(log);
          } catch {
            return null;
          }
        })
        .find((e: any) => e && e.name === 'MasterworkMinted');

      const tokenId = event ? event.args.tokenId.toString() : undefined;

      return {
        success: true,
        tokenId,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString(),
      };
    } catch (error: any) {
      return {
        success: false,
        txHash: '',
        error: error.message,
      };
    }
  }

  /**
   * Governed mint — enforces rate limits and records gas costs.
   *
   * Requires a SQLite db handle (with mint_operations / mint_rate_limits tables)
   * and the personId of the requesting user.
   */
  async governedMint(
    db: any,
    requestedBy: string,
    request: MintRequest & { tokenId?: string; masterId?: string },
  ): Promise<MintResult> {
    // 1. Rate-limit check
    const allowed = checkMintAllowed(db, requestedBy);
    if (!allowed.allowed) {
      return {
        success: false,
        txHash: '',
        error: allowed.reason || 'Daily mint cap reached',
      };
    }

    // 2. Record pending attempt
    const mintId = recordMintAttempt(db, {
      tokenId: request.tokenId,
      masterId: request.masterId,
      requestedBy,
    });

    // 3. Execute the actual mint
    const result = await this.mint(request);

    // 4. Record outcome
    if (result.success && result.gasUsed) {
      const gasPriceGwei = parseFloat(await this.getGasPrice());
      const ethPrice = parseFloat(process.env.ETH_PRICE_USD || '2000');
      const estimatedCost = estimateGasCostUSD(Number(result.gasUsed), gasPriceGwei, ethPrice);

      recordMintResult(db, mintId, {
        txHash: result.txHash,
        gasUsedWei: result.gasUsed,
        gasPriceGwei: gasPriceGwei.toString(),
        estimatedCostUsd: estimatedCost,
        status: 'confirmed',
      });
    } else {
      recordMintResult(db, mintId, {
        status: 'failed',
        errorMessage: result.error || 'Unknown mint failure',
      });
    }

    return result;
  }

  /**
   * Estimate gas for a mint operation
   */
  async estimateMintGas(request: MintRequest): Promise<bigint> {
    const gasEstimate = await this.minterContract.mint.estimateGas(
      request.to,
      request.masterworkHashBytes32,
      request.proofPolicyHashBytes32,
      request.tokenUri,
      request.editionId,
      request.editionNo,
      request.royaltyReceiver,
      request.royaltyBps,
    );

    return gasEstimate;
  }

  // ===========================================================================
  // METADATA FREEZE
  // ===========================================================================

  /**
   * Freeze token metadata permanently
   */
  async freezeTokenURI(tokenId: string): Promise<FreezeResult> {
    try {
      // Get signer-connected contract for write operations
      const masterworksWithSigner = this.masterworksContract.connect(this.signer) as ethers.Contract;

      const tx = await masterworksWithSigner.freezeTokenURI(tokenId);
      const receipt = await tx.wait();

      if (receipt.status !== 1) {
        return {
          success: false,
          txHash: tx.hash,
          error: 'Transaction reverted',
        };
      }

      return {
        success: true,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
      };
    } catch (error: any) {
      return {
        success: false,
        txHash: '',
        error: error.message,
      };
    }
  }

  // ===========================================================================
  // QUERIES
  // ===========================================================================

  /**
   * Get provenance data for a token
   */
  async getProvenance(tokenId: string): Promise<ProvenanceData | null> {
    try {
      const provenance = await this.masterworksContract.provenanceByToken(tokenId);

      return {
        masterworkHash: provenance.masterworkHash,
        proofPolicyHash: provenance.proofPolicyHash,
        metadataFrozen: provenance.metadataFrozen,
        editionId: provenance.editionId.toString(),
        editionNo: Number(provenance.editionNo),
      };
    } catch {
      return null;
    }
  }

  /**
   * Get token URI
   */
  async getTokenURI(tokenId: string): Promise<string | null> {
    try {
      return await this.masterworksContract.tokenURI(tokenId);
    } catch {
      return null;
    }
  }

  /**
   * Get token owner
   */
  async getOwner(tokenId: string): Promise<string | null> {
    try {
      return await this.masterworksContract.ownerOf(tokenId);
    } catch {
      return null;
    }
  }

  /**
   * Get royalty info for a token at a given sale price
   */
  async getRoyaltyInfo(
    tokenId: string,
    salePriceCents: number,
  ): Promise<{ receiver: string; royaltyAmount: string } | null> {
    try {
      // Convert cents to wei (assuming price is in ETH/MATIC)
      // This is a simplification - actual implementation depends on token pricing
      const salePrice = ethers.parseEther((salePriceCents / 100).toString());

      const [receiver, royaltyAmount] = await this.masterworksContract.royaltyInfo(tokenId, salePrice);

      return {
        receiver,
        royaltyAmount: ethers.formatEther(royaltyAmount),
      };
    } catch {
      return null;
    }
  }

  /**
   * Check if a masterwork hash has been minted
   */
  async isMasterworkMinted(masterworkHashBytes32: `0x${string}`): Promise<boolean> {
    try {
      return await this.masterworksContract.masterworkHashMinted(masterworkHashBytes32);
    } catch {
      return false;
    }
  }

  // ===========================================================================
  // UTILITIES
  // ===========================================================================

  /**
   * Get current gas price
   */
  async getGasPrice(): Promise<string> {
    const feeData = await this.provider.getFeeData();
    return feeData.gasPrice ? ethers.formatUnits(feeData.gasPrice, 'gwei') : '0';
  }

  /**
   * Get signer address (operator wallet)
   */
  getSignerAddress(): string {
    return this.signer.address;
  }

  /**
   * Get network chain ID
   */
  async getChainId(): Promise<number> {
    const network = await this.provider.getNetwork();
    return Number(network.chainId);
  }

  /**
   * Get block number
   */
  async getBlockNumber(): Promise<number> {
    return await this.provider.getBlockNumber();
  }
}

// =============================================================================
// FACTORY
// =============================================================================

/**
 * Create ArcChainClient from environment config
 */
export function createChainClient(config: ChainConfig, minterAbi: any[], masterworksAbi: any[]): ArcChainClient {
  return new ArcChainClient(config, minterAbi, masterworksAbi);
}
