# Tier-1 Revolutionary Features - Integration Guide

## Overview

This document provides integration guidance for the 3 Tier-1 revolutionary features that make ARC-Core the inevitable choice for institutional art investment:

1. **AI-Powered Fraud Detection** - Trust at scale
2. **Museum & Gallery Loan Program** - Institutional partnerships
3. **Fractional Ownership Tokenization** - DAO governance & liquidity

---

## 1. AI-Powered Fraud Detection

### Database Setup

Run migration 079 to create fraud detection tables:

```bash
# Migration runs automatically on server start
# Or manually trigger if needed
npm run db:migrate
```

### API Integration

#### Run Fraud Scan

```bash
POST /v1/ops/fraud-detection/scan
Content-Type: application/json
Authorization: Bearer <token>

{
  "master_id": "master-123",
  "scan_type": "full"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "scan_id": "scan-456",
    "master_id": "master-123",
    "risk_score": 0.15,
    "confidence": 0.92,
    "recommended_action": "approve",
    "flags_count": 0,
    "flags": [],
    "scanned_at": "2026-02-16T10:30:00Z",
    "scan_duration_ms": 3500
  }
}
```

#### Review Queue Management

```bash
# Get pending reviews
GET /v1/ops/fraud-detection/review-queue?status=pending&limit=50

# Assign review to yourself
POST /v1/ops/fraud-detection/review-queue/{review_id}/assign

# Resolve review
POST /v1/ops/fraud-detection/review-queue/{review_id}/resolve
{
  "decision": "approve",
  "notes": "Verified with artist directly"
}
```

### Frontend Integration

```typescript
// fraud-detection.ts
export async function scanForFraud(masterId: string) {
  const response = await apiClient.post('/ops/fraud-detection/scan', {
    master_id: masterId,
    scan_type: 'full'
  });

  return response.data;
}

export async function getReviewQueue(status: string = 'pending') {
  const response = await apiClient.get(`/ops/fraud-detection/review-queue?status=${status}`);
  return response.data.reviews;
}
```

### Automated Workflow

Integrate fraud detection into artwork upload workflow:

```typescript
// After artwork uploaded
const fraudResult = await scanForFraud(masterAssetId);

if (fraudResult.risk_score < 0.30) {
  // Auto-approve
  await updateArtworkStatus(masterAssetId, 'approved');
} else if (fraudResult.risk_score < 0.85) {
  // Manual review required
  await createReviewTask(masterAssetId, fraudResult);
} else {
  // Auto-reject
  await updateArtworkStatus(masterAssetId, 'rejected');
  await notifyArtist(masterAssetId, 'High fraud risk detected');
}
```

### Configuration

Update fraud detection thresholds:

```bash
PUT /v1/ops/fraud-detection/config/auto_approve_max_risk
{
  "value": "0.25"
}
```

---

## 2. Museum & Gallery Loan Program

### Database Setup

Run migration 080 to create exhibition loan tables:

```bash
npm run db:migrate
```

### API Integration

#### Create Loan Application

```bash
POST /v1/ops/exhibition-loans
Content-Type: application/json
Authorization: Bearer <token>

{
  "master_id": "master-123",
  "borrower_institution": "Museum of Modern Art",
  "borrower_contact_name": "Jane Smith",
  "borrower_contact_email": "jane@moma.org",
  "borrower_contact_phone": "+1-212-555-0100",
  "exhibition_name": "Contemporary Masters 2026",
  "exhibition_description": "A survey of digital art pioneers",
  "exhibition_venue": "11 W 53rd St, New York, NY 10019",
  "exhibition_start_date": "2026-06-01",
  "exhibition_end_date": "2026-09-30",
  "expected_visitors": 500000,
  "exhibition_fee_usd": 50000,
  "insurance_value_usd": 1000000,
  "insurance_provider": "Lloyd's of London",
  "shipping_method": "white_glove"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "loan_id": "loan-789",
    "master_id": "master-123",
    "loan_status": "pending_approval",
    "requires_shareholder_approval": true,
    "created_at": "2026-02-16T10:30:00Z"
  }
}
```

#### Shareholder Voting (for Fractional Artworks)

```bash
# Cast vote
POST /v1/ops/exhibition-loans/{loan_id}/vote
{
  "decision": "approve",
  "notes": "Great opportunity for museum exposure"
}

# Response
{
  "ok": true,
  "data": {
    "loan_id": "loan-789",
    "voted_by": "person-456",
    "decision": "approve",
    "shares_owned": 500
  }
}
```

#### Track Exhibition Impact

```bash
POST /v1/ops/exhibition-loans/{loan_id}/impact
{
  "actual_visitors": 520000,
  "media_mentions": 45,
  "social_media_impressions": 2500000,
  "catalog_included": true,
  "pre_exhibition_value_usd": 1000000,
  "post_exhibition_value_usd": 1250000,
  "valuation_increase_pct": 25.0,
  "press_mentions": [
    {
      "publication": "New York Times",
      "date": "2026-06-15",
      "url": "https://nytimes.com/arts/..."
    }
  ],
  "impact_score": 9.5,
  "impact_notes": "Exceptional attendance, significant press coverage"
}
```

### Frontend Integration

```typescript
// exhibition-loans.ts
export async function createLoanApplication(loanData: LoanApplicationData) {
  const response = await apiClient.post('/ops/exhibition-loans', loanData);
  return response.data;
}

export async function castShareholderVote(loanId: string, decision: 'approve' | 'reject') {
  const response = await apiClient.post(`/ops/exhibition-loans/${loanId}/vote`, {
    decision
  });
  return response.data;
}

export async function getActiveLoans() {
  const response = await apiClient.get('/ops/exhibition-loans/active');
  return response.data.loans;
}
```

### Institution Management

Register institutions before creating loans:

```bash
POST /v1/ops/institutions
{
  "institution_name": "Museum of Modern Art",
  "institution_type": "museum",
  "primary_contact_name": "Jane Smith",
  "primary_contact_email": "jane@moma.org",
  "country": "United States",
  "city": "New York",
  "website_url": "https://moma.org",
  "accreditation": "AAM accredited",
  "annual_visitors": 3000000
}
```

---

## 3. Fractional Ownership Tokenization

### Smart Contract Deployment

Deploy FractionalMasterwork contract to Polygon:

```bash
# Deploy to testnet (Amoy)
cd chain
npx hardhat run scripts/deploy-fractional.ts --network amoy

# Deploy to mainnet (after testing)
npx hardhat run scripts/deploy-fractional.ts --network polygon

# Verify on PolygonScan
npx hardhat verify --network polygon <CONTRACT_ADDRESS> "ipfs://"
```

### Backend Configuration

Add to `.env`:

```bash
# Fractional Ownership
FRACTIONAL_MASTERWORK_ADDRESS=0x...  # From deployment
FRACTIONAL_MASTERWORK_NETWORK=polygon
FRACTIONAL_BLOCKCHAIN_ENABLED=true
OPERATOR_ADDRESS=0x...  # Backend operator wallet
```

### Database Setup

Run migration 081:

```bash
npm run db:migrate
```

### API Integration

#### Create Fractional Listing

```bash
POST /v1/ops/fractional-listings
Content-Type: application/json
Authorization: Bearer <token>

{
  "master_id": "master-123",
  "artist_person_id": "person-456",
  "total_shares": 10000,
  "price_per_share_usd": 10.00,
  "artist_royalty_bps": 1000,
  "platform_fee_bps": 250,
  "listing_title": "Digital Masterpiece #42 - Fractional Ownership",
  "listing_description": "Own a piece of this groundbreaking digital artwork",
  "prospectus_url": "https://cdn.arc.com/prospectus/master-123.pdf",
  "voting_enabled": true,
  "voting_quorum_pct": 50,
  "voting_period_days": 7
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "listing_id": "listing-abc",
    "share_token_id": 1,
    "masterwork_token_id": 1000000
  }
}
```

#### Launch Listing

```bash
POST /v1/ops/fractional-listings/{listing_id}/launch

# Response
{
  "ok": true,
  "data": {
    "listing_id": "listing-abc",
    "status": "active",
    "launched_at": "2026-02-16T10:30:00Z"
  }
}
```

#### Purchase Shares

```bash
POST /v1/ops/fractional-shares/purchase
{
  "listing_id": "listing-abc",
  "shares_quantity": 100,
  "wallet_address": "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb",
  "payment_method": "stripe",
  "payment_reference": "pi_3MtwBwLkdIwHu7ix0fj5fLyP"
}

# Response
{
  "ok": true,
  "data": {
    "transaction_id": "tx-def",
    "shareholder_id": "shareholder-ghi"
  }
}
```

#### Create Governance Proposal

```bash
POST /v1/ops/fractional-governance/proposals
{
  "listing_id": "listing-abc",
  "proposal_type": "exhibition_loan",
  "proposal_title": "Approve loan to MoMA for 6 months",
  "proposal_description": "The Museum of Modern Art has requested...",
  "proposal_data": {
    "museum": "Museum of Modern Art",
    "exhibition_fee_usd": 50000,
    "start_date": "2026-06-01",
    "end_date": "2026-09-30"
  }
}
```

#### Cast Vote

```bash
POST /v1/ops/fractional-governance/proposals/{proposal_id}/vote
{
  "decision": "approve",
  "notes": "Excellent museum, great exposure opportunity"
}
```

#### View My Holdings

```bash
GET /v1/ops/fractional-shares/my-holdings

# Response
{
  "ok": true,
  "data": {
    "holdings": [
      {
        "shareholder_id": "shareholder-ghi",
        "listing_id": "listing-abc",
        "master_id": "master-123",
        "shares_owned": 100,
        "ownership_pct": 1.0,
        "purchase_price_usd": 1000.00,
        "average_price_per_share_usd": 10.00,
        "total_dividends_received_usd": 87.50,
        "listing_title": "Digital Masterpiece #42"
      }
    ],
    "total": 1
  }
}
```

#### View My Dividends

```bash
GET /v1/ops/fractional-dividends/my-dividends

# Response
{
  "ok": true,
  "data": {
    "dividends": [
      {
        "dividend_id": "div-jkl",
        "distribution_type": "initial_proceeds",
        "dividend_amount_usd": 87.50,
        "payment_status": "completed",
        "paid_at": "2026-02-10T15:30:00Z"
      }
    ],
    "total": 1,
    "total_earned": 87.50,
    "total_withdrawn": 87.50,
    "total_pending": 0.00
  }
}
```

### Frontend Integration

```typescript
// fractional-ownership.ts
export async function createListing(listingData: FractionalListingData) {
  const response = await apiClient.post('/ops/fractional-listings', listingData);
  return response.data;
}

export async function purchaseShares(listingId: string, quantity: number, walletAddress: string) {
  const response = await apiClient.post('/ops/fractional-shares/purchase', {
    listing_id: listingId,
    shares_quantity: quantity,
    wallet_address: walletAddress,
    payment_method: 'stripe'
  });
  return response.data;
}

export async function getMyHoldings() {
  const response = await apiClient.get('/ops/fractional-shares/my-holdings');
  return response.data.holdings;
}

export async function createProposal(listingId: string, proposalData: ProposalData) {
  const response = await apiClient.post('/ops/fractional-governance/proposals', {
    listing_id: listingId,
    ...proposalData
  });
  return response.data;
}

export async function castVote(proposalId: string, decision: 'approve' | 'reject' | 'abstain') {
  const response = await apiClient.post(`/ops/fractional-governance/proposals/${proposalId}/vote`, {
    decision
  });
  return response.data;
}
```

### Blockchain Integration Flow

1. **Listing Creation** → Backend creates listing → Smart contract `createFractionalListing()` → Store `share_token_id` and `masterwork_token_id`
2. **Share Purchase** → Payment processed → Smart contract `purchaseShares()` → Mint ERC-1155 tokens to buyer
3. **Proposal Creation** → Backend creates proposal → Smart contract `createProposal()` → Store `blockchain_proposal_id`
4. **Vote Casting** → Backend validates → Smart contract `castVote()` → Record vote on-chain
5. **Proposal Execution** → Voting period ends → Smart contract `executeProposal()` → Update status

---

## Integration Patterns

### Sequential Integration

Integrate fraud detection → exhibition loans → fractional ownership:

```typescript
// 1. Upload artwork
const masterAssetId = await uploadArtwork(artworkData);

// 2. Run fraud scan
const fraudResult = await scanForFraud(masterAssetId);
if (fraudResult.risk_score > 0.85) {
  throw new Error('High fraud risk detected');
}

// 3. Create fractional listing (if desired)
const listing = await createListing({
  master_id: masterAssetId,
  artist_person_id: artistId,
  total_shares: 10000,
  price_per_share_usd: 10.00,
  // ...
});

// 4. Launch listing
await launchListing(listing.listing_id);

// 5. Wait for fully funded
// ... (monitor funding progress)

// 6. Create exhibition loan proposal (if museum request)
if (museumRequest) {
  const proposal = await createProposal(listing.listing_id, {
    proposal_type: 'exhibition_loan',
    proposal_title: 'Approve loan to MoMA',
    // ...
  });

  // 7. Shareholders vote
  // ... (wait for voting period)

  // 8. If approved, create loan
  if (proposalPassed) {
    await createLoanApplication(loanData);
  }
}
```

### Event-Driven Integration

Use webhooks or event listeners for real-time updates:

```typescript
// Fraud detection complete
onFraudScanComplete(async (event) => {
  if (event.risk_score < 0.30) {
    await notifyUser(event.master_id, 'Artwork approved!');
  } else {
    await notifyReviewTeam(event.master_id, 'Manual review required');
  }
});

// Listing fully funded
onListingFullyFunded(async (event) => {
  await notifyShareholders(event.listing_id, 'Congratulations! Listing fully funded.');
  await distributeInitialProceeds(event.listing_id);
});

// Proposal passed
onProposalPassed(async (event) => {
  if (event.proposal_type === 'exhibition_loan') {
    await createLoanFromProposal(event.proposal_id);
  }
});
```

---

## Testing

### Unit Tests

Run backend unit tests:

```bash
npm test
```

### Smart Contract Tests

Run Hardhat tests:

```bash
cd chain
npx hardhat test
```

### Integration Tests

Test complete workflows:

```bash
npm run test:integration
```

### End-to-End Tests

Test via API:

```bash
# 1. Create test artwork
curl -X POST http://localhost:3000/v1/ops/fractional-listings \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{...}'

# 2. Purchase shares
curl -X POST http://localhost:3000/v1/ops/fractional-shares/purchase \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{...}'

# 3. Create proposal
curl -X POST http://localhost:3000/v1/ops/fractional-governance/proposals \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{...}'
```

---

## Monitoring

### Metrics to Track

1. **Fraud Detection**:
   - Scans per day
   - Average risk score
   - False positive rate
   - Review queue backlog

2. **Exhibition Loans**:
   - Active loans count
   - Exhibition fees collected
   - Valuation boost (average)
   - Insurance claims filed

3. **Fractional Ownership**:
   - Active listings count
   - Total funding raised
   - Unique shareholders
   - Dividend distributions

### Alerting

Configure alerts for:
- Fraud scan failures
- Operator wallet balance < 1 MATIC
- Listing funding stalled > 30 days
- Proposal voting participation < 25%

---

## Production Checklist

### Pre-Launch
- [ ] Run all database migrations (079, 080, 081)
- [ ] Deploy FractionalMasterwork contract to Polygon mainnet
- [ ] Verify contract on PolygonScan
- [ ] Grant OPERATOR_ROLE to backend wallet
- [ ] Configure environment variables
- [ ] Run integration tests
- [ ] Set up monitoring dashboards

### Launch
- [ ] Enable fraud detection in production
- [ ] Launch 3 pilot fractional listings
- [ ] Partner with 5 institutions for exhibition loans
- [ ] Monitor metrics for 1 week
- [ ] Collect user feedback

### Post-Launch
- [ ] Optimize ML fraud detection models
- [ ] Expand institution partnerships
- [ ] Add secondary market for shares
- [ ] Implement advanced governance features

---

## Support

For questions or issues:
- **Documentation**: https://docs.arc-core.com
- **API Reference**: https://api.arc-core.com/docs
- **Discord**: https://discord.gg/arc-core
- **Email**: support@arc-core.com

---

*Last updated: 2026-02-16*
