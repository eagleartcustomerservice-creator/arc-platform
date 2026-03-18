# Blockchain Integration Guide (Sprint 5)

This document explains how to set up and use the blockchain NFT minting system in EFA-ARC.

## Overview

EFA-ARC implements **optional blockchain attestation** for tokens:
- NFTs are minted on Polygon (low gas fees)
- Metadata is stored on IPFS via Pinata
- Minting happens **asynchronously** in background job queue
- **Database is source of truth** - blockchain is enhancement layer
- System works perfectly with `BLOCKCHAIN_ENABLED=false`

## Architecture

```
Token Purchase → Settlement → Enqueue Mint Job
                                    ↓
                            Background Job Queue (2min interval)
                                    ↓
                        Metadata Build → IPFS Upload → Blockchain Mint
                                    ↓
                            Update Token Record
```

**Critical Principle**: Blockchain failures **NEVER** block checkout or token ownership transfer.

## Setup Instructions

### 1. Get Mumbai Testnet MATIC

1. Create MetaMask wallet
2. Get Mumbai testnet MATIC: https://faucet.polygon.technology/
3. Save private key securely

### 2. Get Pinata API Keys

1. Sign up at https://app.pinata.cloud/
2. Go to Developers → API Keys
3. Create new key with:
   - `pinFileToIPFS` permission
   - `pinJSONToIPFS` permission
4. Save API Key and Secret Key

### 3. Get Polygon Mumbai RPC

Free options:
- Alchemy: https://www.alchemy.com/ (recommended)
- Infura: https://www.infura.io/
- Public RPC: https://rpc-mumbai.maticvigil.com (may be rate limited)

### 4. Deploy Smart Contract

```bash
# Install dependencies (if not already done)
npm install

# Deploy to Mumbai testnet
npx hardhat run scripts/deploy.js --network mumbai

# Output will show contract address - save it!
# Example: 0x1234567890abcdef1234567890abcdef12345678
```

### 5. Verify Contract (Optional but Recommended)

```bash
# Replace with your contract address and deployer address
npx hardhat verify --network mumbai \
  0x1234567890abcdef1234567890abcdef12345678 \
  0xYourWalletAddress \
  0xYourWalletAddress
```

Verified contracts show up on Mumbai PolygonScan with source code.

### 6. Update Environment Variables

Add to `.env`:

```bash
# Blockchain Configuration
BLOCKCHAIN_ENABLED=true
BLOCKCHAIN_NETWORK=polygon-mumbai
POLYGON_RPC_URL=https://polygon-mumbai.g.alchemy.com/v2/YOUR_KEY
PLATFORM_WALLET_PRIVATE_KEY=0xYourPrivateKey
NFT_CONTRACT_ADDRESS=0xYourContractAddress

# IPFS Configuration
IPFS_PROVIDER=pinata
PINATA_API_KEY=your_api_key
PINATA_SECRET_KEY=your_secret_key
```

### 7. Run Database Migration

```bash
npm run build:app
node dist-app/db/migrate.js
```

This creates:
- `blockchain_mint_queue` table
- `blockchain_events` table
- Blockchain fields on `tokens` table
- Platform config entries

### 8. Start Server

```bash
npm run build:app
node dist-app/server.js
```

You should see in logs:
```
NFT minting queue started (runs every 2 minutes)
```

## Testing the Integration

### Step 1: Create a Token

```bash
POST /ops/tokens
Authorization: Bearer YOUR_TOKEN

{
  "master_id": "master-123",
  "edition_type": "open",
  "price_usd": 50.00,
  "tier": "OE-D"
}
```

### Step 2: Complete Marketplace Purchase

```bash
# Create cart
POST /marketplace/cart
{
  "session_id": "session-abc"
}

# Add token to cart
POST /marketplace/cart/:cart_id/items
{
  "token_id": "token-456",
  "item_type": "digital_edition"
}

# Checkout (creates Stripe payment intent)
POST /marketplace/checkout
{
  "cart_id": "cart-xyz",
  "email": "buyer@example.com"
}

# Complete payment (via Stripe webhook or manual)
# This triggers blockchain mint enqueue!
```

### Step 3: Check Mint Queue

```bash
GET /blockchain/status/:token_id
```

Response:
```json
{
  "ok": true,
  "data": {
    "enabled": true,
    "status": {
      "queueId": "queue-789",
      "tokenId": "token-456",
      "state": "pending",
      "attempts": 0,
      "createdAt": "2024-01-15T10:30:00Z"
    }
  }
}
```

### Step 4: Wait for Minting (2-5 minutes)

The background job will:
1. Build NFT metadata
2. Upload to IPFS
3. Mint on Polygon Mumbai
4. Update token record

Check again:
```bash
GET /blockchain/status/:token_id
```

Response when complete:
```json
{
  "ok": true,
  "data": {
    "enabled": true,
    "status": {
      "queueId": "queue-789",
      "tokenId": "token-456",
      "state": "completed",
      "ipfsUri": "ipfs://QmXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
      "txHash": "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
      "nftTokenId": "42",
      "attempts": 1,
      "createdAt": "2024-01-15T10:30:00Z",
      "completedAt": "2024-01-15T10:32:15Z"
    }
  }
}
```

### Step 5: Verify on OpenSea Testnet

Visit: `https://testnets.opensea.io/assets/mumbai/{contract_address}/{nft_token_id}`

You should see:
- NFT name, description, image
- Attributes (tier, edition type, certification level)
- Properties (master_id, token_id)

### Step 6: Verify on PolygonScan

Visit: `https://mumbai.polygonscan.com/tx/{tx_hash}`

You should see:
- Mint transaction details
- Gas used
- Transfer event (from 0x0 to owner address)

## API Endpoints

### Public Endpoints

#### GET /blockchain/status/:token_id
Check mint status for a token.

Response:
- `enabled: false` - Blockchain disabled globally
- `status: null` - Token not in queue
- `status: { state: 'pending' }` - Waiting for mint
- `status: { state: 'completed', txHash, nftTokenId }` - Minted successfully
- `status: { state: 'failed', lastError }` - Mint failed after retries

#### GET /blockchain/config
Get blockchain configuration (public, no auth required).

Returns:
```json
{
  "ok": true,
  "data": {
    "blockchain_enabled": true,
    "blockchain_network": "polygon-mumbai",
    "nft_contract_address": "0x...",
    "ipfs_provider": "pinata",
    "blockchain_mint_batch_size": 10,
    "blockchain_retry_backoff_minutes": 5
  }
}
```

### Admin Endpoints (TODO: Add auth check)

#### POST /blockchain/mint/:token_id
Manually trigger mint for a specific token (high priority).

Use case: Mint a token that wasn't purchased (e.g., airdrop, giveaway).

#### POST /blockchain/retry/:queue_id
Retry a failed mint.

Use case: Fix configuration issue (bad RPC, Pinata key), then retry.

#### GET /blockchain/queue/stats
View queue statistics.

Returns:
```json
{
  "ok": true,
  "data": {
    "by_state": [
      { "state": "pending", "count": 5, "avg_attempts": 0 },
      { "state": "completed", "count": 42, "avg_attempts": 1.2 },
      { "state": "failed", "count": 2, "avg_attempts": 5 }
    ],
    "ready_to_process": 3
  }
}
```

## Configuration

### Runtime Configuration (platform_config table)

These can be updated without deployment:

```sql
-- Enable/disable blockchain minting
UPDATE platform_config
SET config_value = 'true'
WHERE config_key = 'blockchain_enabled';

-- Change batch size (how many mints per 2min cycle)
UPDATE platform_config
SET config_value = '20'
WHERE config_key = 'blockchain_mint_batch_size';

-- Change retry backoff (minutes before first retry)
UPDATE platform_config
SET config_value = '10'
WHERE config_key = 'blockchain_retry_backoff_minutes';
```

### Retry Logic

Failed mints retry with exponential backoff:
- Attempt 1: Immediate
- Attempt 2: 5 minutes later (configurable)
- Attempt 3: 15 minutes later (3x backoff)
- Attempt 4: 45 minutes later (3x backoff)
- Attempt 5: 135 minutes later (3x backoff)
- After 5 attempts: Marked as `failed`

Admin can manually retry with `POST /blockchain/retry/:queue_id`.

## Troubleshooting

### Issue: "Blockchain minting disabled"

**Cause**: `blockchain_enabled` in platform_config is `false`

**Solution**:
```sql
UPDATE platform_config
SET config_value = 'true'
WHERE config_key = 'blockchain_enabled';
```

Or set environment variable:
```bash
BLOCKCHAIN_ENABLED=true
```

### Issue: Mint stuck in "pending" state

**Check logs**:
```bash
# Look for mint queue errors
tail -f logs/app.log | grep "mint"
```

**Common causes**:
1. **No Mumbai MATIC**: Get testnet MATIC from faucet
2. **Bad RPC URL**: Try different RPC provider
3. **Pinata quota exceeded**: Check Pinata dashboard
4. **Private key wrong**: Verify in .env

**Manual retry**:
```bash
POST /blockchain/retry/:queue_id
```

### Issue: Gas estimation failed

**Cause**: RPC provider issue or contract not deployed

**Solution**:
1. Verify contract exists: `https://mumbai.polygonscan.com/address/{contract_address}`
2. Try different RPC URL
3. Check wallet has MATIC: `https://mumbai.polygonscan.com/address/{wallet_address}`

### Issue: IPFS upload timeout

**Cause**: Pinata API slow or rate limited

**Solution**:
1. Check Pinata status: https://status.pinata.cloud/
2. Verify API keys work: Test authentication in Pinata dashboard
3. Increase timeout (code modification needed)

### Issue: Metadata not showing on OpenSea

**Cause**: OpenSea hasn't indexed yet, or IPFS gateway down

**Solution**:
1. Wait 5-10 minutes for OpenSea to index
2. Force refresh: Click "Refresh metadata" button on OpenSea
3. Test IPFS URI directly: `https://ipfs.io/ipfs/QmXXX...`
4. Try different gateway: `https://gateway.pinata.cloud/ipfs/QmXXX...`

## Mainnet Deployment

When ready for production:

### 1. Deploy to Polygon Mainnet

```bash
# Get mainnet MATIC (buy on exchange, bridge from Ethereum)

# Deploy contract
npx hardhat run scripts/deploy.js --network polygon

# Verify contract
npx hardhat verify --network polygon \
  {contract_address} {deployer_address} {deployer_address}
```

### 2. Update Environment

```bash
BLOCKCHAIN_NETWORK=polygon
POLYGON_RPC_URL=https://polygon-mainnet.g.alchemy.com/v2/YOUR_KEY
NFT_CONTRACT_ADDRESS=0xYourMainnetContractAddress
```

### 3. Test with Real Purchase

1. Start with `BLOCKCHAIN_ENABLED=false`
2. Process 10-20 real purchases
3. Verify marketplace works perfectly
4. Enable blockchain: `UPDATE platform_config SET config_value = 'true' WHERE config_key = 'blockchain_enabled'`
5. Monitor queue for 24 hours
6. Check gas costs: Should be $0.01-0.05 per mint on Polygon

### 4. Monitor Costs

Check daily gas spend:
```sql
SELECT
  DATE(blockchain_minted_at) as date,
  COUNT(*) as mints,
  AVG(CAST(json_extract(event_data, '$.gasUsed') AS REAL)) as avg_gas
FROM tokens
WHERE blockchain_minted_at IS NOT NULL
GROUP BY DATE(blockchain_minted_at)
ORDER BY date DESC;
```

## Security Best Practices

1. **Never commit private keys**: Use .env, never hardcode
2. **Rotate keys regularly**: Change platform wallet every 6 months
3. **Use separate wallets**: Different keys for testnet vs mainnet
4. **Monitor gas prices**: Alert if gas > $0.10 per mint
5. **Backup private key**: Store securely offline
6. **Limit wallet balance**: Only keep enough MATIC for 100-200 mints
7. **Contract ownership**: Consider multi-sig for mainnet contract

## Cost Estimation

### Polygon Mumbai (Testnet)
- **Gas**: Free (testnet MATIC from faucet)
- **IPFS**: Free tier on Pinata (1GB storage, 100 requests/month)

### Polygon Mainnet (Production)
- **Gas per mint**: $0.01-0.05 USD (depends on network congestion)
- **IPFS (Pinata)**:
  - Free tier: 1GB storage, 100 uploads/month
  - Paid tier: $20/month for 100GB, unlimited uploads
- **Example monthly cost**: 1000 mints = $10-50 gas + $20 IPFS = **$30-70/month**

Compare to Ethereum mainnet: $50-200 **per mint** (1000x more expensive!)

## Additional Resources

- [Hardhat Documentation](https://hardhat.org/getting-started/)
- [OpenZeppelin ERC-721](https://docs.openzeppelin.com/contracts/4.x/erc721)
- [Polygon Documentation](https://docs.polygon.technology/)
- [Pinata IPFS Docs](https://docs.pinata.cloud/)
- [OpenSea Metadata Standards](https://docs.opensea.io/docs/metadata-standards)
- [EIP-2981 Royalty Standard](https://eips.ethereum.org/EIPS/eip-2981)
