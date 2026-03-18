# EFA Global Print Fulfillment Network
## Technical Specification & Architecture Design

**Version**: 1.0
**Date**: 2026-02-05
**Status**: Design Phase (schema foundations implemented)
**Business Impact**: Critical - Global scalability + high-margin print revenue

---

## 1. Executive Summary

The Global Print Fulfillment Network transforms EFA from a Florida-based print lab into a **distributed, international production ecosystem**. By connecting the EFA Master Lab (optical certification authority) with a network of certified global print partners, we enable:

- **Fast local fulfillment** (2-5 day delivery worldwide)
- **Reduced shipping costs** (50-70% savings)
- **Consistent museum-grade quality** (EFA Optical Precision Output Standard)
- **Blockchain-verified authenticity** (every print logged on-chain)
- **Automated artist royalties** (via existing Sprint 4 revenue service)
- **Real-time analytics** (demand by geography, edition tracking)

**Core Principle**: EFA Master Lab is the **truth source** for all master files, certifications, and edition rules. Global partners are **execution nodes** that replicate EFA quality standards at scale.

Implementation status (arc-core):
- Schema foundations are implemented in `db/migrations/024_global_print_network.sql`.
- Routing engine + partner API integrations + department tooling are planned (see `docs/FULFILLMENT-DEPARTMENT.md`).

---

## 2. System Architecture Overview

### 2.1 Three-Layer Network Structure

```
┌────────────────────────────────────────────────────────────┐
│           LAYER 1: EFA MASTER LAB (Core Hub)              │
├────────────────────────────────────────────────────────────┤
│  • Optical capture & certification (Sprint 1-2)           │
│  • Master file creation (color-calibrated TIFF)           │
│  • Edition rules & metadata (Sprint 3)                    │
│  • Reference proofs & quality benchmarks                   │
│  • Partner certification & compliance audits               │
└────────────────────────────────────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────────┐
│      LAYER 2: DISTRIBUTED ORDER ROUTING SYSTEM            │
├────────────────────────────────────────────────────────────┤
│  • Geographic routing (closest partner to buyer)          │
│  • Capacity management (partner availability)             │
│  • Cost optimization (partner pricing comparison)         │
│  • Quality enforcement (only EFA-certified partners)      │
│  • Blockchain logging (every print event on-chain)        │
│  • Webhook orchestration (partner status updates)         │
└────────────────────────────────────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────────┐
│    LAYER 3: CERTIFIED GLOBAL PRINT PARTNERS               │
├────────────────────────────────────────────────────────────┤
│  • Museum-grade equipment (Epson P-series, Canon Pro)     │
│  • Archival materials (Moab, Canson, Hahnemühle)         │
│  • Color-calibrated workflows (<2ΔE tolerance)           │
│  • API integration (order submission, status, tracking)   │
│  • EFA packaging standards (certificate + QR/NFC tag)    │
└────────────────────────────────────────────────────────────┘
```

### 2.2 Integration with Existing System (Sprints 1-5)

**Extends Existing Infrastructure**:
- ✅ **Sprint 1** (Capture): Uses master files from `asset_files` table
- ✅ **Sprint 2.75** (Certification): Links to `optical_certifications` table
- ✅ **Sprint 3** (Tokens): Enforces edition limits via `tokens` table
- ✅ **Sprint 4** (Revenue): Auto-distributes print margins via `RevenueService`
- ✅ **Sprint 5** (Blockchain): Logs print events on Polygon Amoy

**New Components**:
- Partner management (onboarding, certification, capacity)
- Routing engine (geographic + cost + quality logic)
- Partner API integrations (webhooks, order submission)
- Quality audit system (proof matching, compliance tracking)

---

## 3. Database Schema Design

### Migration 024: Global Print Fulfillment Network

```sql
-- Migration 024: Global Print Fulfillment Network
-- Extends Sprint 1 print system for distributed partners

-- Print partners (global fulfillment nodes)
CREATE TABLE IF NOT EXISTS print_partners (
  partner_id TEXT PRIMARY KEY,
  partner_code TEXT NOT NULL UNIQUE, -- 'efa_master', 'partner_nyc', 'partner_ldn', etc.
  partner_name TEXT NOT NULL,
  partner_type TEXT NOT NULL CHECK(partner_type IN (
    'master_lab',      -- EFA Master Lab (Florida)
    'certified_partner', -- External certified partner
    'trial_partner'    -- Partner in certification trial period
  )),

  -- Location
  country TEXT NOT NULL,
  city TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  postal_code TEXT,
  timezone TEXT DEFAULT 'UTC',
  latitude REAL, -- For geographic routing
  longitude REAL,

  -- Capabilities
  capabilities_json TEXT NOT NULL, -- JSON: supported sizes, papers, finishes
  max_daily_capacity INTEGER DEFAULT 50,
  current_capacity INTEGER DEFAULT 50, -- Updates in real-time
  supports_rush_orders BOOLEAN DEFAULT 0,
  supports_custom_sizes BOOLEAN DEFAULT 0,

  -- Quality certification
  certification_status TEXT NOT NULL DEFAULT 'pending' CHECK(certification_status IN (
    'pending',
    'trial',
    'certified',
    'suspended',
    'revoked'
  )),
  certified_at TEXT,
  certified_by_person_id TEXT,
  certification_expires_at TEXT,

  -- Quality metrics
  color_accuracy_delta_e REAL, -- Must be <2ΔE to maintain certification
  qc_pass_rate REAL DEFAULT 0, -- Historical QC pass rate (0-1)
  on_time_delivery_rate REAL DEFAULT 0, -- % of orders shipped on time
  defect_rate REAL DEFAULT 0, -- % of orders with defects

  -- API integration
  api_endpoint TEXT, -- https://partner-api.example.com/v1/orders
  api_key_encrypted TEXT, -- Encrypted API key for partner submissions
  webhook_url TEXT, -- EFA webhook endpoint for partner to send status updates
  webhook_secret TEXT, -- HMAC secret for webhook verification

  -- Pricing
  base_cost_multiplier REAL DEFAULT 1.0, -- Partner pricing vs EFA Master Lab
  pricing_json TEXT, -- JSON: cost per size/paper combination

  -- Operational status
  is_active BOOLEAN DEFAULT 1,
  is_accepting_orders BOOLEAN DEFAULT 1,
  maintenance_mode BOOLEAN DEFAULT 0,

  -- Contact
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  primary_contact_person TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by_person_id TEXT NOT NULL,

  FOREIGN KEY(certified_by_person_id) REFERENCES people(person_id),
  FOREIGN KEY(created_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_partners_status ON print_partners(certification_status);
CREATE INDEX IF NOT EXISTS idx_partners_country ON print_partners(country);
CREATE INDEX IF NOT EXISTS idx_partners_active ON print_partners(is_active, is_accepting_orders);

-- Partner certifications (quality audits)
CREATE TABLE IF NOT EXISTS partner_certifications (
  certification_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Certification process
  audit_type TEXT NOT NULL CHECK(audit_type IN (
    'initial',      -- First-time certification
    'renewal',      -- Annual renewal
    'spot_check',   -- Random quality audit
    'complaint'     -- Audit triggered by customer complaint
  )),
  audit_date TEXT NOT NULL,
  audited_by_person_id TEXT NOT NULL,

  -- Test print results
  test_print_order_ids TEXT, -- JSON array of order_ids used for testing
  color_accuracy_delta_e REAL NOT NULL,
  texture_match_score REAL CHECK(texture_match_score BETWEEN 0 AND 1),
  paper_quality_score REAL CHECK(paper_quality_score BETWEEN 0 AND 1),
  packaging_quality_score REAL CHECK(packaging_quality_score BETWEEN 0 AND 1),

  -- Overall result
  overall_score REAL NOT NULL CHECK(overall_score BETWEEN 0 AND 1),
  pass_threshold REAL DEFAULT 0.85,
  passed BOOLEAN NOT NULL,

  -- Notes & recommendations
  defects_found TEXT, -- JSON array of defect descriptions
  recommendations TEXT,
  auditor_notes TEXT,

  -- Decision
  decision TEXT NOT NULL CHECK(decision IN (
    'certified',
    'certified_with_conditions',
    'failed',
    'requires_recertification'
  )),
  next_audit_date TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,
  FOREIGN KEY(audited_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_certifications_partner ON partner_certifications(partner_id);
CREATE INDEX IF NOT EXISTS idx_certifications_date ON partner_certifications(audit_date);
CREATE INDEX IF NOT EXISTS idx_certifications_passed ON partner_certifications(passed);

-- Extend print_orders to support partner routing
ALTER TABLE print_orders ADD COLUMN partner_id TEXT;
ALTER TABLE print_orders ADD COLUMN routing_decision_json TEXT; -- JSON: why this partner was chosen
ALTER TABLE print_orders ADD COLUMN partner_order_id TEXT; -- Partner's internal order ID
ALTER TABLE print_orders ADD COLUMN partner_status TEXT; -- Partner's reported status
ALTER TABLE print_orders ADD COLUMN partner_tracking_number TEXT; -- Carrier tracking from partner

CREATE INDEX IF NOT EXISTS idx_orders_partner ON print_orders(partner_id);

-- Partner capacity tracking (real-time)
CREATE TABLE IF NOT EXISTS partner_capacity_log (
  log_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Capacity snapshot
  max_capacity INTEGER NOT NULL,
  current_capacity INTEGER NOT NULL,
  orders_in_queue INTEGER NOT NULL,
  orders_in_production INTEGER NOT NULL,

  -- Timestamp
  snapshot_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_capacity_partner ON partner_capacity_log(partner_id);
CREATE INDEX IF NOT EXISTS idx_capacity_time ON partner_capacity_log(snapshot_at);

-- Partner pricing (cached)
CREATE TABLE IF NOT EXISTS partner_pricing (
  pricing_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Print specification
  print_size TEXT NOT NULL, -- 'letter', 'poster', '24x36', etc.
  paper_type TEXT NOT NULL, -- 'glossy', 'matte', 'canvas', etc.
  finish TEXT, -- 'standard', 'museum_grade', etc.

  -- Pricing
  base_cost_usd REAL NOT NULL,
  cost_per_unit_usd REAL NOT NULL, -- Bulk discount tier 1
  cost_per_10_units_usd REAL, -- Bulk discount tier 2
  cost_per_50_units_usd REAL, -- Bulk discount tier 3

  -- Timing
  standard_turnaround_days INTEGER DEFAULT 5,
  rush_turnaround_days INTEGER, -- If rush available
  rush_surcharge_percentage REAL, -- e.g., 0.50 = 50% extra

  -- Validity
  effective_date TEXT NOT NULL,
  expires_at TEXT,
  is_active BOOLEAN DEFAULT 1,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pricing_partner ON partner_pricing(partner_id);
CREATE INDEX IF NOT EXISTS idx_pricing_spec ON partner_pricing(print_size, paper_type);
CREATE INDEX IF NOT EXISTS idx_pricing_active ON partner_pricing(is_active, effective_date);

-- Partner webhooks (incoming status updates)
CREATE TABLE IF NOT EXISTS partner_webhook_log (
  webhook_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Webhook payload
  event_type TEXT NOT NULL, -- 'order.received', 'order.printing', 'order.shipped', etc.
  payload_json TEXT NOT NULL, -- Full webhook payload (for debugging)
  signature TEXT, -- HMAC signature for verification

  -- Mapped to ARC
  print_order_id TEXT, -- Mapped to our order_id
  partner_order_id TEXT, -- Partner's order ID
  status_mapped TEXT, -- Mapped to our print_orders.status

  -- Processing
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  processed BOOLEAN DEFAULT 0,
  processed_at TEXT,
  error_message TEXT,

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,
  FOREIGN KEY(print_order_id) REFERENCES print_orders(order_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_webhooks_partner ON partner_webhook_log(partner_id);
CREATE INDEX IF NOT EXISTS idx_webhooks_processed ON partner_webhook_log(processed);
CREATE INDEX IF NOT EXISTS idx_webhooks_order ON partner_webhook_log(print_order_id);

-- Print certificates (physical print authenticity)
CREATE TABLE IF NOT EXISTS print_certificates (
  certificate_id TEXT PRIMARY KEY,
  certificate_number TEXT NOT NULL UNIQUE, -- EFA-PRT-2024-00123
  print_order_id TEXT NOT NULL UNIQUE,

  -- What was printed
  master_id TEXT NOT NULL,
  token_id TEXT, -- If token-linked physical
  edition_number INTEGER, -- e.g., 5/100
  edition_size INTEGER,

  -- Print details
  print_size TEXT NOT NULL,
  paper_type TEXT NOT NULL,
  finish TEXT,
  produced_by_partner_id TEXT NOT NULL,
  produced_at TEXT NOT NULL,
  produced_at_location TEXT, -- Partner's city/country

  -- Quality verification
  qc_passed BOOLEAN NOT NULL,
  qc_inspector_person_id TEXT,
  qc_notes TEXT,

  -- Blockchain linkage
  blockchain_tx_hash TEXT, -- On-chain certificate log
  ipfs_metadata_uri TEXT, -- IPFS-stored certificate metadata

  -- Certificate file
  certificate_pdf_path TEXT, -- Path to generated PDF certificate
  qr_code_data TEXT, -- QR code content for verification
  nfc_tag_id TEXT, -- NFC tag ID (if embedded)

  -- Ownership
  owner_person_id TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(print_order_id) REFERENCES print_orders(order_id) ON DELETE RESTRICT,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE RESTRICT,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE SET NULL,
  FOREIGN KEY(produced_by_partner_id) REFERENCES print_partners(partner_id),
  FOREIGN KEY(qc_inspector_person_id) REFERENCES people(person_id),
  FOREIGN KEY(owner_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_certificates_order ON print_certificates(print_order_id);
CREATE INDEX IF NOT EXISTS idx_certificates_master ON print_certificates(master_id);
CREATE INDEX IF NOT EXISTS idx_certificates_owner ON print_certificates(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_certificates_blockchain ON print_certificates(blockchain_tx_hash);

-- Seed EFA Master Lab as first partner
INSERT INTO print_partners (
  partner_id, partner_code, partner_name, partner_type,
  country, city, timezone,
  capabilities_json, max_daily_capacity,
  certification_status, certified_at,
  is_active, is_accepting_orders,
  contact_email, created_by_person_id
) VALUES (
  'partner_efa_master',
  'efa_master',
  'EFA Optical Precision Lab (Master Hub)',
  'master_lab',
  'US',
  'Florida',
  'America/New_York',
  '{"sizes":["letter","poster","24x36","40x60"],"papers":["matte","glossy","canvas","metallic"],"finishes":["standard","museum_grade"]}',
  100,
  'certified',
  datetime('now'),
  1,
  1,
  'lab@efa-arc.com',
  'platform'
);
```

---

## 4. Service Architecture

### 4.1 PartnerService (Core)

**File**: `src/services/printing/partnerService.ts`

**Responsibilities**:
- Partner onboarding & certification tracking
- Capacity management (real-time updates)
- Quality audit orchestration
- Partner API integration

**Key Methods**:
```typescript
class PartnerService {
  // Onboard new partner
  onboardPartner(params: {
    partnerName: string;
    country: string;
    city: string;
    contactEmail: string;
    capabilities: object;
    apiEndpoint: string;
    apiKey: string;
  }): { ok: boolean; partnerId?: string; }

  // Certify partner (after quality audit)
  certifyPartner(partnerId: string, auditResults: object): void

  // Update capacity (called periodically or via webhook)
  updateCapacity(partnerId: string, currentCapacity: number): void

  // Get available partners for order
  getAvailablePartners(filters: {
    country?: string;
    printSize: string;
    paperType: string;
    quantity: number;
  }): Partner[]

  // Check partner status
  isPartnerEligible(partnerId: string): boolean

  // Suspend/revoke certification
  suspendPartner(partnerId: string, reason: string): void
}
```

### 4.2 RoutingEngine

**File**: `src/services/printing/routingEngine.ts`

**Responsibilities**:
- Geographic routing (closest partner to shipping address)
- Cost optimization (compare partner pricing)
- Quality enforcement (only certified partners)
- Capacity-aware routing (skip full partners)
- Load balancing (distribute across partners)

**Key Methods**:
```typescript
class RoutingEngine {
  // Select optimal partner for order
  selectPartner(params: {
    shippingAddress: Address;
    printSize: string;
    paperType: string;
    finish: string;
    quantity: number;
    rushOrder?: boolean;
  }): {
    ok: boolean;
    partnerId?: string;
    estimatedCost?: number;
    estimatedDays?: number;
    routingReason?: string; // Why this partner was chosen
  }

  // Calculate routing score (0-1, higher is better)
  private calculateRoutingScore(partner: Partner, order: Order): number {
    // Factors:
    // - Geographic distance (30% weight)
    // - Cost efficiency (25% weight)
    // - Quality score (25% weight)
    // - Capacity availability (15% weight)
    // - On-time delivery rate (5% weight)
  }

  // Get shipping distance estimate
  private getShippingDistance(partnerLocation: LatLong, shippingAddress: Address): number

  // Get estimated delivery days
  getEstimatedDelivery(partnerId: string, shippingAddress: Address): number
}
```

### 4.3 PartnerAPIService

**File**: `src/services/printing/partnerAPI.ts`

**Responsibilities**:
- Submit orders to partner APIs
- Poll partner status (for partners without webhooks)
- Handle partner webhooks (status updates)
- Map partner statuses to ARC statuses

**Key Methods**:
```typescript
class PartnerAPIService {
  // Submit order to partner
  async submitOrder(partnerId: string, order: PrintOrder): Promise<{
    ok: boolean;
    partnerOrderId?: string;
    estimatedShipDate?: string;
    error?: string;
  }>

  // Get order status from partner
  async getOrderStatus(partnerId: string, partnerOrderId: string): Promise<{
    status: string;
    trackingNumber?: string;
    estimatedDelivery?: string;
  }>

  // Handle incoming webhook from partner
  handleWebhook(partnerId: string, payload: object, signature: string): void

  // Verify webhook signature (HMAC)
  private verifyWebhookSignature(partnerId: string, payload: object, signature: string): boolean

  // Map partner status to ARC status
  private mapPartnerStatus(partnerStatus: string): string {
    // Partner-specific mapping (each partner may use different status names)
  }
}
```

### 4.4 CertificateService

**File**: `src/services/printing/certificateService.ts`

**Responsibilities**:
- Generate physical print certificates (PDF)
- Create QR/NFC verification codes
- Log certificate on blockchain (via Sprint 5)
- Generate IPFS metadata for certificate

**Key Methods**:
```typescript
class CertificateService {
  // Generate certificate for print order
  generateCertificate(printOrderId: string): {
    ok: boolean;
    certificateId?: string;
    certificateNumber?: string;
    pdfPath?: string;
    qrCodeData?: string;
  }

  // Verify certificate authenticity (by QR code or cert number)
  verifyCertificate(certificateNumber: string): {
    valid: boolean;
    printDetails?: object;
    blockchainVerified?: boolean;
  }

  // Log certificate on blockchain
  async logCertificateOnChain(certificateId: string): Promise<{
    ok: boolean;
    txHash?: string;
  }>
}
```

---

## 5. API Endpoints

### 5.1 Partner Management (Admin)

```
POST   /print-network/partners                  # Onboard new partner
GET    /print-network/partners/:partner_id      # Get partner details
GET    /print-network/partners                  # List all partners
PATCH  /print-network/partners/:partner_id      # Update partner
DELETE /print-network/partners/:partner_id      # Deactivate partner

POST   /print-network/partners/:partner_id/certify     # Certify partner after audit
POST   /print-network/partners/:partner_id/suspend     # Suspend certification
POST   /print-network/partners/:partner_id/revoke      # Revoke certification

GET    /print-network/partners/:partner_id/capacity    # View capacity
PATCH  /print-network/partners/:partner_id/capacity    # Update capacity

GET    /print-network/partners/:partner_id/orders      # View partner's orders
GET    /print-network/partners/:partner_id/metrics     # Quality metrics
```

### 5.2 Partner Certifications

```
POST   /print-network/certifications                      # Create audit record
GET    /print-network/certifications/:certification_id   # Get audit details
GET    /print-network/certifications                      # List audits
PATCH  /print-network/certifications/:certification_id   # Update audit
```

### 5.3 Routing & Order Submission

```
POST   /print-network/route-order        # Get recommended partner for order
POST   /print-network/submit-order       # Submit order to partner (via routing engine)
GET    /print-network/orders/:order_id   # Get order status (includes partner updates)
```

### 5.4 Partner Webhooks (Public, Partner-Facing)

```
POST   /webhooks/print-partner/:partner_id    # Receive status updates from partner
```

### 5.5 Print Certificates (Public)

```
GET    /certificates/print/:certificate_number        # View certificate details
GET    /certificates/print/:certificate_number/pdf    # Download PDF
POST   /certificates/print/verify                     # Verify certificate authenticity
```

---

## 6. Partner Integration Workflow

### 6.1 Partner Onboarding

**Step 1: Partner Application**
- Partner contacts EFA with interest
- Admin creates partner record (`POST /print-network/partners`)
- Status: `pending`, Type: `trial_partner`

**Step 2: Initial Setup**
- EFA provides master test files
- Partner configures equipment and ICC profiles
- Partner produces test prints

**Step 3: Quality Audit**
- Partner ships test prints to EFA Master Lab
- EFA QC team compares against reference proofs
- Audit recorded in `partner_certifications` table
- Measurements: color accuracy (ΔE), texture match, paper quality

**Step 4: Certification Decision**
- Pass threshold: 0.85 overall score
- Color accuracy: <2ΔE required
- If passed: Status → `certified`, Type → `certified_partner`
- If failed: Provide recommendations, re-audit after corrections

**Step 5: API Integration**
- Partner provides API endpoint + authentication
- EFA tests order submission + webhook delivery
- Partner added to routing engine

**Step 6: Activation**
- Partner status: `is_active = true`, `is_accepting_orders = true`
- Partner capacity set (e.g., 50 orders/day)
- Partner starts receiving orders via routing engine

### 6.2 Order Fulfillment Flow

**For Orders Routed to External Partner**:

```
1. Customer adds print to cart (marketplace)
   ↓
2. Checkout completes, order settled
   ↓
3. Print fulfillment intent created (print_fulfillment_queue)
   ↓
4. Routing engine selects optimal partner
   - Consider: geography, cost, quality, capacity
   - Store decision in routing_decision_json
   ↓
5. PartnerAPIService submits order to partner
   - POST to partner's API endpoint
   - Include master file URL (secure, time-limited)
   - Include print specs (size, paper, finish)
   - Include certificate metadata
   ↓
6. Partner acknowledges receipt
   - Returns partner_order_id
   - Store in print_orders.partner_order_id
   ↓
7. Partner produces print
   - Downloads master file from EFA CDN
   - Prints using EFA-certified workflow
   - Applies QC checks
   - Generates certificate (from EFA template)
   - Packages with QR/NFC tag
   ↓
8. Partner ships order
   - Sends webhook: {"event": "order.shipped", "tracking": "..."}
   - EFA updates print_orders.status = 'shipped'
   ↓
9. Customer receives print
   - Scans QR code to verify certificate
   - Blockchain verification confirms authenticity
   ↓
10. Partner reports completion
   - Sends webhook: {"event": "order.completed"}
   - EFA updates print_orders.status = 'completed'
   - Revenue distributed (artist royalty + partner payment)
```

**For Orders Routed to EFA Master Lab**:
- Uses existing Sprint 1 internal workflow
- No partner API submission
- EFA QC team handles print/QC/ship

---

## 7. Quality Enforcement & Compliance

### 7.1 Partner Certification Requirements

**Equipment Standards**:
- Epson SureColor P-series (P600, P800, P9000) OR Canon imagePROGRAF PRO
- Color-calibrated monitor (hardware calibration, <2ΔE)
- X-Rite i1 or similar spectrophotometer
- Climate-controlled facility (60-70°F, 40-50% humidity)

**Material Standards**:
- Archival inks (pigment-based, OEM or equivalent)
- Archival papers (Moab Entrada, Canson Infinity, Hahnemühle Photo Rag)
- Acid-free packaging materials

**Process Standards**:
- ICC profile matching (EFA provides custom profiles)
- Nozzle check before every print
- Visual QC inspection (compare to reference proof)
- Color verification (spot check with colorimeter)
- Certificate inclusion (EFA-provided template)

### 7.2 Ongoing Compliance

**Continuous Monitoring**:
- QC pass rate tracked per partner
- Customer complaints logged
- On-time delivery rate measured
- Random spot audits (EFA orders test print, evaluates quality)

**Audit Triggers**:
- Annual renewal (mandatory)
- QC pass rate drops below 90%
- 3+ customer complaints in 30 days
- On-time delivery below
