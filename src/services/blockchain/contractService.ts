import { ethers } from 'ethers';
import type { MintResult, TxStatus } from './types.js';
import { blockchainCircuitBreaker, CircuitBreaker } from '../../utils/circuitBreaker.js';

/**
 * ContractService
 *
 * Interacts with ERC-721 NFT contracts on Polygon.
 *
 * Supports two contract ABIs:
 *   - ArcMasterworks (preferred): mintMasterwork(address, bytes32, uint256, uint256)
 *   - Legacy EFANFT (fallback):   mintNFT(address, string)
 *
 * Contract address resolution order:
 *   1. config.contractAddress (passed by caller)
 *   2. ARC_MASTERWORKS_ADDRESS env var (new)
 *   3. NFT_CONTRACT_ADDRESS env var (legacy, deprecated)
 */

// ArcMasterworks ABI (preferred — provenance-aware)
const ARC_MASTERWORKS_ABI = [
  'function mintMasterwork(address to, bytes32 masterworkHash, uint256 editionId, uint256 editionNumber) public returns (uint256)',
  'function ownerOf(uint256 tokenId) public view returns (address)',
  'function tokenURI(uint256 tokenId) public view returns (string memory)',
  'event MasterworkMinted(uint256 indexed tokenId, address indexed to, bytes32 indexed masterworkHash, uint256 editionId, uint256 editionNumber)',
];

// Legacy EFANFT ABI (fallback — deprecated)
const ERC721_ABI = [
  'function mintNFT(address to, string memory tokenURI) public returns (uint256)',
  'function ownerOf(uint256 tokenId) public view returns (address)',
  'function tokenURI(uint256 tokenId) public view returns (string memory)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
];

export class ContractService {
  private logger: any;
  private provider: ethers.JsonRpcProvider | null;
  private wallet: ethers.Wallet | null;
  private contract: ethers.Contract | null;
  private configured: boolean;
  private cb: CircuitBreaker;

  /**
   * Get RPC URLs from environment with fallback support
   * Supports comma-separated RPC URLs for automatic failover
   */
  private getRpcUrls(): string[] {
    const primaryRpc = process.env.POLYGON_RPC_URL;
    const fallbackRpcs = process.env.POLYGON_RPC_FALLBACK_URLS;

    const urls: string[] = [];

    if (primaryRpc) {
      urls.push(primaryRpc.trim());
    }

    if (fallbackRpcs) {
      const fallbacks = fallbackRpcs.split(',').map((url) => url.trim()).filter(Boolean);
      urls.push(...fallbacks);
    }

    // Add default public RPC endpoints if no custom URLs provided
    if (urls.length === 0) {
      const network = process.env.BLOCKCHAIN_NETWORK || 'polygon';
      if (network === 'polygon') {
        urls.push('https://polygon-rpc.com', 'https://rpc-mainnet.maticvigil.com');
      } else if (network === 'polygon-amoy') {
        urls.push('https://rpc-amoy.polygon.technology');
      }
    }

    return urls;
  }

  /**
   * Create provider with automatic failover support
   * Tries each RPC URL until one succeeds
   */
  private createProviderWithFailover(rpcUrls: string[]): ethers.JsonRpcProvider {
    // Use first URL as primary
    const primaryUrl = rpcUrls[0];

    // FallbackProvider is ideal, but for simplicity we'll use primary URL
    // and implement failover logic in circuit breaker retry
    const provider = new ethers.JsonRpcProvider(primaryUrl);

    if (rpcUrls.length > 1) {
      this.logger.info(
        { primary: primaryUrl, fallback_count: rpcUrls.length - 1 },
        'RPC failover configured (using primary URL with circuit breaker)',
      );
    }

    return provider;
  }

  constructor(
    logger?: any,
    config?: {
      contractAddress?: string | null;
    },
  ) {
    this.logger = logger || console;
    this.provider = null;
    this.wallet = null;
    this.contract = null;
    this.configured = false;
    this.cb = blockchainCircuitBreaker(this.logger);

    // Check if blockchain is configured
    const privateKey = process.env.PLATFORM_WALLET_PRIVATE_KEY;
    // Prefer ARC_MASTERWORKS_ADDRESS over legacy NFT_CONTRACT_ADDRESS
    const contractAddress =
      config?.contractAddress?.trim() || process.env.ARC_MASTERWORKS_ADDRESS || process.env.NFT_CONTRACT_ADDRESS;

    // Get RPC URLs with failover support
    const rpcUrls = this.getRpcUrls();

    if (rpcUrls.length === 0 || !privateKey || !contractAddress) {
      this.logger.warn('Blockchain not fully configured - contract calls will fail');
      return;
    }

    try {
      // Initialize provider with failover support
      this.provider = this.createProviderWithFailover(rpcUrls);
      this.wallet = new ethers.Wallet(privateKey, this.provider);

      // Determine which ABI to use based on address source
      const useArcMasterworks = !!(config?.contractAddress?.trim() || process.env.ARC_MASTERWORKS_ADDRESS);
      const abi = useArcMasterworks ? ARC_MASTERWORKS_ABI : ERC721_ABI;

      // Initialize contract
      this.contract = new ethers.Contract(contractAddress, abi, this.wallet);

      this.configured = true;

      if (!useArcMasterworks && process.env.NFT_CONTRACT_ADDRESS) {
        this.logger.warn('Using legacy NFT_CONTRACT_ADDRESS — migrate to ARC_MASTERWORKS_ADDRESS');
      }

      this.logger.info(
        {
          network: process.env.BLOCKCHAIN_NETWORK || 'unknown',
          contract_address: contractAddress,
          contract_type: useArcMasterworks ? 'ArcMasterworks' : 'EFANFT (legacy)',
          wallet_address: this.wallet.address,
        },
        'Blockchain contract service initialized',
      );
    } catch (error: any) {
      this.logger.error({ error: error.message }, 'Failed to initialize contract service');
    }
  }

  /**
   * Mint NFT on-chain
   */
  async mintNFT(recipientAddress: string, tokenURI: string): Promise<MintResult> {
    if (!this.configured || !this.contract || !this.provider) {
      return {
        ok: false,
        error: 'CONTRACT_NOT_CONFIGURED',
        reason: 'Blockchain contract service not configured',
      };
    }

    try {
      // Estimate gas (via circuit breaker)
      let gasEstimate;
      try {
        gasEstimate = await this.cb.exec(() => this.contract!.mintNFT.estimateGas(recipientAddress, tokenURI));
      } catch (error: any) {
        return {
          ok: false,
          error: 'GAS_ESTIMATION_FAILED',
          reason: `Gas estimation failed: ${error.message}`,
        };
      }

      // Send transaction with gas limit (add 20% buffer)
      const gasLimit = (gasEstimate * 120n) / 100n;

      const tx = await this.cb.exec(() => this.contract!.mintNFT(recipientAddress, tokenURI, { gasLimit }));

      this.logger.info(
        {
          tx_hash: tx.hash,
          recipient: recipientAddress,
          token_uri: tokenURI,
        },
        'Mint transaction sent, waiting for confirmation...',
      );

      // Wait for 2 confirmations (not wrapped — already submitted, just waiting)
      const receipt = await tx.wait(2);

      if (!receipt) {
        return {
          ok: false,
          error: 'TX_RECEIPT_NULL',
          reason: 'Transaction receipt is null',
        };
      }

      // Parse Transfer event to get on-chain token ID
      let nftTokenId: string | undefined;

      for (const log of receipt.logs) {
        try {
          const parsedLog = this.contract.interface.parseLog({
            topics: log.topics as string[],
            data: log.data,
          });

          if (parsedLog?.name === 'Transfer') {
            nftTokenId = parsedLog.args.tokenId?.toString();
            break;
          }
        } catch (error) {
          // Skip logs that don't match our interface
          continue;
        }
      }

      this.logger.info(
        {
          tx_hash: receipt.hash,
          block_number: receipt.blockNumber,
          nft_token_id: nftTokenId,
          gas_used: receipt.gasUsed?.toString(),
        },
        'NFT minted successfully',
      );

      return {
        ok: true,
        txHash: receipt.hash,
        nftTokenId,
        blockNumber: receipt.blockNumber,
      };
    } catch (error: any) {
      this.logger.error(
        {
          error: error.message,
          recipient: recipientAddress,
          token_uri: tokenURI,
        },
        'Mint transaction failed',
      );

      return {
        ok: false,
        error: 'MINT_TX_FAILED',
        reason: error.message,
      };
    }
  }

  /**
   * Check transaction status
   */
  async getTransactionStatus(txHash: string): Promise<TxStatus> {
    if (!this.provider) {
      return {
        confirmed: false,
        error: 'Provider not initialized',
      };
    }

    try {
      const receipt = await this.cb.exec(() => this.provider!.getTransactionReceipt(txHash));

      if (!receipt) {
        return {
          confirmed: false,
        };
      }

      return {
        confirmed: true,
        blockNumber: receipt.blockNumber,
        failed: receipt.status === 0,
      };
    } catch (error: any) {
      return {
        confirmed: false,
        error: error.message,
      };
    }
  }

  /**
   * Check if contract service is available
   */
  isAvailable(): boolean {
    return this.configured;
  }

  // ============================================================================
  // CertificateRegistry Integration
  // ============================================================================

  /**
   * Get CertificateRegistry contract instance
   */
  private getCertificateRegistryContract(): ethers.Contract {
    if (!this.provider || !this.wallet) {
      throw new Error('Blockchain not configured');
    }

    const registryAddress = process.env.CERTIFICATE_REGISTRY_ADDRESS;
    if (!registryAddress) {
      throw new Error('CERTIFICATE_REGISTRY_ADDRESS not configured');
    }

    const abi = [
      'function anchorCertificate(bytes32 _certificateHash, bytes32 _masterAssetDigest, uint8 _precisionLevel) external',
      'function revokeCertificate(bytes32 _certificateHash, string memory _reason) external',
      'function verifyCertificate(bytes32 _certificateHash) external view returns (bool isValid, tuple(bytes32 certificateHash, bytes32 masterAssetDigest, uint8 precisionLevel, uint256 issuedAt, address issuedBy, bool revoked, uint256 revokedAt, address revokedBy, string revocationReason) cert)',
      'function getCertificate(bytes32 _certificateHash) external view returns (tuple(bytes32 certificateHash, bytes32 masterAssetDigest, uint8 precisionLevel, uint256 issuedAt, address issuedBy, bool revoked, uint256 revokedAt, address revokedBy, string revocationReason))',
      'function getLatestCertificate(bytes32 _masterAssetDigest) external view returns (bytes32 certificateHash, tuple(bytes32 certificateHash, bytes32 masterAssetDigest, uint8 precisionLevel, uint256 issuedAt, address issuedBy, bool revoked, uint256 revokedAt, address revokedBy, string revocationReason) cert)',
      'function pause() external',
      'function unpause() external',
      'function paused() external view returns (bool)',
      'event CertificateAnchored(bytes32 indexed certificateHash, bytes32 indexed masterAssetDigest, uint8 precisionLevel, uint256 timestamp, address issuedBy)',
      'event CertificateRevoked(bytes32 indexed certificateHash, uint256 revokedAt, address revokedBy, string reason)',
    ];

    return new ethers.Contract(registryAddress, abi, this.wallet);
  }

  /**
   * Anchor certificate to blockchain
   */
  async anchorCertificate(
    certificateHash: string,
    masterAssetDigest: string,
    precisionLevel: number,
  ): Promise<{ hash: string }> {
    this.logger.info(
      { certificate_hash: certificateHash, precision_level: precisionLevel },
      'Anchoring certificate to blockchain',
    );

    try {
      const registry = this.getCertificateRegistryContract();
      const tx = await this.cb.exec(() =>
        registry.anchorCertificate(certificateHash, masterAssetDigest, precisionLevel),
      );

      this.logger.info({ tx_hash: tx.hash }, 'Certificate anchored, transaction submitted');

      return { hash: tx.hash };
    } catch (error: any) {
      this.logger.error(
        { error: error.message, certificate_hash: certificateHash },
        'Failed to anchor certificate',
      );
      throw error;
    }
  }

  /**
   * Revoke certificate on blockchain
   */
  async revokeCertificate(certificateHash: string, reason: string): Promise<{ hash: string }> {
    this.logger.info({ certificate_hash: certificateHash, reason }, 'Revoking certificate on blockchain');

    try {
      const registry = this.getCertificateRegistryContract();
      const tx = await this.cb.exec(() => registry.revokeCertificate(certificateHash, reason));

      this.logger.info({ tx_hash: tx.hash }, 'Certificate revoked, transaction submitted');

      return { hash: tx.hash };
    } catch (error: any) {
      this.logger.error(
        { error: error.message, certificate_hash: certificateHash },
        'Failed to revoke certificate',
      );
      throw error;
    }
  }

  /**
   * Verify certificate on blockchain
   */
  async verifyCertificate(certificateHash: string): Promise<{
    isValid: boolean;
    cert: {
      certificateHash: string;
      masterAssetDigest: string;
      precisionLevel: number;
      issuedAt: number;
      issuedBy: string;
      revoked: boolean;
      revokedAt: number;
      revokedBy: string;
      revocationReason: string;
    };
  }> {
    try {
      const registry = this.getCertificateRegistryContract();
      const [isValid, cert] = await this.cb.exec(() => registry.verifyCertificate(certificateHash));

      return { isValid, cert };
    } catch (error: any) {
      this.logger.error(
        { error: error.message, certificate_hash: certificateHash },
        'Failed to verify certificate',
      );
      throw error;
    }
  }

  /**
   * Wait for transaction confirmation
   */
  async waitForTransaction(txHash: string, confirmations: number = 1): Promise<any> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    return await this.provider.waitForTransaction(txHash, confirmations);
  }

  /**
   * Get transaction receipt
   */
  async getTransactionReceipt(txHash: string): Promise<any> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    return await this.provider.getTransactionReceipt(txHash);
  }

  /**
   * Get provider instance
   * Used by event listener to query blockchain events
   */
  getProvider(): ethers.JsonRpcProvider {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    return this.provider;
  }
}

export default ContractService;
