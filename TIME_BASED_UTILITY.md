# Time-Based Utility Unlock System

**Temporal Scarcity as Value Dimension**

## Core Principle

**Time replaces hype as the unlock mechanism.**

- ✅ No activity farming
- ✅ No arbitrary milestones
- ✅ No dilution
- ✅ Only continuous, verifiable ownership duration

## Architecture

### Extension, Not Replacement

The time-based utility system extends the existing marketplace architecture without replacing any components:

```
TOKENIZED EDITION (OE-D / LE-D / ME-D)
         ↓
HOLD DURATION (ON-CHAIN / PLATFORM VERIFIED)
         ↓
TIME-BASED UTILITY STATE
         ↓
INCREMENTAL RIGHTS UNLOCK
         ↓
SCARCITY & VALUE REINFORCEMENT
```

**Time becomes a second axis of scarcity, orthogonal to supply.**

## Time States (Universal)

All tokens progress through clearly defined aging states:

| State | Duration | Multiplier | Description |
|-------|----------|------------|-------------|
| **T0** | 0-3 months | 1.0× | New holder, base utility access |
| **T1** | 3-12 months | 1.1× | Demonstrated 3-month commitment |
| **T2** | 12-36 months | 1.25× | One-year+ holder, enhanced authority |
| **T3** | 36+ months | 1.5× | Multi-year holder, maximum influence |

### Transfer Rules

- ✅ Token sold or transferred → Time resets to T0
- ✅ Utility state resets to base level
- ✅ Scarcity integrity preserved
- ✅ No jumps, no shortcuts

## Utility Unlock Matrix

### OE-D — Open Edition

**Purpose**: Reward patience without turning OE into LE

| Time State | Unlock | Description |
|------------|--------|-------------|
| **T0** | Base Access | Standard viewing and access rights |
| **T1** | Early Previews | Preview new drops 48 hours before public |
| **T2** | Community Voice | Limited voting weight (1 vote) on proposals |
| **T3** | Upgrade Path | Eligible to upgrade OE → LE via burn mechanism |

**Key Rule**: OE tokens **never gain licensing rights** — only privilege and pathway.

### LE-D — Limited Edition

**Purpose**: Strengthen scarcity and mid-tier authority

| Time State | Unlock | Description |
|------------|--------|-------------|
| **T0** | Base Access | Premium viewing and member access (1 vote) |
| **T1** | Priority Drops | Priority allocation for new limited drops |
| **T2** | Licensing Eligible | Request editorial and limited commercial licensing |
| **T3** | Enhanced Governance | Increased voting weight (5 votes) + proposal rights |

**Key Rule**: LE tokens gain capability, not unchecked power.

### ME-D — Master Edition

**Purpose**: Institutional-grade stewardship over time

| Time State | Unlock | Description |
|------------|--------|-------------|
| **T0** | Master Access | Canonical viewing + steward access (10 votes) |
| **T1** | Priority Licensing | Fast-track licensing review and approval |
| **T2** | Derivative Rights | Eligible to create approved derivative works |
| **T3** | Ecosystem Steward | Full stewardship + artist curation (20 votes) |

**Key Rule**: ME tokens mature into authority, not speculation.

## Time-Based Scarcity Multiplier

### Hidden Engine

Time amplifies scarcity without touching supply:

```
Effective Utility Value = Base Utility × Time Multiplier
```

| Time State | Multiplier | Impact |
|------------|------------|--------|
| T0 | 1.0× | Base value |
| T1 | 1.1× | +10% effective value |
| T2 | 1.25× | +25% effective value |
| T3 | 1.5× | +50% effective value |

This multiplier:
- ✅ Feeds demand algorithms
- ✅ Influences secondary pricing
- ✅ Rewards long-term holders structurally
- ✅ Creates conviction signal

## Composite Demand + Time Index

### Two Orthogonal Value Drivers

```
Composite Index = Demand Index × Time Multiplier
```

- **Demand Index** = Market signal (sales velocity)
- **Time Multiplier** = Conviction signal (hold duration)

### Why This Works

**Traditional Systems**:
- Reward activity → Encourage churn → Destroy value

**This System**:
- Rewards patience → Penalizes speculation → Builds value

Collectors ask: **"What does this become if I hold it?"**

This answers that without lying.

## Database Schema (Migration 036)

### Time States

```sql
CREATE TABLE time_states (
  state_id TEXT PRIMARY KEY,
  state_code TEXT NOT NULL UNIQUE,      -- T0, T1, T2, T3
  state_name TEXT NOT NULL,
  min_hold_days INTEGER NOT NULL,       -- 0, 90, 365, 1095
  max_hold_days INTEGER,                -- NULL for T3
  time_multiplier REAL NOT NULL,        -- 1.0, 1.1, 1.25, 1.5
  display_order INTEGER NOT NULL
);
```

### Time Utility Unlocks

```sql
CREATE TABLE time_utility_unlocks (
  unlock_id TEXT PRIMARY KEY,
  edition_class_id TEXT NOT NULL,
  time_state_id TEXT NOT NULL,
  unlock_name TEXT NOT NULL,
  unlock_category TEXT NOT NULL,       -- access, viewing, licensing, governance, privilege

  grants_preview_access BOOLEAN,
  grants_voting_weight INTEGER,
  grants_licensing_eligibility BOOLEAN,
  grants_governance_rights BOOLEAN,
  grants_upgrade_path BOOLEAN,
  grants_priority_drops BOOLEAN,
  grants_derivative_approval BOOLEAN,
  grants_stewardship_rights BOOLEAN,

  requires_continuous_hold BOOLEAN,
  revoked_on_transfer BOOLEAN
);
```

### Token Hold Tracking

```sql
CREATE TABLE token_hold_tracking (
  tracking_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL UNIQUE,
  token_type TEXT NOT NULL,             -- physical, digital
  master_id TEXT NOT NULL,
  edition_class_id TEXT NOT NULL,

  current_holder_id TEXT NOT NULL,
  wallet_address TEXT,

  hold_start_date TEXT NOT NULL,
  total_hold_days INTEGER DEFAULT 0,
  current_time_state_id TEXT,

  transfer_count INTEGER DEFAULT 0,
  last_transfer_date TEXT,

  time_multiplier REAL DEFAULT 1.0,
  unlocked_utility_count INTEGER DEFAULT 0
);
```

### Token Transfer Events

```sql
CREATE TABLE token_transfer_events (
  transfer_id TEXT PRIMARY KEY,
  tracking_id TEXT NOT NULL,

  from_holder_id TEXT,
  to_holder_id TEXT NOT NULL,

  hold_days_at_transfer INTEGER NOT NULL,
  time_state_at_transfer TEXT,
  utilities_revoked_count INTEGER,

  transaction_hash TEXT,
  transfer_price_cents INTEGER,
  is_sale BOOLEAN
);
```

### Composite Value Index

```sql
CREATE TABLE composite_value_index (
  index_id TEXT PRIMARY KEY,
  pricing_id TEXT NOT NULL,
  pricing_type TEXT NOT NULL,          -- physical, digital

  demand_index REAL NOT NULL,
  units_sold INTEGER NOT NULL,

  avg_hold_days REAL,
  avg_time_multiplier REAL,
  holder_retention_rate REAL,

  composite_index REAL GENERATED ALWAYS AS
    (demand_index * avg_time_multiplier) STORED,

  time_adjusted_price_cents INTEGER
);
```

## API Endpoints

### Start Hold Tracking

```http
POST /ops/time/hold/start
Content-Type: application/json

{
  "token_id": "token_abc123",
  "token_type": "digital",
  "master_id": "master_xyz789",
  "edition_class_id": "ec_le_001",
  "holder_id": "user_001",
  "wallet_address": "0x123...abc"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "tracking_id": "tht_def456",
    "tracking": {
      "token_id": "token_abc123",
      "hold_start_date": "2024-02-07T10:00:00Z",
      "total_hold_days": 0,
      "current_time_state_id": "ts_T0",
      "time_multiplier": 1.0
    }
  }
}
```

### Update Hold Duration

```http
POST /ops/time/hold/update/:tracking_id
```

Called daily by cron job to:
- Calculate current hold days
- Determine time state
- Grant new utilities if state advanced

### Record Transfer

```http
POST /ops/time/transfer/:tracking_id
Content-Type: application/json

{
  "from_holder_id": "user_001",
  "to_holder_id": "user_002",
  "from_wallet_address": "0x123...abc",
  "to_wallet_address": "0x456...def",
  "transaction_hash": "0xabc...xyz",
  "transfer_price_cents": 24750,
  "is_sale": true
}
```

Response:
```json
{
  "success": true,
  "data": {
    "transfer_id": "tte_ghi789",
    "tracking": {
      "current_holder_id": "user_002",
      "hold_start_date": "2024-02-07T11:00:00Z",
      "total_hold_days": 0,
      "current_time_state_id": "ts_T0",
      "time_multiplier": 1.0,
      "transfer_count": 1
    }
  }
}
```

### Get Token Summary

```http
GET /ops/time/summary/:token_id
```

Response:
```json
{
  "success": true,
  "data": {
    "summary": {
      "token_id": "token_abc123",
      "title": "Ethereal Dawn",
      "artist_name": "Morgan Chen",
      "edition_code": "LE",
      "current_holder_id": "user_001",
      "hold_start_date": "2024-02-07T10:00:00Z",
      "total_hold_days": 120,
      "current_time_state": "T1",
      "time_state_name": "Committed",
      "time_multiplier": 1.1,
      "transfer_count": 0,
      "unlocked_utility_count": 3,
      "days_to_next_state": 245
    },
    "inventory": {
      "access_utilities": 1,
      "viewing_utilities": 0,
      "licensing_utilities": 0,
      "governance_utilities": 1,
      "privilege_utilities": 1,
      "total_unlocked": 3,
      "total_voting_weight": 1
    }
  }
}
```

### Get Unlocked Utilities

```http
GET /ops/time/utilities/:token_id
```

Response:
```json
{
  "success": true,
  "count": 3,
  "data": [
    {
      "unlock_name": "LE Base Access",
      "unlock_description": "Premium viewing and member access",
      "unlock_category": "access",
      "grants_voting_weight": 1
    },
    {
      "unlock_name": "Priority Access",
      "unlock_description": "Priority allocation for new limited drops",
      "unlock_category": "privilege",
      "grants_priority_drops": true
    },
    {
      "unlock_name": "Early Preview Access",
      "unlock_description": "Preview new drops 48 hours before public release",
      "unlock_category": "privilege",
      "grants_preview_access": true
    }
  ]
}
```

### Get Time State Distribution

```http
GET /ops/time/distribution
```

Response:
```json
{
  "success": true,
  "count": 12,
  "data": [
    {
      "edition_code": "OE",
      "state_code": "T0",
      "state_name": "Initial",
      "token_count": 245,
      "avg_hold_days": 28.5,
      "avg_time_multiplier": 1.0,
      "original_holders": 198,
      "original_holder_pct": 80.8
    },
    {
      "edition_code": "LE",
      "state_code": "T1",
      "state_name": "Committed",
      "token_count": 42,
      "avg_hold_days": 156.2,
      "avg_time_multiplier": 1.1,
      "original_holders": 39,
      "original_holder_pct": 92.9
    }
  ]
}
```

## TypeScript Service Usage

```typescript
import TimeBasedUtilityService from './services/timeBasedUtility';

const service = new TimeBasedUtilityService('./arc-platform.db');

// Start tracking a new token
const trackingId = service.startHoldTracking({
  token_id: 'token_abc123',
  token_type: 'digital',
  master_id: 'master_xyz789',
  edition_class_id: 'ec_le_001',
  holder_id: 'user_001',
  wallet_address: '0x123...abc'
});

// Update hold duration (called daily by cron)
service.updateHoldDuration(trackingId);

// Record transfer
const transferId = service.recordTransfer({
  tracking_id: trackingId,
  from_holder_id: 'user_001',
  to_holder_id: 'user_002',
  from_wallet_address: '0x123...abc',
  to_wallet_address: '0x456...def',
  is_sale: true,
  transfer_price_cents: 24750
});

// Get unlocked utilities
const utilities = service.getUnlockedUtilities(trackingId);

// Calculate composite index
const compositeIndex = service.calculateCompositeIndex(
  'pricing_abc123',
  'digital',
  0.35, // demand index
  42    // units sold
);
```

## Strategic Value

### Physical Art Parallel

| Physical Art | Digital Equivalent |
|--------------|-------------------|
| Aging provenance | Time-verified ownership |
| Long-held collections | Mature utility state |
| Museum trust | Steward rights |
| Blue-chip stability | Time-weighted value |

### For Collectors

✅ **Clear Progression**: Predictable utility unlocks over time
✅ **Patience Rewarded**: Holding increases value, not just speculation
✅ **Authority Earned**: Governance weight grows with commitment
✅ **Path to Upgrade**: OE → LE possible after 3+ years

### For Artists

✅ **Stable Holder Base**: Reduces volatility and flip culture
✅ **True Fans Identified**: Long-term holders visible
✅ **Community Governance**: Stewards shape artist's ecosystem
✅ **Value Accrual**: Time multiplier increases secondary prices

### For Platform

✅ **Conviction Signal**: Time multiplier = real commitment data
✅ **Anti-Speculation**: Transfer penalty discourages flipping
✅ **Sustainable Growth**: Long-term value > short-term hype
✅ **Data-Driven Pricing**: Composite index = demand × time

## Implementation Details

### Daily Cron Job

```typescript
// Run daily at 2 AM
import { scheduleJob } from 'node-schedule';

scheduleJob('0 2 * * *', async () => {
  const service = new TimeBasedUtilityService(dbPath);

  // Get all active token hold trackings
  const trackings = db.prepare(`
    SELECT tracking_id FROM token_hold_tracking
    WHERE is_active = TRUE
  `).all();

  // Update each token's hold duration
  for (const tracking of trackings) {
    try {
      service.updateHoldDuration(tracking.tracking_id);
    } catch (error) {
      console.error(`Failed to update ${tracking.tracking_id}:`, error);
    }
  }

  service.close();
});
```

### Integration with Sales

```typescript
// When recording a digital token sale
const saleRecord = digitalTokenPricingService.recordSale(pricingId, {
  token_id: '0x1234...abcd',
  sale_price_cents: 24750,
  transaction_hash: '0xabc...xyz',
  wallet_address: '0x789...def'
});

// Start hold tracking for the new owner
timeBasedUtilityService.startHoldTracking({
  token_id: saleRecord.token_id,
  token_type: 'digital',
  master_id: masterIdFromPricing,
  edition_class_id: editionClassIdFromPricing,
  holder_id: buyerId,
  wallet_address: saleRecord.wallet_address
});
```

### Integration with Transfers

```typescript
// When token is transferred (sale or gift)
const transferId = timeBasedUtilityService.recordTransfer({
  tracking_id: existingTrackingId,
  from_holder_id: currentOwnerId,
  to_holder_id: newOwnerId,
  from_wallet_address: '0x123...abc',
  to_wallet_address: '0x456...def',
  transaction_hash: '0xabc...xyz',
  is_sale: true,
  transfer_price_cents: 24750
});

// Hold duration resets to 0
// Time state resets to T0
// Time-gated utilities revoked
// Base utilities granted to new owner
```

## Why This Works

### Question Collectors Ask

**Traditional**: "What can I do today?"
**This System**: "What does this become if I hold it?"

### Value Creation

Time-based utility creates value through:

1. **Temporal Scarcity**: Not just how many exist, but how long they're held
2. **Conviction Signal**: Hold duration = real commitment, not speculation
3. **Authority Progression**: Governance weight grows with time
4. **Penalty for Flipping**: Transfer resets progress, discourages churn

### Alignment

This system aligns:
- **Collectors**: Rewarded for patience and commitment
- **Artists**: Stable holder base, true fans identified
- **Platform**: Long-term value > short-term hype

### No Lies

Unlike activity farming systems, this doesn't promise what it can't deliver:
- ✅ Time is verifiable (on-chain or platform)
- ✅ Unlocks are clear and deterministic
- ✅ Penalties are automatic and fair
- ✅ Value accrual is structural, not hype

---

**Status**: ✅ Complete Implementation (Migration 036 + Service + API + Documentation)

**Files Created**:
- `db/migrations/036_time_based_utility_unlock.sql` (800+ lines)
- `src/services/timeBasedUtility.ts` (600+ lines)
- `src/routes/timeBasedUtility.ts` (300+ lines)
- `TIME_BASED_UTILITY.md` (this file)

**Integration Points**:
- Extends digital token pricing (migration 035)
- Enhances utility entitlements (migration 034)
- Adds temporal dimension to marketplace (migration 033)
- Works with both physical and digital tokens

The ARC platform now has a complete **three-dimensional value system**:
1. **Supply Scarcity** (edition caps)
2. **Utility Depth** (access + viewing + licensing)
3. **Temporal Scarcity** (hold duration + time states)
