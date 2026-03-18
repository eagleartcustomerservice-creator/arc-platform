/**
 * Blockchain Service Types
 * Sprint 5: NFT minting on Polygon with IPFS metadata
 */

export interface NFTMetadata {
  name: string;
  description: string;
  image: string; // IPFS URI or HTTPS URL
  external_url?: string;
  attributes: Array<{ trait_type: string; value: string | number }>;
  properties?: Record<string, any>;
}

export interface MintStatus {
  queueId: string;
  tokenId: string;
  state: 'pending' | 'processing' | 'completed' | 'failed' | 'abandoned';
  ipfsUri?: string;
  txHash?: string;
  nftTokenId?: string;
  attempts: number;
  lastError?: string;
  createdAt: string;
  completedAt?: string;
  nextRetryAt?: string;
}

export interface EnqueueResult {
  ok: boolean;
  queueId?: string;
  error?: string;
  reason?: string;
}

export interface MintResult {
  ok: boolean;
  txHash?: string;
  nftTokenId?: string; // On-chain token ID from event
  blockNumber?: number;
  error?: string;
  reason?: string;
}

export interface IPFSResult {
  ok: boolean;
  ipfsUri?: string;
  error?: string;
  reason?: string;
}

export interface TxStatus {
  confirmed: boolean;
  blockNumber?: number;
  failed?: boolean;
  error?: string;
}
