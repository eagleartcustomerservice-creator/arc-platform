# EFA-ARC Enterprise & Museum Licensing System
## Technical Specification & Database Design

**Version**: 1.0
**Date**: 2026-02-05
**Status**: Design Phase
**Business Impact**: Critical - High-margin recurring revenue pillar

---

## 1. Executive Summary

The Enterprise Licensing System transforms EFA-certified Digital Masterworks into income-producing assets through a tiered, blockchain-enforced licensing framework. This system enables museums, corporations, hotels, and institutions to license digital twins, prints, and ARC Universe content under secure, monetized agreements.

**Core Principle**: Digital Masterworks are **licensed assets**, not transferred files (unless explicitly purchased as buyout).

**Key Revenue Model**: Recurring subscription licensing + one-time enterprise deals generating $50K-100K+ per institutional partnership.

---

## 2. System Architecture Overview

### 2.1 Core Components

```
┌─────────────────────────────────────────────────────────┐
│                    Licensing Engine                      │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │ License Tier │  │  Contract    │  │   Rights     │ │
│  │   Manager    │  │  Generator   │  │ Enforcement  │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │Subscription  │  │  Usage       │  │  Blockchain  │ │
│  │   Billing    │  │  Tracking    │  │   Logging    │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
│                                                          │
└─────────────────────────────────────────────────────────┘
           ↓                    ↓                  ↓
    Museum Portal       Corporate Dashboard    Artist Royalties
```

### 2.2 Integration Points

**Existing Systems**:
- ✅ Blockchain (Sprint 5) - Rights logging via smart contracts
- ✅ Revenue Distribution (Sprint 4) - Artist royalty splits
- ✅ Master Assets (Sprint 1-2) - Digital Masterworks to license
- ✅ Tokens (Sprint 3) - Tokenized license NFTs

**New Systems Required**:
- License management database
- Contract generation engine
- Subscription billing integration
- Usage tracking & enforcement
- Museum/Enterprise portal

---

## 3. Database Schema Design

### Migration 015: Enterprise Licensing

```sql
-- Migration 015: Enterprise & Museum Licensing System
-- Business-critical: High-margin recurring revenue pillar

-- License tiers (template definitions)
CREATE TABLE IF NOT EXISTS license_tiers (
  tier_id TEXT PRIMARY KEY,
  tier_name TEXT NOT NULL UNIQUE, -- 'personal', 'print_edition', 'digital_display', etc.
  tier_category TEXT NOT NULL CHECK(tier_category IN (
    'personal',
    'commercial',
    'enterprise',
    'institutional'
  )),

  -- Pricing structure
  base_price_usd REAL NOT NULL,
  pricing_model TEXT NOT NULL CHECK(pricing_model IN (
    'one_time',
    'annual_subscription',
    'per_asset',
    'revenue_share',
    'custom'
  )),
  revenue_share_percentage REAL, -- If revenue_share model

  -- Rights granted
  rights_json TEXT NOT NULL, -- JSON describing what this tier allows

  -- Constraints
  duration_days INTEGER, -- NULL = perpetual
  territory TEXT DEFAULT 'worldwide', -- 'worldwide', 'us', 'europe', etc.
  exclusivity BOOLEAN DEFAULT 0,
  modifications_allowed BOOLEAN DEFAULT 0,
  resale_allowed BOOLEAN DEFAULT 0,
  ai_training_allowed BOOLEAN DEFAULT 0,
  derivative_works_allowed BOOLEAN DEFAULT 0,

  -- Resolution caps (for digital display)
  max_resolution TEXT, -- '4k', '8k', 'unlimited'
  max_print_size TEXT, -- 'letter', 'poster', 'billboard', NULL=no prints
  edition_count_limit INTEGER, -- NULL = unlimited editions

  -- Metadata
  description TEXT,
  target_market TEXT, -- 'museums', 'hotels', 'corporates', etc.
  is_active BOOLEAN DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Issued licenses (actual agreements)
CREATE TABLE IF NOT EXISTS issued_licenses (
  license_id TEXT PRIMARY KEY,
  license_number TEXT NOT NULL UNIQUE, -- Human-readable: EFA-LIC-2024-00123

  -- What is being licensed
  master_id TEXT NOT NULL,
  token_id TEXT, -- Optional: specific token if licensing a minted edition

  -- Who is licensing (licensee)
  licensee_type TEXT NOT NULL CHECK(licensee_type IN (
    'individual',
    'corporation',
    'museum',
    'educational',
    'government'
  )),
  licensee_person_id TEXT, -- If individual
  licensee_organization_id TEXT, -- If institution (link to organizations table)
  licensee_name TEXT NOT NULL,
  licensee_email TEXT NOT NULL,

  -- Tier & terms
  tier_id TEXT NOT NULL,

  -- Custom overrides (if negotiated)
  custom_price_usd REAL, -- NULL = use tier base_price
  custom_terms_json TEXT, -- JSON of modified terms

  -- Duration & territory
  start_date TEXT NOT NULL,
  end_date TEXT, -- NULL = perpetual
  territory TEXT NOT NULL DEFAULT 'worldwide',
  exclusivity BOOLEAN DEFAULT 0,

  -- Financial
  total_value_usd REAL NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN (
    'pending',
    'paid',
    'partial',
    'refunded',
    'disputed'
  )),
  payment_reference TEXT, -- Stripe payment ID or invoice number

  -- Contract
  contract_file_path TEXT, -- Path to signed PDF
  contract_signed_at TEXT,
  contract_signed_by TEXT,

  -- Status
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN (
    'draft',
    'active',
    'expired',
    'terminated',
    'suspended'
  )),
  termination_reason TEXT,
  terminated_at TEXT,

  -- Audit
  issued_by_person_id TEXT NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE RESTRICT,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE RESTRICT,
  FOREIGN KEY(tier_id) REFERENCES license_tiers(tier_id),
  FOREIGN KEY(licensee_person_id) REFERENCES people(person_id),
  FOREIGN KEY(issued_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_licenses_master ON issued_licenses(master_id);
CREATE INDEX IF NOT EXISTS idx_licenses_licensee ON issued_licenses(licensee_organization_id);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON issued_licenses(status);
CREATE INDEX IF NOT EXISTS idx_licenses_dates ON issued_licenses(start_date, end_date);

-- Organizations (museums, corporations, hotels, etc.)
CREATE TABLE IF NOT EXISTS organizations (
  organization_id TEXT PRIMARY KEY,
  organization_name TEXT NOT NULL,
  organization_type TEXT NOT NULL CHECK(organization_type IN (
    'museum',
    'hotel',
    'corporate',
    'educational',
    'retail',
    'government'
  )),

  -- Contact
  primary_contact_person_id TEXT,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,

  -- Address
  address_street TEXT,
  address_city TEXT,
  address_state TEXT,
  address_country TEXT,
  address_postal_code TEXT,

  -- Business details
  tax_id TEXT, -- EIN or VAT number
  billing_email TEXT,

  -- Relationship
  tier TEXT CHECK(tier IN ('prospect', 'active', 'premium', 'strategic')),
  lifetime_value_usd REAL DEFAULT 0,

  -- Metadata
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(primary_contact_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_orgs_type ON organizations(organization_type);
CREATE INDEX IF NOT EXISTS idx_orgs_tier ON organizations(tier);

-- License usage log (tracking actual usage)
CREATE TABLE IF NOT EXISTS license_usage_log (
  usage_id TEXT PRIMARY KEY,
  license_id TEXT NOT NULL,

  -- Usage details
  usage_type TEXT NOT NULL CHECK(usage_type IN (
    'digital_display',
    'print_produced',
    'web_published',
    'social_media',
    'tv_broadcast',
    'exhibition',
    'download',
    'api_access'
  )),
  usage_context TEXT, -- 'hotel_lobby', 'museum_gallery_3', 'corporate_website', etc.

  -- Technical metadata
  resolution TEXT, -- '1080p', '4k', '8k'
  file_accessed TEXT, -- File path or asset ID
  ip_address TEXT,
  user_agent TEXT,

  -- Compliance check
  within_terms BOOLEAN DEFAULT 1,
  violation_type TEXT, -- If within_terms=false

  -- Timestamp
  usage_timestamp TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(license_id) REFERENCES issued_licenses(license_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_usage_license ON license_usage_log(license_id);
CREATE INDEX IF NOT EXISTS idx_usage_timestamp ON license_usage_log(usage_timestamp);
CREATE INDEX IF NOT EXISTS idx_usage_type ON license_usage_log(usage_type);
CREATE INDEX IF NOT EXISTS idx_usage_violations ON license_usage_log(within_terms, license_id);

-- Subscription billing (for recurring licenses)
CREATE TABLE IF NOT EXISTS license_subscriptions (
  subscription_id TEXT PRIMARY KEY,
  license_id TEXT NOT NULL UNIQUE,

  -- Billing cycle
  billing_interval TEXT NOT NULL CHECK(billing_interval IN (
    'monthly',
    'quarterly',
    'annual'
  )),
  amount_usd REAL NOT NULL,

  -- Payment
  stripe_subscription_id TEXT, -- Stripe recurring subscription ID
  payment_method_id TEXT,

  -- Status
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN (
    'active',
    'past_due',
    'cancelled',
    'paused'
  )),
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  next_billing_date TEXT,

  -- Lifecycle
  cancelled_at TEXT,
  cancellation_reason TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(license_id) REFERENCES issued_licenses(license_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON license_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_next_billing ON license_subscriptions(next_billing_date);

-- Museum partnership proposals (from template)
CREATE TABLE IF NOT EXISTS museum_proposals (
  proposal_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,

  -- Proposal details
  proposal_title TEXT NOT NULL,
  partnership_tier TEXT CHECK(partnership_tier IN (
    'digital_exhibition', -- Tier 1
    'exhibition_print',   -- Tier 2
    'full_partnership'    -- Tier 3
  )),

  -- Proposed assets
  proposed_masters JSON, -- Array of master_ids being proposed
  arc_content_included BOOLEAN DEFAULT 0,
  custom_assets_requested BOOLEAN DEFAULT 0,

  -- Financial
  proposed_value_usd REAL,
  duration_months INTEGER,

  -- Status
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN (
    'draft',
    'sent',
    'under_review',
    'negotiating',
    'accepted',
    'declined'
  )),

  -- Document
  proposal_pdf_path TEXT,
  sent_at TEXT,
  sent_by_person_id TEXT,

  -- Response
  responded_at TEXT,
  response_notes TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
  FOREIGN KEY(sent_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_proposals_org ON museum_proposals(organization_id);
CREATE INDEX IF NOT EXISTS idx_proposals_status ON museum_proposals(status);

-- License tier seeding (standard tiers)
INSERT INTO license_tiers (tier_id, tier_name, tier_category, base_price_usd, pricing_model, rights_json, duration_days, modifications_allowed, ai_training_allowed, derivative_works_allowed, target_market, description)
VALUES
  -- Tier 1: Personal/Artist Use
  ('tier_personal', 'Personal / Artist Use', 'personal', 500.00, 'one_time',
   '{"use":["portfolio","social_media","personal_promotion"],"commercial":false}',
   NULL, 0, 0, 0, 'artists',
   'Personal promotion, portfolios, non-commercial display'),

  -- Tier 2: Print & Edition
  ('tier_print_edition', 'Print & Edition License', 'commercial', 2500.00, 'one_time',
   '{"use":["physical_reproduction","controlled_editions"],"commercial":true}',
   1825, 0, 0, 0, 'galleries',
   '5-year controlled physical reproduction rights'),

  -- Tier 3: Digital Display
  ('tier_digital_display', 'Digital Display', 'commercial', 1500.00, 'annual_subscription',
   '{"use":["website","social_media","digital_frames","streaming_galleries"],"commercial":true}',
   365, 0, 0, 0, 'brands',
   'Annual website, social media, and digital screen display'),

  -- Tier 4: Commercial/Marketing
  ('tier_commercial', 'Commercial / Marketing', 'commercial', 15000.00, 'per_asset',
   '{"use":["advertising","campaigns","product_packaging"],"commercial":true}',
   1095, 1, 0, 0, 'brands',
   'Advertising, marketing campaigns, product packaging (3 years)'),

  -- Tier 5: Museum Exhibition
  ('tier_museum', 'Museum Exhibition', 'institutional', 5000.00, 'annual_subscription',
   '{"use":["exhibition","digital_gallery","educational_display"],"commercial":false}',
   365, 0, 0, 0, 'museums',
   'Museum-grade exhibition and educational display rights'),

  -- Tier 6: Enterprise Subscription
  ('tier_enterprise', 'Enterprise Subscription', 'enterprise', 7500.00, 'annual_subscription',
   '{"use":["corporate_display","hotel_installation","office_art_program"],"commercial":true}',
   365, 0, 0, 0, 'corporates',
   'Rotating digital art for corporate environments'),

  -- Tier 7: Full Partnership (custom pricing)
  ('tier_partnership', 'Full Museum Partnership', 'institutional', 25000.00, 'custom',
   '{"use":["co_branded_exhibition","arc_content","custom_assets"],"commercial":false}',
   NULL, 1, 0, 1, 'museums',
   'Complete museum partnership with ARC Universe content and custom assets');
```

---

## 4. Service Architecture

### 4.1 LicenseService (Core)

**File**: `src/services/licensing/index.ts`

**Responsibilities**:
- Issue new licenses
- Calculate pricing (tier + custom overrides)
- Enforce license terms
- Track usage
- Handle renewals
- Terminate licenses

**Key Methods**:
```typescript
class LicenseService {
  // Issue a new license
  issueLicense(params: {
    masterId: string;
    tierId: string;
    licenseeType: string;
    licenseeOrgId?: string;
    customTerms?: object;
    issuedByPersonId: string;
  }): { ok: boolean; licenseId?: string; }

  // Check if usage is compliant
  validateUsage(licenseId: string, usageType: string): {
    allowed: boolean;
    reason?: string;
  }

  // Log actual usage
  logUsage(licenseId: string, usageDetails: object): void

  // Get active licenses for master
  getActiveLicenses(masterId: string): License[]

  // Renew subscription
  renewSubscription(subscriptionId: string): { ok: boolean; }

  // Terminate license
  terminateLicense(licenseId: string, reason: string): void
}
```

### 4.2 ContractService

**File**: `src/services/licensing/contractGenerator.ts`

**Responsibilities**:
- Generate PDF contracts from templates
- Merge license terms into contract
- Handle e-signature flow
- Store signed contracts

**Templates**:
- `templates/contracts/museum_partnership.html`
- `templates/contracts/commercial_license.html`
- `templates/contracts/enterprise_subscription.html`

### 4.3 OrganizationService

**File**: `src/services/licensing/organizations.ts`

**Responsibilities**:
- Manage museum/corporate accounts
- Track relationship tier (prospect → active → premium → strategic)
- Calculate lifetime value
- CRM-lite functionality

### 4.4 SubscriptionService

**File**: `src/services/licensing/subscriptions.ts`

**Responsibilities**:
- Create Stripe subscriptions
- Handle recurring billing
- Process renewals
- Handle cancellations
- Send renewal reminders

---

## 5. API Endpoints

### 5.1 License Management

```
POST   /licenses/issue                    # Issue new license (admin)
GET    /licenses/:license_id              # Get license details
GET    /licenses/master/:master_id        # List licenses for master asset
PATCH  /licenses/:license_id/renew        # Renew subscription
DELETE /licenses/:license_id              # Terminate license (admin)

POST   /licenses/:license_id/usage        # Log usage event
GET    /licenses/:license_id/usage        # View usage history
GET    /licenses/:license_id/validate     # Check if usage is compliant
```

### 5.2 Organizations

```
POST   /organizations                     # Create organization (admin)
GET    /organizations/:org_id             # Get organization details
GET    /organizations                     # List organizations
PATCH  /organizations/:org_id             # Update organization
GET    /organizations/:org_id/licenses    # List all licenses for org
```

### 5.3 Museum Proposals

```
POST   /museums/proposals                 # Create proposal (admin)
GET    /museums/proposals/:proposal_id    # Get proposal
PATCH  /museums/proposals/:proposal_id    # Update proposal
POST   /museums/proposals/:proposal_id/send # Send proposal to museum
GET    /museums/proposals                 # List proposals
```

### 5.4 Tiers & Pricing

```
GET    /license-tiers                     # List available tiers
GET    /license-tiers/:tier_id            # Get tier details
POST   /license-tiers/calculate-price     # Calculate custom price
```

---

## 6. Rights Enforcement Strategy

### 6.1 Technical Controls

**Resolution Tiering**:
- Serve different file resolutions based on license tier
- Watermark preview files
- Track download events

**Blockchain Logging**:
- Every license issuance → blockchain event
- Print production → blockchain log (via existing Sprint 5 infrastructure)
- Transfer of license → blockchain transfer

**Token-Gated Access**:
- Enterprise clients get ARC Coin-based access tokens
- Token required to download high-res files
- Token encodes license terms (NFT metadata)

### 6.2 Contractual Controls

**Standard Terms**:
- Liquidated damages clause ($10K-50K for violations)
- Audit rights (EFA can request proof of compliance)
- Termination clause (immediate for material breach)
- Geographic restrictions (if applicable)
- Duration limits

**Monitoring**:
- Periodic compliance audits
- Usage log review
- Public display monitoring (museums, websites)

### 6.3 Economic Controls

**Pricing Strategy**:
- Licenses priced rationally (cheaper than litigation risk)
- Renewals incentivized (60% of original fee)
- Buyouts expensive enough to discourage (5-10x lifetime license value)

**Why This Works**:
- Most institutions prefer compliance over risk
- Brand reputation matters to museums/corporations
- Legal costs of breach exceed license cost

---

## 7. Revenue Distribution

### 7.1 Royalty Splits (Leveraging Sprint 4 Revenue Service)

**Standard Split**:
- **Artist**: 60-70% of license fee
- **Platform (EFA-ARC)**: 20-30%
- **Original Collector** (if applicable): 10%

**Custom Splits**:
- Can override per master_id or license tier
- Defined in `revenue_splits` table (existing Sprint 4 infrastructure)

**Implementation**:
```typescript
// In LicenseService.issueLicense()
revenueService.processSale({
  orderId: licenseId,
  buyerPersonId: licenseePersonId,
  sellerPersonId: artistPersonId,
  masterId: masterId,
  salePrice: totalValueUsd,
  paymentReference: stripePaymentId
});
```

### 7.2 Subscription Revenue

**Recurring Billing**:
- Stripe subscription handles monthly/annual charges
- Revenue split calculated on each billing cycle
- Artist receives royalty payout monthly

---

## 8. Integration with Existing Sprints

### 8.1 Sprint 1-2: Master Assets & Metadata

**Link**: Licensed assets reference `master_assets.master_id`

**Enhancement**: Add `available_for_licensing` flag to master_assets:
```sql
ALTER TABLE master_assets ADD COLUMN available_for_licensing BOOLEAN DEFAULT 1;
ALTER TABLE master_assets ADD COLUMN base_license_price_usd REAL;
```

### 8.2 Sprint 3: Tokens

**Link**: Licenses can reference specific `tokens.token_id` if licensing a minted edition

**Enhancement**: Create "License NFTs" - tokenized licenses that are transferable
```sql
-- In tokens table, add license_id reference
ALTER TABLE tokens ADD COLUMN represents_license_id TEXT;
FOREIGN KEY(represents_license_id) REFERENCES issued_licenses(license_id);
```

### 8.3 Sprint 4: Revenue Distribution

**Link**: License fees flow through `RevenueService.processSale()`

**No changes needed** - existing infrastructure handles splits

### 8.4 Sprint 5: Blockchain

**Link**: License issuance logged on-chain via `blockchain_events` table

**Enhancement**:
```typescript
// Log license issuance on blockchain
blockchainService.logLicenseIssuance({
  licenseId,
  masterId,
  licenseeOrg,
  tierId,
  startDate,
  endDate
});
```

---

## 9. Museum Partnership Workflow

### Typical Flow:

1. **Prospect Identification**
   - Museum contacts EFA or vice versa
   - Create `organization` record
   - Status: `prospect`

2. **Proposal Creation**
   - Admin creates `museum_proposal`
   - Select partnership tier (1/2/3)
   - Choose master assets to include
   - Generate PDF from template

3. **Proposal Send**
   - Email PDF to museum contact
   - Mark proposal as `sent`
   - Track in CRM

4. **Negotiation**
   - Museum responds with questions/changes
   - Status: `under_review` → `negotiating`
   - Custom terms discussed

5. **Agreement**
   - Proposal accepted
   - Issue formal `issued_license`
   - Generate signed contract
   - Process payment (Stripe invoice)

6. **Activation**
   - License status: `active`
   - Museum gets access to digital assets
   - Usage tracking begins

7. **Renewal**
   - Annual subscription auto-renews
   - Or manual renewal negotiation

---

## 10. Subscription Billing (Stripe Integration)

### Implementation:

**Create Subscription**:
```typescript
const stripeSubscription = await stripe.subscriptions.create({
  customer: stripeCustomerId,
  items: [{ price: stripePriceId }],
  metadata: {
    license_id: licenseId,
    organization_id: orgId
  }
});

// Store in database
db.prepare(`INSERT INTO license_subscriptions ...`).run(...);
```

**Handle Webhooks** (in `src/routes/webhooks.ts`):
```typescript
// subscription.renewed
case 'invoice.payment_succeeded':
  // Renew license
  // Distribute royalties
  break;

// subscription.cancelled
case 'customer.subscription.deleted':
  // Mark license as cancelled
  // Stop asset access
  break;
```

---

## 11. Security & Compliance

### 11.1 Access Control

**Capabilities Required** (add to CAPS.md):
```
cap:licenses.issue          # Issue new licenses (admin)
cap:licenses.read           # View licenses
cap:licenses.update         # Modify licenses
cap:licenses.terminate      # Terminate licenses (admin)
cap:organizations.manage    # Manage orgs (admin)
cap:proposals.create        # Create museum proposals (admin)
```

### 11.2 Audit Trail

**Every license action logged** via `mutationGate`:
- Issuance
- Renewal
- Termination
- Usage violations

**Blockchain logging** for:
- License creation (immutable record)
- Usage events (if high-value license)
- Print production (already in Sprint 5)

---

## 12. Reporting & Analytics

### Key Metrics:

**Revenue**:
- Total licensing revenue by month
- Revenue by tier
- Revenue by organization type (museum vs corporate)
- Subscription MRR (Monthly Recurring Revenue)

**Customer**:
- Active licenses by tier
- Customer LTV (lifetime value)
- Churn rate for subscriptions
- Pipeline value (proposals in progress)

**Usage**:
- Top licensed master assets
- Compliance rate (violations / total usage)
- Geographic distribution

**Queries** (example):
```sql
-- Monthly licensing revenue
SELECT
  strftime('%Y-%m', issued_at) as month,
  SUM(total_value_usd) as revenue,
  COUNT(*) as licenses_issued
FROM issued_licenses
WHERE status = 'active'
GROUP BY month
ORDER BY month DESC;

-- Subscription MRR
SELECT SUM(amount_usd) as mrr
FROM license_subscriptions
WHERE status = 'active'
  AND billing_interval = 'monthly';
```

---

## 13. Implementation Roadmap

### Phase 1: Foundation (Week 1)
- [ ] Run migration 015 (database schema)
- [ ] Create `LicenseService` core methods
- [ ] Create `OrganizationService`
- [ ] Seed license tiers

### Phase 2: API Layer (Week 1-2)
- [ ] Implement license routes
- [ ] Implement organization routes
- [ ] Add CAPS permissions
- [ ] Register routes in server

### Phase 3: Subscriptions (Week 2)
- [ ] Integrate Stripe subscriptions
- [ ] Handle webhook events
- [ ] Implement renewal logic
- [ ] Test recurring billing

### Phase 4: Contracts & Proposals (Week 2-3)
- [ ] Create contract PDF templates
- [ ] Implement `ContractService`
- [ ] Create museum proposal routes
- [ ] Generate first test proposal

### Phase 5: Usage Tracking (Week 3)
- [ ] Implement usage logging
- [ ] Add compliance validation
- [ ] Create violation alerts
- [ ] Build usage analytics

### Phase 6: Integration & Testing (Week 4)
- [ ] Integrate with blockchain logging
- [ ] Test revenue distribution flow
- [ ] Create admin dashboard UI (future)
- [ ] Load test with sample museum partnership

---

## 14. Success Metrics

**Technical**:
- [ ] Can issue license in < 5 seconds
- [ ] Subscription renewals automated
- [ ] Usage tracking capturing 95%+ events
- [ ] Zero licensing data loss
- [ ] Contract generation < 2 seconds

**Business**:
- [ ] $100K+ in licensing pipeline
- [ ] 3+ museum partnerships active
- [ ] 10+ corporate subscriptions
- [ ] 85%+ subscription retention rate
- [ ] Artist royalties paid monthly

---

## 15. Risk Assessment & Mitigation

### Risk 1: License Enforcement

**Risk**: Clients use assets beyond license terms

**Mitigation**:
- Technical: Resolution caps, watermarking
- Contractual: Liquidated damages, termination
- Economic: Licenses cheaper than legal risk
- Monitoring: Usage log audits

### Risk 2: Subscription Churn

**Risk**: Enterprises cancel after 1 year

**Mitigation**:
- Annual billing (upfront payment)
- Multi-year discounts (10-20% off)
- Strong customer relationship management
- Demonstrate ROI (visitor engagement data)

### Risk 3: Custom Terms Complexity

**Risk**: Too many one-off deals, hard to manage

**Mitigation**:
- Encourage standard tiers
- Document custom terms in `custom_terms_json`
- Use mutation gate for all changes
- Limit custom deals to $25K+ contracts

### Risk 4: Blockchain Fees

**Risk**: Gas costs for on-chain logging

**Mitigation**:
- Only log high-value licenses (>$5K) on-chain
- Batch logging (weekly digest)
- Use Polygon (low gas) from Sprint 5
- Database is source of truth, blockchain is attestation

---

## 16. Open Questions

1. **Payment Terms**: Net-30 for enterprises? Upfront for subscriptions?
2. **Refund Policy**: Pro-rated refunds for cancelled subscriptions?
3. **Multi-Asset Licenses**: Discount for licensing 10+ masterworks?
4. **White-Label Options**: Can museums brand the digital frames/displays?
5. **API Access**: Do enterprises get programmatic access to licensed assets?
6. **Usage Caps**: Limit number of impressions/views per license?
7. **Sub-Licensing**: Can museums sublicense to touring exhibitions?

---

## 17. Next Steps

1. **Review this spec** with business stakeholders
2. **Finalize pricing** for each tier (currently estimates)
3. **Legal review** of contract templates
4. **Approve database schema** before implementation
5. **Create contract templates** (PDF/HTML)
6. **Begin Phase 1 implementation** (Week 1 tasks)

---

**End of Specification**

This document serves as the technical blueprint for the Enterprise Licensing System. All implementation should reference this spec for consistency.
