# Digital Token Pricing System

**Complete Implementation: Migration 035 + DigitalTokenPricingService + API Routes**

## Overview

The Digital Token Pricing System creates a parallel value track to the physical print network, applying the same six-layer pricing model to blockchain-based digital assets (NFTs, digital editions). This dual-track architecture ensures that physical and digital offerings cross-reinforce each other instead of competing.

## Architecture

### Dual-Track Value System

```
Physical Track                    Digital Track
──────────────                    ─────────────
Print COGS                    →   Digital COGS
  (Paper + Ink + Labor)             (Minting + Storage + Archive)
         ↓                                  ↓
Network Price (2.5×)          →   Network Price (2.5×)
         ↓                                  ↓
Gallery Multiplier            →   Gallery Multiplier
  (OE: 3×, LE: 4×, ME: 6×)          (OE: 3×, LE: 4×, ME: 6×)
         ↓                                  ↓
Scarcity Adjustment           →   Scarcity Adjustment
  (1.0-3.0× based on supply)        (1.0-3.0× based on supply)
         ↓                                  ↓
Utility Premium               →   Utility Premium
  (OE: 1.0×, LE: 1.1×, ME: 1.3×)    (OE: 1.0×, LE: 1.1×, ME: 1.3×)
         ↓                                  ↓
Demand Escalation             →   Demand Escalation
  (0% to +100% based on sales)      (0% to +100% based on sales)
         ↓                                  ↓
Current Market Price          →   Current Market Price
```

## Database Schema (Migration 035)

### Digital Token Tiers

```sql
CREATE TABLE digital_token_tiers (
  tier_id TEXT PRIMARY KEY,
  tier_code TEXT NOT NULL UNIQUE,        -- D1, D2, D3
  tier_name TEXT NOT NULL,
  cost_multiplier REAL NOT NULL,         -- 1.0, 1.25, 1.5

  -- Base costs in cents
  base_mint_cost_cents INTEGER,          -- Blockchain gas + transaction
  metadata_storage_cents INTEGER,        -- IPFS/Arweave storage
  archive_redundancy_cents INTEGER,      -- Multi-region backup
  overhead_rate REAL DEFAULT 0.20,       -- 20% overhead

  -- Network configuration
  network_markup REAL DEFAULT 2.5,       -- 2.5× markup (same as physical)
  blockchain_network TEXT,               -- Polygon, Ethereum L2, Ethereum
  metadata_standard TEXT,                -- ERC-721, ERC-1155
  storage_provider TEXT                  -- IPFS, Arweave
);
```

### Digital Token Pricing

```sql
CREATE TABLE digital_token_pricing (
  pricing_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  edition_class_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,

  -- Digital COGS breakdown
  mint_cost_cents INTEGER NOT NULL,
  storage_cost_cents INTEGER NOT NULL,
  archive_cost_cents INTEGER NOT NULL,
  overhead_cost_cents INTEGER NOT NULL,
  total_digital_cogs_cents INTEGER NOT NULL,

  -- Six-layer pricing
  network_price_cents INTEGER NOT NULL,
  gallery_multiplier REAL NOT NULL,
  base_gallery_price_cents INTEGER NOT NULL,
  scarcity_multiplier REAL DEFAULT 1.0,
  scarcity_adjusted_price_cents INTEGER NOT NULL,
  utility_multiplier REAL DEFAULT 1.0,
  utility_depth_score INTEGER DEFAULT 0,
  utility_adjusted_price_cents INTEGER NOT NULL,
  current_price_cents INTEGER NOT NULL,
  demand_index REAL DEFAULT 0.0,

  -- Edition tracking
  edition_cap INTEGER,
  tokens_minted INTEGER DEFAULT 0,
  tokens_sold INTEGER DEFAULT 0,

  -- Revenue tracking
  total_revenue_cents INTEGER DEFAULT 0,
  artist_payout_cents INTEGER DEFAULT 0,
  platform_fee_cents INTEGER DEFAULT 0
);
```

### Digital Token Sales

```sql
CREATE TABLE digital_token_sales (
  sale_id TEXT PRIMARY KEY,
  pricing_id TEXT NOT NULL,
  token_id TEXT NOT NULL,              -- Blockchain token ID
  token_number INTEGER,                -- Edition number (1 of 100)

  -- Sale details
  sale_price_cents INTEGER NOT NULL,
  digital_cogs_cents INTEGER NOT NULL,
  network_price_cents INTEGER NOT NULL,

  -- Revenue breakdown
  gross_revenue_cents INTEGER NOT NULL,
  artist_payout_cents INTEGER NOT NULL,    -- 70%
  platform_fee_cents INTEGER NOT NULL,     -- 30%

  -- Blockchain details
  transaction_hash TEXT,
  blockchain_network TEXT,
  wallet_address TEXT,

  -- Timestamps
  minted_at TEXT,
  sold_at TEXT NOT NULL
);
```

## Digital Token Tiers

### D1 - Standard Digital

- **Network**: Polygon (low-gas)
- **Mint Cost**: $8.00 base
- **Storage**: IPFS standard
- **Cost Multiplier**: 1.0×
- **Total COGS**: ~$13.80
- **Use Case**: High-volume, accessible digital editions

### D2 - Premium Digital

- **Network**: Ethereum L2 (optimized)
- **Mint Cost**: $10.00 base
- **Storage**: IPFS + Arweave hybrid
- **Cost Multiplier**: 1.25×
- **Total COGS**: ~$22.50
- **Use Case**: Balanced price/quality for established artists

### D3 - Elite Digital

- **Network**: Ethereum mainnet
- **Mint Cost**: $12.00 base
- **Storage**: Arweave permanent
- **Cost Multiplier**: 1.5×
- **Total COGS**: ~$34.20
- **Use Case**: Premium, permanent archival for master editions

## Six-Layer Pricing Model

### Example: D2 Tier Pricing Calculation

```
Edition: Limited Edition (LE)
Tier: D2 (Premium Digital)
Edition Cap: 100 tokens

Layer 1: Digital COGS
  Mint Cost:        $12.50  (1000¢ × 1.25)
  Storage Cost:     $ 3.75  (300¢ × 1.25)
  Archive Cost:     $ 2.50  (200¢ × 1.25)
  Overhead (20%):   $ 3.75
  ──────────────────────────
  Total COGS:       $22.50

Layer 2: Network Price (2.5× COGS)
  $22.50 × 2.5 = $56.25

Layer 3: Gallery Base Price (4× for LE)
  $56.25 × 4.0 = $225.00

Layer 4: Scarcity-Adjusted (1.0× initially)
  $225.00 × 1.0 = $225.00

Layer 5: Utility-Adjusted (1.1× for LE)
  $225.00 × 1.1 = $247.50

Layer 6: Current Market Price (demand escalation)
  Initial: $247.50 (0% escalation)
  After 10 sales: $259.88 (+5%)
  After 25 sales: $272.25 (+10%)
  After 50 sales: $297.00 (+20%)
  After 100 sales: $334.13 (+35%)
  After 250 sales: $396.00 (+60%)
  After 500 sales: $495.00 (+100%)
```

## API Endpoints

### Calculate Digital Token Pricing

```http
POST /ops/digital/pricing/calculate
Content-Type: application/json

{
  "master_id": "master_abc123",
  "edition_code": "LE",
  "tier_code": "D2",
  "edition_cap": 100,
  "tokens_sold": 0
}
```

Response:
```json
{
  "success": true,
  "data": {
    "master_id": "master_abc123",
    "edition_code": "LE",
    "tier_code": "D2",
    "total_digital_cogs_cents": 2250,
    "network_price_cents": 5625,
    "gallery_multiplier": 4.0,
    "base_gallery_price_cents": 22500,
    "scarcity_multiplier": 1.0,
    "scarcity_adjusted_price_cents": 22500,
    "utility_multiplier": 1.1,
    "utility_depth_score": 55,
    "utility_adjusted_price_cents": 24750,
    "current_price_cents": 24750,
    "demand_index": 0.0,
    "tokens_sold": 0,
    "gross_margin_cents": 22500,
    "gross_margin_pct": 90.91,
    "current_price_usd": 247.50
  }
}
```

### Create Digital Token Pricing

```http
POST /ops/digital/pricing/create
Content-Type: application/json

{
  "master_id": "master_abc123",
  "edition_code": "LE",
  "tier_code": "D2",
  "edition_cap": 100
}
```

Response:
```json
{
  "success": true,
  "data": {
    "pricing_id": "dtp_xyz789",
    "pricing": { /* full pricing details */ }
  }
}
```

### Get Unified Marketplace Catalog

```http
GET /ops/digital/catalog
```

Response:
```json
{
  "success": true,
  "count": 3,
  "data": [
    {
      "master_id": "master_abc123",
      "title": "Ethereal Dawn",
      "artist_name": "Morgan Chen",
      "edition_code": "OE",
      "physical_price_cents": 8392,
      "physical_sold": 15,
      "digital_price_cents": 16875,
      "digital_sold": 8,
      "access_tier": "viewer",
      "viewing_tier": "standard",
      "licensing_eligible": false,
      "utility_multiplier": 1.0,
      "digital_to_physical_ratio_pct": 201.1
    },
    // ... more editions
  ]
}
```

### Record Token Mint (Sale)

```http
POST /ops/digital/mint/:pricing_id
Content-Type: application/json

{
  "token_id": "0x1234...abcd",
  "token_number": 42,
  "sale_price_cents": 24750,
  "transaction_hash": "0xabc...xyz",
  "wallet_address": "0x789...def"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "sale": {
      "sale_id": "dts_sale123",
      "token_id": "0x1234...abcd",
      "sale_price_cents": 24750,
      "blockchain_network": "Ethereum L2",
      "sold_at": "2024-02-07T10:30:00Z"
    },
    "updated_pricing": {
      "current_price_cents": 24750,
      "tokens_sold": 1,
      "demand_index": 0.0
    }
  }
}
```

### Get Digital Token Tiers

```http
GET /ops/digital/tiers
```

Response:
```json
{
  "success": true,
  "count": 3,
  "data": [
    {
      "tier_code": "D1",
      "tier_name": "Standard Digital",
      "blockchain_network": "Polygon",
      "cost_multiplier": 1.0,
      "total_digital_cogs_cents": 1380,
      "total_digital_cogs_usd": 13.80
    },
    // ... D2, D3
  ]
}
```

### Get Revenue Analytics

```http
GET /ops/digital/revenue
```

Response:
```json
{
  "success": true,
  "count": 3,
  "data": [
    {
      "edition_code": "ME",
      "tier_code": "D2",
      "tokens_sold": 12,
      "total_revenue_cents": 526500,
      "artist_payout_cents": 368550,
      "platform_fee_cents": 157950,
      "gross_margin_cents": 499500,
      "gross_margin_pct": 94.87,
      "momentum_tier": "emerging"
    }
  ]
}
```

## TypeScript Service Usage

```typescript
import DigitalTokenPricingService from './services/digitalTokenPricing';

const service = new DigitalTokenPricingService('./arc-platform.db');

// Calculate Digital COGS for a tier
const cogs = service.calculateDigitalCOGS('D2');
console.log(`D2 COGS: $${cogs.total_digital_cogs_usd}`);

// Calculate complete pricing
const pricing = service.calculateDigitalTokenPricing({
  master_id: 'master_abc123',
  edition_code: 'LE',
  tier_code: 'D2',
  edition_cap: 100,
  tokens_sold: 0
});

console.log(`Current Price: $${pricing.current_price_usd}`);
console.log(`Utility Score: ${pricing.utility_depth_score}/100`);

// Create pricing config
const pricingId = service.upsertDigitalTokenPricing(pricing);

// Record a sale
const sale = service.recordSale(pricingId, {
  token_id: '0x1234...abcd',
  token_number: 1,
  sale_price_cents: pricing.current_price_cents,
  transaction_hash: '0xabc...xyz',
  wallet_address: '0x789...def'
});

console.log(`Sale recorded: ${sale.sale_id}`);
```

## Value Comparison: Physical vs Digital

### Pricing Side-by-Side (16×20 E2 C1 vs D2 Tier)

| Edition | Physical COGS | Digital COGS | Physical Price | Digital Price | D/P Ratio |
|---------|---------------|--------------|----------------|---------------|-----------|
| OE      | $11.19        | $22.50       | $83.92         | $168.75       | 201.1%    |
| LE      | $11.19        | $22.50       | $123.09        | $247.50       | 201.1%    |
| ME      | $11.19        | $22.50       | $218.21        | $438.75       | 201.1%    |

### Why Digital Costs More

1. **Permanent Storage**: Arweave/IPFS permanent archival
2. **Blockchain Security**: Gas fees + transaction costs
3. **Metadata Standards**: ERC-721 compliance + rich metadata
4. **Multi-Region Redundancy**: 3+ copies across global infrastructure
5. **Programmable Utility**: Smart contract functionality

### Why Both Tracks Matter

- **Physical**: Tangible ownership, gallery presence, material scarcity
- **Digital**: Instant access, programmable rights, global distribution
- **Together**: Cross-reinforcing value system, unified marketplace

## Utility Entitlements (Shared Across Tracks)

### OE (Open Edition) - Utility Score: 15/100

- **Access**: Viewer (10 points)
- **Viewing**: Standard 1080p (5 points)
- **Licensing**: None (0 points)
- **Multiplier**: 1.0× (no premium)

### LE (Limited Edition) - Utility Score: 55/100

- **Access**: Member (30 points)
- **Viewing**: Premium 4K (15 points)
- **Licensing**: Limited editorial (10 points)
- **Multiplier**: 1.1× (+10% premium)

### ME (Master Edition) - Utility Score: 100/100

- **Access**: Steward with governance (60 points)
- **Viewing**: Canonical master quality (25 points)
- **Licensing**: Commercial + derivatives (15 points)
- **Multiplier**: 1.3× (+30% premium)

## Demand Escalation Rules

Same thresholds as physical prints:

| Sales Threshold | Price Increase | Cumulative Effect |
|----------------|----------------|-------------------|
| 0-9            | 0%             | Base price        |
| 10-24          | +5%            | 1.05× base        |
| 25-49          | +10%           | 1.10× base        |
| 50-99          | +20%           | 1.20× base        |
| 100-249        | +35%           | 1.35× base        |
| 250-499        | +60%           | 1.60× base        |
| 500+           | +100%          | 2.00× base        |

## Revenue Model

### Artist Payout: 70%

Consistent across physical and digital tracks

### Platform Fee: 30%

Covers:
- Blockchain gas fees
- Storage infrastructure
- Archive redundancy
- Metadata management
- Smart contract operations

### Example Revenue Breakdown (LE at $247.50)

```
Sale Price:        $247.50  (100%)
Artist Payout:     $173.25  (70%)
Platform Fee:      $ 74.25  (30%)
Digital COGS:      $ 22.50
Gross Margin:      $225.00  (90.91%)
```

## Strategic Value

### Physical Track Advantages

✅ Tangible ownership
✅ Gallery exhibition value
✅ Material scarcity
✅ Collector prestige
✅ Gift-ability

### Digital Track Advantages

✅ Instant global access
✅ Programmable utility
✅ Blockchain provenance
✅ Zero shipping costs
✅ Fractional ownership potential

### Cross-Reinforcement

- Physical prints validate digital value (proven scarcity)
- Digital tokens amplify physical reach (global audience)
- Shared utility entitlements (access + viewing + licensing)
- Unified pricing model (consistent value signals)
- Combined inventory (diversified revenue streams)

## Implementation Status

### ✅ Complete

- [x] Migration 035: digital_token_pricing.sql (600+ lines)
- [x] DigitalTokenPricingService (800+ lines)
- [x] API Routes (8 endpoints)
- [x] Database views (unified catalog, revenue analytics)
- [x] Demo scripts (calculation + simulation)
- [x] Documentation (this file)

### 🚀 Next Steps

1. **Blockchain Integration**
   - Deploy smart contracts (ERC-721)
   - Connect to Polygon/Ethereum L2/Ethereum
   - Implement minting queue

2. **Digital Gallery**
   - Token viewing interface
   - Utility activation (access + viewing + licensing)
   - Provenance tracking

3. **Unified Marketplace**
   - Combined physical + digital catalog
   - Cross-track recommendations
   - Bundle offerings (physical + digital)

4. **Licensing Platform**
   - Editorial use workflow
   - Commercial licensing requests
   - AI training opt-in

## Files Created

### Database
- `db/migrations/035_digital_token_pricing.sql` - Complete schema

### Services
- `src/services/digitalTokenPricing.ts` - Pricing engine

### API Routes
- `src/routes/digitalTokenPricing.ts` - 8 endpoints

### Demos
- `examples/digital-token-pricing-simple-demo.mjs` - Standalone demo
- `examples/digital-token-pricing-demo.mjs` - Database-integrated demo

### Documentation
- `DIGITAL_TOKEN_PRICING.md` - This file

## Performance Considerations

### Database Indexes

All critical paths are indexed:
- `digital_token_pricing.master_id`
- `digital_token_pricing.edition_class_id`
- `digital_token_pricing.tier_id`
- `digital_token_sales.pricing_id`
- `digital_token_sales.token_id`

### Pricing Calculation

Digital token pricing calculation is O(1):
- No external API calls
- No complex joins in calculation path
- Pure arithmetic operations
- Same performance as physical print pricing

### Revenue Tracking

Automatic triggers maintain revenue aggregates:
- `total_revenue_cents` updated on sale
- `artist_payout_cents` calculated automatically
- `platform_fee_cents` calculated automatically
- No manual reconciliation needed

## Security Considerations

### Blockchain Operations

⚠️ **Critical**: All blockchain operations must be:
- Gas-optimized (batch minting where possible)
- Rate-limited (prevent DOS attacks)
- Wallet-verified (only authorized signers)
- Transaction-confirmed (wait for finality)

### Price Manipulation Prevention

✅ **Protected**:
- Demand escalation is automatic (no manual overrides)
- COGS are tier-based (no per-token customization)
- Scarcity multipliers are formula-driven
- Sale recording requires valid token_id

### Revenue Integrity

✅ **Guaranteed**:
- Database triggers enforce 70/30 split
- Gross margin calculated automatically
- Price history immutable (append-only)
- Sale records include blockchain tx hash

---

**Implementation Complete**: Migration 035 + DigitalTokenPricingService + API Routes + Documentation

The ARC platform now has a complete dual-track value system with physical prints and digital tokens working in harmony to maximize artist revenue and collector value.
