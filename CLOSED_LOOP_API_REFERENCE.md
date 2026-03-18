# Founder Closed-Loop API Reference

## Overview
This document maps the 10-step Founder Closed-Loop test to the backend API endpoints. All endpoints are now implemented and ready for testing.

**Status: Backend 100% Complete ✅**

---

## Step 1: Upload/Import Archive Image

### Upload Media File
```http
POST /ops/media/upload
Authorization: Bearer {token}
Content-Type: multipart/form-data
Required Capability: cap:ops.media.create

Body: file (JPEG, PNG, or TIFF, max 100MB)

Response:
{
  "ok": true,
  "message": "File uploaded successfully",
  "data": {
    "file_id": "uuid",
    "original_filename": "image.jpg",
    "stored_filename": "uuid.jpg",
    "mime_type": "image/jpeg",
    "file_size_bytes": 12345678,
    "uploaded_at": "2026-02-05T12:00:00.000Z"
  }
}
```

### Attach Media to Master Asset
```http
POST /ops/master-assets/{master_id}/attach-media
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:ops.media.update

Body:
{
  "file_id": "uuid",
  "role": "primary"  // or "thumbnail", "derivative", "proof"
}

Response:
{
  "ok": true,
  "message": "Media attached to master asset",
  "data": {
    "attachment_id": "uuid",
    "master_id": "uuid",
    "file_id": "uuid",
    "media_role": "primary"
  }
}
```

---

## Step 2: Create Master Asset

```http
POST /ops/master-assets
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:ops.master_assets.create

Body:
{
  "creator_person_id": "uuid",
  "title": "Artwork Title",
  "description": "Description",
  "medium": "Photography",
  "dimensions": "24x36 inches",
  "year_created": 2026,
  "edition_size": 100
}

Response:
{
  "ok": true,
  "message": "Master asset created",
  "data": {
    "master_id": "uuid",
    "state": "draft",
    ...
  }
}
```

---

## Step 3: Create Optical Certificate

```http
POST /ops/certifications
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:ops.certifications.create

Body:
{
  "master_id": "uuid",
  "certification_type": "optical",
  "verified_by_person_id": "uuid",
  "verification_notes": "Visual inspection passed"
}

Response:
{
  "ok": true,
  "message": "Certification created",
  "data": {
    "cert_id": "uuid",
    "certification_number": "CERT-2026-001",
    ...
  }
}
```

### Mark Master as Certified
```http
PATCH /ops/master-assets/{master_id}/certify
Authorization: Bearer {token}
Required Capability: cap:ops.master_assets.update

Response:
{
  "ok": true,
  "message": "Master asset certified",
  "data": {
    "master_id": "uuid",
    "state": "certified",
    ...
  }
}
```

---

## Step 4: Generate AI Metadata

```http
POST /ops/arc-meta/{master_id}/generate
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:ops.arc_meta.create

Body:
{
  "model": "gpt-4",
  "custom_prompt": "optional"
}

Response:
{
  "ok": true,
  "message": "ARC-META generated",
  "data": {
    "master_id": "uuid",
    "metadata": {
      "title": "...",
      "description": "...",
      "tags": ["..."],
      ...
    }
  }
}
```

---

## Step 5: Create Token Listing

### Create Tokens (Batch)
```http
POST /ops/tokens/batch
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:ops.tokens.create

Body:
{
  "master_id": "uuid",
  "count": 100,
  "tier": "standard"
}

Response:
{
  "ok": true,
  "message": "Tokens created",
  "data": {
    "created_count": 100,
    "tokens": [...]
  }
}
```

### Create Listing
```http
POST /ops/listings
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:ops.listings.create

Body:
{
  "token_id": "uuid",
  "seller_person_id": "uuid",
  "list_price_usd": 150.00
}

Response:
{
  "ok": true,
  "message": "Listing created",
  "data": {
    "listing_id": "uuid",
    "status": "active",
    ...
  }
}
```

---

## Step 6: Archive/Lock Master Asset

### Calculate Content Fingerprint
```http
POST /ops/master-assets/{master_id}/calculate-fingerprint
Authorization: Bearer {token}
Required Capability: cap:ops.archive.admin

Response:
{
  "ok": true,
  "message": "Fingerprint calculated",
  "data": {
    "master_id": "uuid",
    "content_fingerprint": "sha256:abc123...",
    "calculated_at": "2026-02-05T12:00:00.000Z"
  }
}
```

### Lock/Archive Master Asset (Immutable)
```http
POST /ops/master-assets/{master_id}/archive
Authorization: Bearer {token}
Required Capability: cap:ops.archive.admin

Response:
{
  "ok": true,
  "message": "Master asset archived and locked",
  "data": {
    "master_id": "uuid",
    "is_archived": true,
    "archived_at": "2026-02-05T12:00:00.000Z",
    "content_fingerprint": "sha256:abc123...",
    "provenance_event_id": "uuid"
  }
}
```

### Check Archive Status
```http
GET /ops/master-assets/{master_id}/archive-status
Authorization: Bearer {token}
Required Capability: cap:ops.archive.read

Response:
{
  "ok": true,
  "data": {
    "master_id": "uuid",
    "is_certified": true,
    "is_archived": true,
    "has_fingerprint": true,
    "content_fingerprint": "sha256:abc123...",
    "archived_at": "2026-02-05T12:00:00.000Z",
    "provenance_events": [...]
  }
}
```

---

## Step 7: Checkout

### Create Cart
```http
POST /marketplace/cart
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:marketplace.cart.create

Response:
{
  "ok": true,
  "message": "Cart created",
  "data": {
    "cart_id": "uuid",
    ...
  }
}
```

### Add Item to Cart
```http
POST /marketplace/cart/{cart_id}/items
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:marketplace.cart.update

Body:
{
  "listing_id": "uuid",
  "quantity": 1
}
```

### Create Checkout Session
```http
POST /marketplace/checkout
Authorization: Bearer {token}
Content-Type: application/json
Required Capability: cap:marketplace.checkout.create

Body:
{
  "cart_id": "uuid",
  "shipping_address": {
    "name": "...",
    "line1": "...",
    "city": "...",
    "state": "...",
    "postal_code": "...",
    "country": "US"
  }
}

Response:
{
  "ok": true,
  "message": "Checkout session created",
  "data": {
    "checkout_id": "uuid",
    "stripe_session_url": "https://checkout.stripe.com/...",
    ...
  }
}
```

### Complete Checkout (after Stripe payment)
```http
POST /marketplace/checkout/{checkout_id}/complete
Authorization: Bearer {token}
Required Capability: cap:marketplace.checkout.update

Response:
{
  "ok": true,
  "message": "Order completed",
  "data": {
    "order_id": "uuid",
    "order_number": "ORD-2026-001",
    ...
  }
}
```

---

## Step 8: Mint NFT (Async Queue)

NFT minting happens automatically via background queue. Check status:

```http
GET /blockchain/status/{token_id}
Authorization: Public (no token required)

Response:
{
  "ok": true,
  "data": {
    "token_id": "uuid",
    "blockchain_status": "minted",
    "contract_address": "0x...",
    "token_id_on_chain": "123",
    "transaction_hash": "0x...",
    "minted_at": "2026-02-05T12:00:00.000Z"
  }
}
```

Manual mint trigger (admin only):
```http
POST /blockchain/mint/{token_id}
Authorization: Bearer {token}
Required Capability: cap:ops.blockchain.admin
```

---

## Step 9: Create Print Job

Print jobs are created automatically on order completion. Check status:

```http
GET /lab/queue
Authorization: Bearer {token}
Required Capability: cap:lab.queue.read

Response:
{
  "ok": true,
  "data": {
    "queue": [
      {
        "queue_id": "uuid",
        "status": "pending",
        "token_id": "uuid",
        "order_id": "uuid",
        ...
      }
    ]
  }
}
```

### Lab Workflow
```http
POST /lab/queue/{queue_id}/claim
POST /lab/queue/{queue_id}/start-printing
POST /lab/queue/{queue_id}/mark-printed
POST /lab/queue/{queue_id}/qc-pass
POST /lab/queue/{queue_id}/pack
POST /lab/queue/{queue_id}/create-shipment
POST /lab/queue/{queue_id}/mark-shipped
POST /lab/queue/{queue_id}/mark-delivered
POST /lab/queue/{queue_id}/complete

All require: cap:lab.queue.update
```

---

## Step 10: Ledger Reconciliation

### View Transactions
```http
GET /ops/financials/transactions
Authorization: Bearer {token}
Required Capability: cap:ops.financials.read

Query Params:
- ?order_id=uuid
- ?person_id=uuid
- ?type=sale|royalty|platform_fee|payout
- ?status=pending|completed

Response:
{
  "ok": true,
  "data": {
    "transactions": [
      {
        "transaction_id": "uuid",
        "transaction_type": "platform_fee",
        "amount_usd": 15.00,
        "status": "completed",
        ...
      }
    ]
  }
}
```

### View Artist Earnings
```http
GET /ops/financials/earnings/{artist_id}
Authorization: Bearer {token}
Required Capability: cap:ops.financials.read

Response:
{
  "ok": true,
  "data": {
    "earnings": [
      {
        "earning_id": "uuid",
        "period_start": "2026-01-01T00:00:00.000Z",
        "period_end": "2026-02-01T00:00:00.000Z",
        "total_sales_usd": 500.00,
        "total_royalties_usd": 50.00,
        "net_earnings_usd": 550.00,
        "payout_status": "paid",
        ...
      }
    ]
  }
}
```

---

## Authentication

### Generate Token
```http
POST /auth/token
Content-Type: application/json

Body:
{
  "person_id": "uuid",
  "capabilities": [
    "cap:ops.media.create",
    "cap:ops.media.update",
    "cap:ops.media.read",
    "cap:ops.archive.read",
    "cap:ops.archive.admin",
    "cap:ops.master_assets.read",
    "cap:ops.master_assets.create",
    "cap:ops.master_assets.update",
    "cap:ops.certifications.create",
    "cap:ops.arc_meta.create",
    "cap:ops.tokens.create",
    "cap:ops.listings.create",
    "cap:marketplace.cart.create",
    "cap:marketplace.cart.update",
    "cap:marketplace.checkout.create",
    "cap:marketplace.checkout.update",
    "cap:ops.financials.read",
    "cap:lab.queue.read",
    "cap:lab.queue.update"
  ]
}

Response:
{
  "ok": true,
  "data": {
    "token": "eyJhbGc...",
    "refresh_token": "uuid",
    "expires_at": "2026-02-06T12:00:00.000Z"
  }
}
```

---

## Testing Checklist

- [ ] Step 1: Upload image and attach to master
- [ ] Step 2: Create master asset
- [ ] Step 3: Create optical cert and mark certified
- [ ] Step 4: Generate AI metadata
- [ ] Step 5: Create tokens and listing
- [ ] Step 6: Calculate fingerprint and archive/lock
- [ ] Step 7: Cart → Checkout → Payment → Order complete
- [ ] Step 8: Verify NFT minting queue processed
- [ ] Step 9: Lab workflow from pending → shipped → delivered
- [ ] Step 10: Verify financial transactions and ledger reconciliation

---

## Next Steps

**Frontend Development (A1 Workstream)**
- Build UI for each closed-loop step
- Integrate with these API endpoints
- Add error handling and loading states
- Implement file upload UI for Step 1

**CLI Tools (Option B)**
- Create command-line tools for manual testing
- Script the complete 10-step workflow
- Add validation and status checks

**Production Readiness (B Workstreams)**
- Enhanced media derivatives (thumbnails, optimized formats)
- Real file content hashing (not just metadata)
- Print lab integrations
- Automated testing suite
