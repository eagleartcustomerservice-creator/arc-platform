import type { NFTMetadata, IPFSResult } from './types.js';

/**
 * IPFSService
 *
 * Uploads NFT metadata to IPFS via Pinata
 */

export class IPFSService {
  private logger: any;
  private apiKey: string | null;
  private secretKey: string | null;
  private configured: boolean;

  constructor(logger?: any) {
    this.logger = logger || console;
    this.apiKey = process.env.PINATA_API_KEY || null;
    this.secretKey = process.env.PINATA_SECRET_KEY || null;
    this.configured = false;

    if (!this.apiKey || !this.secretKey) {
      this.logger.warn('Pinata API keys not configured - IPFS uploads will fail');
      return;
    }

    this.configured = true;
  }

  private getPinataHeaders(): Record<string, string> {
    return {
      pinata_api_key: this.apiKey || '',
      pinata_secret_api_key: this.secretKey || '',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  private async callPinata(url: string, init: RequestInit = {}): Promise<any> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);

    try {
      const response = await fetch(url, {
        ...init,
        headers: {
          ...this.getPinataHeaders(),
          ...(init.headers || {}),
        },
        signal: controller.signal,
      });

      const payload: any = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = payload?.error?.reason || payload?.error || payload?.message || response.statusText;
        throw new Error(message);
      }
      return payload;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async testAuthentication(): Promise<void> {
    await this.callPinata('https://api.pinata.cloud/data/testAuthentication', {
      method: 'GET',
    });
  }

  /**
   * Pin JSON metadata to IPFS
   * Returns ipfs:// URI
   */
  async pinJSON(metadata: NFTMetadata): Promise<IPFSResult> {
    if (!this.configured) {
      return {
        ok: false,
        error: 'IPFS_NOT_CONFIGURED',
        reason: 'Pinata API keys not configured',
      };
    }

    try {
      try {
        await this.testAuthentication();
      } catch (error: any) {
        return {
          ok: false,
          error: 'IPFS_AUTH_FAILED',
          reason: `Pinata authentication failed: ${error.message}`,
        };
      }

      // Pin JSON with metadata
      const payload = {
        ...metadata,
        pinataMetadata: {
          name: metadata.name,
          keyvalues: {
            type: 'nft-metadata',
            token_id: metadata.properties?.token_id || 'unknown',
          },
        },
      };
      const result = await this.callPinata('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const ipfsUri = `ipfs://${result.IpfsHash}`;

      this.logger.info(
        {
          ipfs_hash: result.IpfsHash,
          ipfs_uri: ipfsUri,
          metadata_name: metadata.name,
        },
        'Metadata pinned to IPFS',
      );

      return {
        ok: true,
        ipfsUri,
      };
    } catch (error: any) {
      this.logger.error(
        {
          error: error.message,
          metadata_name: metadata.name,
        },
        'Failed to pin metadata to IPFS',
      );

      return {
        ok: false,
        error: 'IPFS_UPLOAD_FAILED',
        reason: error.message,
      };
    }
  }

  /**
   * Check if IPFS is configured and working
   */
  async isAvailable(): Promise<boolean> {
    if (!this.configured) {
      return false;
    }

    try {
      await this.testAuthentication();
      return true;
    } catch (error) {
      return false;
    }
  }
}

export default IPFSService;
