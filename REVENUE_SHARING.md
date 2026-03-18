# Revenue Sharing System

**Masterwork-Based Revenue Model**

## Governing Principle (Non-Negotiable)

**Revenue follows asset control and operational burden.**

Whoever owns, maintains, distributes, enforces, and scales the asset earns the larger share.

EFA-ARC is not a passive service provider. It is a:
- ✅ Mastering studio
- ✅ Licensing authority
- ✅ Distribution platform
- ✅ Rights enforcement engine

## Revenue Categories

Revenue is segmented intentionally. Each category has its own split logic to avoid ambiguity and prevent "blended split" disputes.

### 1. Physical Print Sales

#### A. Marketplace Print Sales (40/60)

**EFA-ARC Handles**:
- Capture and mastering
- Print production and QA
- Fulfillment and customer service
- Payment processing
- Platform hosting

**Split (Net Revenue)**:
- Artist: **40%**
- EFA-ARC: **60%**

**Rationale**: Most galleries pay artists 40-50% while doing far less operationally. This split reflects full operational burden.

#### B. Artist-Driven Print Sales (70/30)

**Artist Handles**: Direct sales
**EFA-ARC Handles**: Certification and master retention

**Split**:
- Artist: **70%**
- EFA-ARC: **30%**

**Rationale**: Keeps artists incentivized while preserving platform value through certification.

### 2. Digital Licensing

#### A. Standard Licensing (50/50)

**Use Cases**: Web, editorial, print editions

**Split**:
- Artist: **50%**
- EFA-ARC: **50%**

**Rationale**:
- Artist contributes creative IP
- EFA-ARC contributes master quality, rights enforcement, deal flow

Clean, intuitive, defensible.

#### B. Commercial/Enterprise Licensing (40/60)

**Use Cases**: Commercial use, high-value enterprise deals

**Split**:
- Artist: **40%**
- EFA-ARC: **60%**

**Why the shift**:
- Negotiation complexity
- Compliance burden
- Legal exposure
- Brand risk sits with EFA-ARC
- Enterprise buyers pay for certainty and authority, not just art

### 3. Tokenization & Blockchain

#### A. Primary Sale (40-50 / 60-50)

**Option 1 — Flat Split**:
- Artist: 50%
- EFA-ARC: 50%

**Option 2 — Platform-Weighted (Recommended)**:
- Artist: **40%**
- EFA-ARC: **60%**

**Use Option 2 when**: EFA-ARC funds minting, smart contracts, and marketplace operations.

#### B. Secondary Market Royalties (60/40)

**Typical Structure**: Total Royalty 10-15%

**Split**:
- Artist: **60%**
- EFA-ARC: **40%**

**Rationale**: Reinforces long-term alignment without cannibalizing artist upside.

### 4. Derivative / Media / AI Revenue (35/65)

**Use Cases**:
- AI training datasets
- Cinematic adaptations
- Generative expansions
- Transmedia licensing

**Baseline Split**:
- Artist: **35%**
- EFA-ARC: **65%**

**Why**:
- Platform risk exposure
- Long-term monetization strategy
- Regulatory and IP complexity
- Infrastructure amortization

**Note**: Revenue share may increase for artists when they actively participate in production.

**Opt-In Required**: This category requires explicit artist consent.

### 5. Full IP Buyout

**Structure**:
- Artist receives: **100%** of buyout price
- EFA-ARC exits: All future revenue

**Pricing**: 5-10× expected lifetime license value

**Purpose**: Intentionally expensive and rare option for specific strategic situations.

## Revenue Split Summary Table

| Revenue Type | Artist | EFA-ARC | Notes |
|-------------|--------|---------|-------|
| **Physical Prints** |
| Marketplace Print Sales | 40% | 60% | EFA-ARC handles everything |
| Artist-Driven Print Sales | 70% | 30% | Artist handles sales directly |
| **Digital Licensing** |
| Standard Licensing | 50% | 50% | Clean, balanced split |
| Commercial Licensing | 40% | 60% | Complexity and risk premium |
| **Tokenization** |
| Token Primary Sale | 40-50% | 60-50% | Platform-weighted recommended |
| Token Secondary Royalty | 60% | 40% | Artist upside on secondary |
| **Derivative** |
| Derivative/AI Revenue | 35% | 65% | Requires opt-in |
| **Special** |
| Full IP Buyout | 100% | 0% | 5-10× lifetime value |

## Cost Recovery Waterfall

For large projects or funded production:

```
1. Gross Revenue
   ↓
2. Direct Costs Recovered
   (printing, minting, marketing spend)
   ↓
3. Net Revenue
   ↓
4. Revenue Split Applied
   (Artist % | Platform %)
```

**Purpose**: Protects cash flow and investor confidence.

**Example**:
```
Gross Revenue:    $10,000
Cost Recovery:    - $3,000 (capture + mastering + minting)
                  ________
Net Revenue:       $7,000

Split (40/60):
  Artist:          $2,800 (40% of $7,000)
  Platform:        $4,200 (60% of $7,000)
```

## Database Schema (Migration 037)

### Revenue Categories

```sql
CREATE TABLE revenue_categories (
  category_id TEXT PRIMARY KEY,
  category_code TEXT NOT NULL UNIQUE,
  category_name TEXT NOT NULL,
  default_artist_pct REAL NOT NULL,
  default_platform_pct REAL NOT NULL,
  requires_cost_recovery BOOLEAN,

  CHECK (default_artist_pct + default_platform_pct = 100.0)
);
```

### Revenue Transactions

```sql
CREATE TABLE revenue_transactions (
  transaction_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  category_code TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT,

  gross_revenue_cents INTEGER NOT NULL,
  cost_recovery_cents INTEGER DEFAULT 0,
  net_revenue_cents INTEGER NOT NULL,

  artist_pct REAL NOT NULL,
  platform_pct REAL NOT NULL,
  artist_payout_cents INTEGER NOT NULL,
  platform_fee_cents INTEGER NOT NULL,

  artist_paid BOOLEAN DEFAULT FALSE,
  artist_paid_at TEXT,

  CHECK (artist_pct + platform_pct = 100.0),
  CHECK (artist_payout_cents + platform_fee_cents = net_revenue_cents)
);
```

### Artist Revenue Agreements

```sql
CREATE TABLE artist_revenue_agreements (
  agreement_id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL UNIQUE,

  -- Custom splits per category
  marketplace_print_artist_pct REAL,
  artist_driven_print_artist_pct REAL,
  standard_licensing_artist_pct REAL,
  commercial_licensing_artist_pct REAL,
  token_primary_artist_pct REAL,
  token_secondary_artist_pct REAL,
  derivative_artist_pct REAL,
  derivative_opt_in BOOLEAN DEFAULT FALSE,

  agreement_date TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE
);
```

### Cost Recovery Tracking

```sql
CREATE TABLE cost_recovery_tracking (
  tracking_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,

  capture_cost_cents INTEGER DEFAULT 0,
  mastering_cost_cents INTEGER DEFAULT 0,
  minting_cost_cents INTEGER DEFAULT 0,
  marketing_cost_cents INTEGER DEFAULT 0,
  other_costs_cents INTEGER DEFAULT 0,
  total_costs_cents INTEGER GENERATED,

  recovered_cents INTEGER DEFAULT 0,
  remaining_cents INTEGER GENERATED,
  recovery_completed BOOLEAN DEFAULT FALSE
);
```

## API / Service Usage

### Record Revenue Transaction

```typescript
import RevenueSharingService from './services/revenueSharing';

const service = new RevenueSharingService('./arc-platform.db');

// Record a marketplace print sale
const transactionId = service.recordRevenue({
  master_id: 'master_abc123',
  artist_id: 'artist_xyz789',
  category_code: 'marketplace_print',
  source_type: 'print_sale',
  source_id: 'order_123',
  gross_revenue_cents: 12309 // $123.09
});

// Result:
// - Checks for cost recovery requirements
// - Applies cost recovery if needed
// - Calculates split (40% artist, 60% platform)
// - Records transaction in database
```

### Calculate Revenue Split

```typescript
// Get split calculation without recording
const split = service.calculateRevenueSplit(
  'master_abc123',
  'artist_xyz789',
  'marketplace_print',
  12309
);

console.log(split);
// {
//   gross_revenue_cents: 12309,
//   cost_recovery_cents: 1119,  // If cost recovery active
//   net_revenue_cents: 11190,
//   artist_pct: 40.0,
//   platform_pct: 60.0,
//   artist_payout_cents: 4476,  // 40% of $111.90
//   platform_fee_cents: 6714    // 60% of $111.90
// }
```

### Mark Artist as Paid

```typescript
service.markArtistPaid(
  'rt_transaction123',
  'bank_transfer',
  'ACH-2024-02-07-001'
);
```

### Initialize Cost Recovery

```typescript
const trackingId = service.initCostRecovery({
  master_id: 'master_abc123',
  capture_cost_cents: 50000,  // $500 capture session
  mastering_cost_cents: 25000, // $250 mastering
  minting_cost_cents: 2250,    // $22.50 blockchain mint
  marketing_cost_cents: 10000, // $100 marketing
  other_costs_cents: 5000      // $50 misc
});

// Total costs: $927.50
// Platform recoups this from gross revenue before splits apply
```

### Create Artist Agreement

```typescript
const agreementId = service.createArtistAgreement({
  artist_id: 'artist_xyz789',
  agreement_date: '2024-02-07',
  effective_date: '2024-03-01',
  signed_by: 'Morgan Chen',

  // Custom splits (override defaults)
  marketplace_print_artist_pct: 45,  // Custom: 45% instead of 40%
  token_primary_artist_pct: 50,      // Custom: 50% instead of 40%
  derivative_opt_in: true            // Opted into derivative revenue
});
```

## Integration with Existing Systems

### Physical Print Sales

```typescript
// When recording a print sale in MarketplacePricingService
const saleRecord = marketplacePricingService.recordSale(pricingId, {...});

// Record revenue split
revenueSharingService.recordRevenue({
  master_id: masterIdFromPricing,
  artist_id: artistIdFromMaster,
  category_code: 'marketplace_print',
  source_type: 'print_sale',
  source_id: saleRecord.sale_id,
  gross_revenue_cents: saleRecord.sale_price_cents
});
```

### Digital Token Sales

```typescript
// When recording a token mint in DigitalTokenPricingService
const mintRecord = digitalTokenPricingService.recordSale(pricingId, {...});

// Record primary sale revenue
revenueSharingService.recordRevenue({
  master_id: masterIdFromPricing,
  artist_id: artistIdFromMaster,
  category_code: 'token_primary',
  source_type: 'token_mint',
  source_id: mintRecord.sale_id,
  gross_revenue_cents: mintRecord.sale_price_cents,
  blockchain_network: mintRecord.blockchain_network,
  transaction_hash: mintRecord.transaction_hash
});
```

### Secondary Market Royalties

```typescript
// When ERC2981 royalty is received
revenueSharingService.recordRevenue({
  master_id: masterIdFromToken,
  artist_id: artistIdFromMaster,
  category_code: 'token_secondary',
  source_type: 'token_royalty',
  source_id: tokenId,
  gross_revenue_cents: royaltyAmountCents,
  blockchain_network: 'polygon',
  transaction_hash: txHash
});
```

### Licensing Fees

```typescript
// When a license is sold
revenueSharingService.recordRevenue({
  master_id: masterIdFromLicense,
  artist_id: artistIdFromMaster,
  category_code: 'standard_license', // or 'commercial_license'
  source_type: 'license_fee',
  source_id: licenseId,
  gross_revenue_cents: licensePriceCents
});
```

## Analytics & Reporting

### Artist Revenue Summary

```typescript
const summary = service.getArtistRevenueSummary('artist_xyz789');

console.log(summary);
// {
//   artist_id: 'artist_xyz789',
//   masterworks_count: 12,
//   marketplace_print_revenue_cents: 45000,
//   token_primary_revenue_cents: 125000,
//   total_artist_payout_cents: 68000,
//   paid_artist_payout_cents: 45000,
//   unpaid_artist_payout_cents: 23000,
//   unpaid_artist_payout_usd: 230.00
// }
```

### Masterwork Revenue Summary

```typescript
const summary = service.getMasterworkRevenueSummary('master_abc123');

console.log(summary);
// {
//   master_id: 'master_abc123',
//   title: 'Ethereal Dawn',
//   artist_name: 'Morgan Chen',
//   total_costs_cents: 92750,
//   recovered_cents: 92750,
//   recovery_completed: true,
//   total_gross_revenue_cents: 250000,
//   total_net_revenue_cents: 157250,
//   total_artist_payout_cents: 62900,
//   total_platform_fee_cents: 94350
// }
```

### Revenue Category Performance

```typescript
const performance = service.getRevenueCategoryPerformance();

console.log(performance);
// [
//   {
//     category_code: 'marketplace_print',
//     category_name: 'Marketplace Print Sales',
//     transaction_count: 245,
//     total_gross_revenue_cents: 450000,
//     total_artist_payout_cents: 180000,
//     avg_gross_revenue_cents: 1836
//   },
//   // ... more categories
// ]
```

## Payout Workflow

### 1. Accumulate Unpaid Transactions

```typescript
const unpaid = service.getUnpaidArtistTransactions('artist_xyz789');

console.log(`Artist has ${unpaid.length} unpaid transactions`);
console.log(`Total due: $${unpaid.reduce((sum, t) => sum + t.artist_payout_cents, 0) / 100}`);
```

### 2. Process Payment

```typescript
// External payment processing
const paymentResult = await processACHTransfer(
  artistBankAccount,
  totalDueCents
);

// Mark all transactions as paid
unpaid.forEach(transaction => {
  service.markArtistPaid(
    transaction.transaction_id,
    'bank_transfer',
    paymentResult.reference
  );
});
```

### 3. Schedule Payouts

```sql
-- Create payout schedule (monthly, bi-weekly, etc.)
INSERT INTO artist_payout_schedule (
  artist_id,
  period_start,
  period_end,
  total_due_cents,
  transaction_ids
)
SELECT
  artist_id,
  '2024-02-01',
  '2024-02-29',
  SUM(artist_payout_cents),
  json_group_array(transaction_id)
FROM revenue_transactions
WHERE artist_id = 'artist_xyz789'
  AND recorded_at >= '2024-02-01'
  AND recorded_at < '2024-03-01'
  AND artist_paid = FALSE
GROUP BY artist_id;
```

## Business Rules

### 1. Split Priority

**Order of precedence**:
1. Masterwork-specific override (rare)
2. Artist revenue agreement (custom negotiated)
3. Category defaults (standard rates)

### 2. Cost Recovery Rules

**When to use**:
- Large production costs ($500+)
- Funded projects with investor expectations
- High-risk experimental work

**When NOT to use**:
- Standard marketplace sales with low overhead
- Artist-driven sales (artist bears costs)
- Secondary royalties (no new costs)

### 3. Agreement Expiration

- Agreements can have expiration dates
- After expiration, revert to category defaults
- Platform can negotiate new terms

### 4. Derivative Opt-In

- **Default**: Artists NOT opted into derivative revenue
- Requires explicit consent (legal + ethical)
- Can opt-in later via agreement update
- Cannot retroactively apply to already-sold works

## Financial Impact Examples

### Example 1: Marketplace Print Sale

```
Sale Price: $123.09
Category: marketplace_print (40/60)
Cost Recovery: $11.19 (print COGS)

Gross Revenue:     $123.09
Cost Recovery:     - $11.19
Net Revenue:       $111.90

Split (40/60):
  Artist:          $44.76 (40%)
  Platform:        $67.14 (60%)
```

### Example 2: Token Primary Sale

```
Sale Price: $247.50
Category: token_primary (40/60)
Cost Recovery: $22.50 (digital COGS)

Gross Revenue:     $247.50
Cost Recovery:     - $22.50
Net Revenue:       $225.00

Split (40/60):
  Artist:          $90.00 (40%)
  Platform:        $135.00 (60%)
```

### Example 3: Secondary Royalty

```
Sale Price: $500.00
Royalty (10%): $50.00
Category: token_secondary (60/40)
Cost Recovery: None

Gross Revenue:     $50.00
Cost Recovery:     $0.00
Net Revenue:       $50.00

Split (60/40):
  Artist:          $30.00 (60%)
  Platform:        $20.00 (40%)
```

### Example 4: Commercial License

```
License Fee: $5,000.00
Category: commercial_license (40/60)
Cost Recovery: None

Gross Revenue:     $5,000.00
Cost Recovery:     $0.00
Net Revenue:       $5,000.00

Split (40/60):
  Artist:          $2,000.00 (40%)
  Platform:        $3,000.00 (60%)
```

## Strategic Alignment

### For Artists

✅ **Fair Compensation**: 40-70% of net revenue across categories
✅ **Long-Term Upside**: 60% of secondary royalties
✅ **Flexibility**: Custom agreements for established artists
✅ **Transparency**: Every transaction recorded and visible
✅ **Control**: Opt-in required for derivative/AI revenue

### For Platform

✅ **Sustainable Economics**: 30-65% covers operational costs
✅ **Risk Coverage**: Higher splits for high-risk categories
✅ **Cost Recovery**: Protects capital on large projects
✅ **Scalability**: Automated split calculations
✅ **Investor Confidence**: Clear, defensible economics

### For Collectors

✅ **Artist Support**: Majority of primary sales go to artist
✅ **Value Preservation**: Platform incentivized to maintain value
✅ **Royalty Enforcement**: ERC2981 + legal enforcement
✅ **Quality Assurance**: Platform funded by operational share
✅ **Long-Term Stability**: Sustainable business model

---

**Status**: ✅ Complete Implementation (Migration 037 + Service + Documentation)

**Files Created**:
- `db/migrations/037_revenue_sharing.sql` (900+ lines)
- `src/services/revenueSharing.ts` (600+ lines)
- `REVENUE_SHARING.md` (this file)

The ARC platform now has a **complete, automated revenue sharing system** that fairly compensates artists while ensuring platform sustainability across all revenue streams.
