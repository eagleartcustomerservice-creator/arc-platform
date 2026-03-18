# Blockchain System Architecture

## Overview

Phase 5 implements **production-grade blockchain integration** with:
- Multi-network support (testnet + mainnet)
- Idempotent minting (never mint twice)
- Reorg safety with confirmation depth
- Comprehensive monitoring
- Commerce-first design (minting outages don't block sales)

---

## Architecture Principles

### 1. Commerce-First

**Core Principle:** Blockchain operations are **asynchronous** and **optional**.

```
Customer Purchase Flow:
1. Customer buys artwork
2. Payment processed ✅
3. Order confirmed ✅
4. Print job queued ✅
5. NFT mint queued (async) ⏳

If blockchain is down:
- Customer still gets their order
- Mint happens when blockchain recovers
- No customer-facing errors
```

### 2. Idempotency

**Never mint twice for the same entitlement:**

```typescript
// Idempotency key: order_item_id + chain_id
const mintKey = `${orderItemId}_${chainId}`;

// Check if already minted
const existing = db.prepare(`
  SELECT * FROM nft_mints WHERE mint_key = ?
`).get(mintKey);

if (existing) {
  return existing.token_id; // Already minted
}

// Proceed with mint...
```

### 3. Reorg Safety

**Confirmation depth policies:**

```typescript
const CONFIRMATION_DEPTHS = {
  polygon: 128,      // ~4 minutes
  ethereum: 12,      // ~3 minutes
  polygon_mumbai: 6  // Testnet
};

// Wait for N confirmations before marking as finalized
const currentBlock = await provider.getBlockNumber();
const txBlock = receipt.blockNumber;
const confirmations = currentBlock - txBlock;

if (confirmations >= CONFIRMATION_DEPTHS[network]) {
  // Mark as finalized
  updateMintStatus(mintId, 'finalized');
}
```

### 4. Monitoring

**Track everything that can go wrong:**

- Stuck transactions (pending >30 min)
- Underpriced gas
- Nonce drift
- RPC outages
- Contract deployment failures
- Reorg detection

---

## Multi-Network Configuration

### Network Registry

```typescript
interface NetworkConfig {
  chain_id: number;
  name: string;
  rpc_urls: string[];           // Fallback RPCs
  explorer_url: string;
  native_currency: string;
  confirmation_depth: number;
  gas_limit: number;
  max_gas_price_gwei: number;   // Safety limit
  enabled: boolean;
  is_testnet: boolean;
}

const NETWORKS: Record<string, NetworkConfig> = {
  polygon: {
    chain_id: 137,
    name: 'Polygon',
    rpc_urls: [
      'https://polygon-rpc.com',
      'https://rpc-mainnet.matic.network',
      'https://polygon-mainnet.g.alchemy.com/v2/KEY'
    ],
    explorer_url: 'https://polygonscan.com',
    native_currency: 'MATIC',
    confirmation_depth: 128,
    gas_limit: 500000,
    max_gas_price_gwei: 1000,
    enabled: true,
    is_testnet: false
  },
  polygon_mumbai: {
    chain_id: 80001,
    name: 'Polygon Mumbai',
    rpc_urls: [
      'https://rpc-mumbai.matic.today',
      'https://polygon-mumbai.g.alchemy.com/v2/KEY'
    ],
    explorer_url: 'https://mumbai.polygonscan.com',
    native_currency: 'MATIC',
    confirmation_depth: 6,
    gas_limit: 500000,
    max_gas_price_gwei: 100,
    enabled: true,
    is_testnet: true
  },
  ethereum: {
    chain_id: 1,
    name: 'Ethereum',
    rpc_urls: [
      'https://eth.llamarpc.com',
      'https://eth-mainnet.g.alchemy.com/v2/KEY'
    ],
    explorer_url: 'https://etherscan.io',
    native_currency: 'ETH',
    confirmation_depth: 12,
    gas_limit: 500000,
    max_gas_price_gwei: 200,
    enabled: false,  // Expensive, disabled by default
    is_testnet: false
  }
};
```

### RPC Fallback

```typescript
class RpcProvider {
  private rpcUrls: string[];
  private currentIndex = 0;

  async request(method: string, params: any[]): Promise<any> {
    for (let i = 0; i < this.rpcUrls.length; i++) {
      const rpcUrl = this.rpcUrls[this.currentIndex];

      try {
        const response = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            method,
            params,
            id: Date.now()
          })
        });

        const data = await response.json();

        if (data.error) {
          throw new Error(data.error.message);
        }

        return data.result;

      } catch (err) {
        logger.warn({
          rpc_url: rpcUrl,
          error: err.message
        }, 'RPC request failed, trying next');

        // Try next RPC
        this.currentIndex = (this.currentIndex + 1) % this.rpcUrls.length;

        if (i === this.rpcUrls.length - 1) {
          // All RPCs failed
          throw new Error('All RPC endpoints failed');
        }
      }
    }
  }
}
```

---

## Database Schema

### NFT Mints Table

```sql
CREATE TABLE IF NOT EXISTS nft_mints (
  mint_id TEXT PRIMARY KEY,
  mint_key TEXT NOT NULL UNIQUE,  -- order_item_id + chain_id (idempotency)

  -- References
  order_item_id TEXT NOT NULL,
  master_id TEXT NOT NULL,
  owner_wallet_address TEXT NOT NULL,

  -- Network
  chain_id INTEGER NOT NULL,
  network_name TEXT NOT NULL,
  contract_address TEXT NOT NULL,

  -- Transaction
  tx_hash TEXT,
  nonce INTEGER,
  gas_price_gwei REAL,
  gas_limit INTEGER,
  gas_used INTEGER,

  -- Result
  token_id TEXT,
  block_number INTEGER,
  block_hash TEXT,
  confirmations INTEGER DEFAULT 0,

  -- Status workflow
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending',        -- Queued, not yet sent
    'submitted',      -- Transaction sent to network
    'confirmed',      -- Mined in block
    'finalized',      -- Reached confirmation depth
    'failed',         -- Transaction failed
    'stuck',          -- Pending too long
    'replaced'        -- Replaced by speed-up tx
  )),

  -- Metadata
  metadata_uri TEXT,
  metadata_json TEXT,

  -- Timestamps
  queued_at TEXT NOT NULL DEFAULT (datetime('now')),
  submitted_at TEXT,
  confirmed_at TEXT,
  finalized_at TEXT,
  failed_at TEXT,

  -- Error handling
  error_message TEXT,
  retry_count INTEGER DEFAULT 0,
  last_retry_at TEXT,

  FOREIGN KEY (order_item_id) REFERENCES order_items(order_item_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX idx_nft_mint_status ON nft_mints(status);
CREATE INDEX idx_nft_mint_order_item ON nft_mints(order_item_id);
CREATE INDEX idx_nft_mint_tx_hash ON nft_mints(tx_hash);
CREATE INDEX idx_nft_mint_queued ON nft_mints(queued_at);
```

### Contract Deployments Table

```sql
CREATE TABLE IF NOT EXISTS contract_deployments (
  deployment_id TEXT PRIMARY KEY,
  chain_id INTEGER NOT NULL,
  network_name TEXT NOT NULL,
  contract_type TEXT NOT NULL,  -- 'ARC721', 'Marketplace', etc.
  contract_address TEXT NOT NULL,
  deployer_address TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  block_number INTEGER NOT NULL,
  deployed_at TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  verification_url TEXT,
  abi_json TEXT NOT NULL,
  bytecode_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,

  UNIQUE(chain_id, contract_type, contract_address)
);

CREATE INDEX idx_contract_chain ON contract_deployments(chain_id);
CREATE INDEX idx_contract_active ON contract_deployments(active);
```

### Blockchain Reconciliation Table

```sql
CREATE TABLE IF NOT EXISTS blockchain_reconciliations (
  reconciliation_id TEXT PRIMARY KEY,
  chain_id INTEGER NOT NULL,
  reconciliation_date TEXT NOT NULL,

  -- Counts
  db_mints_finalized INTEGER NOT NULL,
  chain_tokens_minted INTEGER NOT NULL,
  variance INTEGER NOT NULL,

  -- Status
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('matched', 'variance', 'investigating', 'resolved')),
  notes TEXT,

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  resolved_by TEXT,

  UNIQUE(chain_id, reconciliation_date)
);
```

---

## Mint Queue System

### Queue Processing

```typescript
class MintQueue {
  private processing = false;

  async enqueueMint(
    orderItemId: string,
    masterId: string,
    ownerAddress: string,
    chainId: number
  ): Promise<string> {
    const mintKey = `${orderItemId}_${chainId}`;

    // Check idempotency
    const existing: any = db.prepare(`
      SELECT mint_id FROM nft_mints WHERE mint_key = ?
    `).get(mintKey);

    if (existing) {
      logger.info({ mint_id: existing.mint_id }, 'Mint already queued');
      return existing.mint_id;
    }

    // Get metadata
    const asset: any = db.prepare(`
      SELECT * FROM master_assets WHERE master_id = ?
    `).get(masterId);

    const metadata = {
      name: asset.title,
      description: asset.description,
      image: asset.image_url,
      attributes: [
        { trait_type: 'Artist', value: asset.creator_name },
        { trait_type: 'Medium', value: asset.medium },
        { trait_type: 'Year', value: asset.year_created }
      ]
    };

    // Upload metadata to IPFS
    const metadataUri = await this.uploadMetadata(metadata);

    // Create mint record
    const mintId = randomUUID();

    db.prepare(`
      INSERT INTO nft_mints (
        mint_id, mint_key, order_item_id, master_id,
        owner_wallet_address, chain_id, network_name,
        contract_address, metadata_uri, metadata_json,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      mintId,
      mintKey,
      orderItemId,
      masterId,
      ownerAddress,
      chainId,
      this.getNetworkName(chainId),
      this.getContractAddress(chainId),
      metadataUri,
      JSON.stringify(metadata)
    );

    logger.info({
      mint_id: mintId,
      order_item_id: orderItemId,
      chain_id: chainId
    }, 'Mint queued');

    // Trigger processing (async)
    this.processQueue().catch(err => {
      logger.error({ error: err.message }, 'Queue processing error');
    });

    return mintId;
  }

  async processQueue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      // Get pending mints
      const pending: any[] = db.prepare(`
        SELECT * FROM nft_mints
        WHERE status = 'pending'
        ORDER BY queued_at ASC
        LIMIT 10
      `).all();

      for (const mint of pending) {
        try {
          await this.processMint(mint);
        } catch (err: any) {
          logger.error({
            error: err.message,
            mint_id: mint.mint_id
          }, 'Mint processing failed');

          // Update retry count
          db.prepare(`
            UPDATE nft_mints
            SET retry_count = retry_count + 1,
                last_retry_at = datetime('now'),
                error_message = ?
            WHERE mint_id = ?
          `).run(err.message, mint.mint_id);

          // Mark as failed if too many retries
          if (mint.retry_count >= 5) {
            db.prepare(`
              UPDATE nft_mints
              SET status = 'failed',
                  failed_at = datetime('now')
              WHERE mint_id = ?
            `).run(mint.mint_id);
          }
        }
      }
    } finally {
      this.processing = false;
    }
  }

  async processMint(mint: any): Promise<void> {
    const network = NETWORKS[mint.network_name];

    if (!network || !network.enabled) {
      throw new Error(`Network ${mint.network_name} not enabled`);
    }

    // Get provider
    const provider = new ethers.JsonRpcProvider(network.rpc_urls[0]);
    const wallet = new ethers.Wallet(process.env.PLATFORM_WALLET_PRIVATE_KEY!, provider);

    // Get contract
    const contract = new ethers.Contract(
      mint.contract_address,
      ARC721_ABI,
      wallet
    );

    // Estimate gas
    const gasEstimate = await contract.mintTo.estimateGas(
      mint.owner_wallet_address,
      mint.metadata_uri
    );

    const gasLimit = Math.ceil(gasEstimate * 1.2); // 20% buffer

    // Get current gas price
    const feeData = await provider.getFeeData();
    const gasPrice = feeData.gasPrice;

    // Safety check
    const gasPriceGwei = Number(ethers.formatUnits(gasPrice!, 'gwei'));
    if (gasPriceGwei > network.max_gas_price_gwei) {
      throw new Error(`Gas price too high: ${gasPriceGwei} gwei`);
    }

    // Send transaction
    const tx = await contract.mintTo(
      mint.owner_wallet_address,
      mint.metadata_uri,
      { gasLimit, gasPrice }
    );

    // Update status
    db.prepare(`
      UPDATE nft_mints
      SET status = 'submitted',
          tx_hash = ?,
          nonce = ?,
          gas_price_gwei = ?,
          gas_limit = ?,
          submitted_at = datetime('now')
      WHERE mint_id = ?
    `).run(
      tx.hash,
      tx.nonce,
      gasPriceGwei,
      gasLimit,
      mint.mint_id
    );

    logger.info({
      mint_id: mint.mint_id,
      tx_hash: tx.hash,
      nonce: tx.nonce
    }, 'Transaction submitted');

    // Wait for receipt (async)
    this.waitForConfirmation(mint.mint_id, tx.hash, network).catch(err => {
      logger.error({ error: err.message, mint_id: mint.mint_id }, 'Confirmation failed');
    });
  }

  async waitForConfirmation(
    mintId: string,
    txHash: string,
    network: NetworkConfig
  ): Promise<void> {
    const provider = new ethers.JsonRpcProvider(network.rpc_urls[0]);

    // Wait for transaction receipt
    const receipt = await provider.waitForTransaction(txHash, 1);

    if (!receipt) {
      throw new Error('Transaction receipt not found');
    }

    if (receipt.status === 0) {
      // Transaction failed
      db.prepare(`
        UPDATE nft_mints
        SET status = 'failed',
            failed_at = datetime('now'),
            error_message = 'Transaction reverted'
        WHERE mint_id = ?
      `).run(mintId);

      logger.error({ mint_id: mintId, tx_hash: txHash }, 'Transaction reverted');
      return;
    }

    // Parse logs to get token ID
    const contract = new ethers.Contract(
      receipt.to!,
      ARC721_ABI,
      provider
    );

    const transferEvent = receipt.logs
      .map(log => {
        try {
          return contract.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find(event => event?.name === 'Transfer');

    const tokenId = transferEvent?.args.tokenId.toString();

    // Update status
    db.prepare(`
      UPDATE nft_mints
      SET status = 'confirmed',
          token_id = ?,
          block_number = ?,
          block_hash = ?,
          gas_used = ?,
          confirmations = 1,
          confirmed_at = datetime('now')
      WHERE mint_id = ?
    `).run(
      tokenId,
      receipt.blockNumber,
      receipt.blockHash,
      receipt.gasUsed.toString(),
      mintId
    );

    logger.info({
      mint_id: mintId,
      token_id: tokenId,
      block_number: receipt.blockNumber
    }, 'Mint confirmed');

    // Check confirmations (async)
    this.checkConfirmations(mintId, network).catch(err => {
      logger.error({ error: err.message }, 'Confirmation check failed');
    });
  }

  async checkConfirmations(
    mintId: string,
    network: NetworkConfig
  ): Promise<void> {
    const provider = new ethers.JsonRpcProvider(network.rpc_urls[0]);

    while (true) {
      await new Promise(resolve => setTimeout(resolve, 30000)); // Check every 30s

      const mint: any = db.prepare(`
        SELECT * FROM nft_mints WHERE mint_id = ?
      `).get(mintId);

      if (mint.status !== 'confirmed') break;

      const currentBlock = await provider.getBlockNumber();
      const confirmations = currentBlock - mint.block_number;

      db.prepare(`
        UPDATE nft_mints SET confirmations = ? WHERE mint_id = ?
      `).run(confirmations, mintId);

      if (confirmations >= network.confirmation_depth) {
        db.prepare(`
          UPDATE nft_mints
          SET status = 'finalized',
              finalized_at = datetime('now')
          WHERE mint_id = ?
        `).run(mintId);

        logger.info({
          mint_id: mintId,
          confirmations
        }, 'Mint finalized');

        break;
      }
    }
  }
}
```

---

## Monitoring

### Stuck Transaction Detection

```typescript
// Run every 10 minutes
cron.schedule('*/10 * * * *', async () => {
  const stuck: any[] = db.prepare(`
    SELECT * FROM nft_mints
    WHERE status = 'submitted'
      AND submitted_at < datetime('now', '-30 minutes')
  `).all();

  for (const mint of stuck) {
    logger.warn({
      mint_id: mint.mint_id,
      tx_hash: mint.tx_hash,
      submitted_at: mint.submitted_at
    }, 'Stuck transaction detected');

    // Mark as stuck
    db.prepare(`
      UPDATE nft_mints SET status = 'stuck' WHERE mint_id = ?
    `).run(mint.mint_id);

    // TODO: Speed up transaction with higher gas
    // TODO: Alert admin
  }
});
```

### Nonce Drift Detection

```typescript
async checkNonceDrift(): Promise<void> {
  const provider = new ethers.JsonRpcProvider(network.rpc_urls[0]);
  const wallet = new ethers.Wallet(process.env.PLATFORM_WALLET_PRIVATE_KEY!, provider);

  const onChainNonce = await wallet.getNonce();

  const maxDbNonce: any = db.prepare(`
    SELECT MAX(nonce) as max_nonce FROM nft_mints
    WHERE chain_id = ? AND status IN ('submitted', 'confirmed')
  `).get(chainId);

  const dbNonce = maxDbNonce.max_nonce || 0;

  if (onChainNonce !== dbNonce + 1) {
    logger.error({
      chain_nonce: onChainNonce,
      db_nonce: dbNonce,
      drift: onChainNonce - dbNonce
    }, 'Nonce drift detected');

    // TODO: Alert admin, may need manual intervention
  }
}
```

---

## Acceptance Criteria

### ✅ "Minting outages do not impact commerce"

**Implementation:**
- Minting is fully asynchronous
- Customer completes purchase without waiting for blockchain
- Mint queue processes in background
- Failed mints retry automatically
- Commerce database is source of truth

### ✅ "On-chain state and DB state converge via reconciliation"

**Implementation:**
```typescript
async reconcile(chainId: number, date: string): Promise<void> {
  // Count finalized mints in DB
  const dbCount: any = db.prepare(`
    SELECT COUNT(*) as count FROM nft_mints
    WHERE chain_id = ?
      AND status = 'finalized'
      AND DATE(finalized_at) = ?
  `).get(chainId, date);

  // Query on-chain total supply
  const contract = new ethers.Contract(contractAddress, ARC721_ABI, provider);
  const totalSupply = await contract.totalSupply();

  const variance = totalSupply - dbCount.count;

  // Create reconciliation record
  db.prepare(`
    INSERT INTO blockchain_reconciliations (
      reconciliation_id, chain_id, reconciliation_date,
      db_mints_finalized, chain_tokens_minted, variance, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    chainId,
    date,
    dbCount.count,
    totalSupply,
    variance,
    variance === 0 ? 'matched' : 'variance'
  );
}
```

---

## Next: Implementation

See Phase 5 services and routes for full implementation.
