# EFA-ARC Platform API Reference

**Version:** 1.2
**Base URL:** `https://api.efa-arc.com` (production) or `http://localhost:3000` (development)
**Last Updated:** 2026-02-06

---

## Table of Contents

1. [Authentication](#authentication)
2. [Public Endpoints](#public-endpoints)
3. [Marketplace](#marketplace)
4. [Financial & Payments](#financial--payments)
5. [Master Assets & Media](#master-assets--media)
6. [Certifications](#certifications)
7. [Tokens & Blockchain](#tokens--blockchain)
8. [Print Orders & Fulfillment](#print-orders--fulfillment)
9. [Print Partners](#print-partners)
10. [AI & Metadata](#ai--metadata)
11. [Operations & Control Tower](#operations--control-tower)
12. [Error Handling](#error-handling)
13. [Rate Limiting](#rate-limiting)

---

## Authentication

All authenticated endpoints require a JWT token in the `Authorization` header:

```
Authorization: Bearer {your_jwt_token}
```

### POST /auth/token
**Public** - Obtain a JWT token

**Request:**
```json
{
  "email": "user@example.com",
  "password": "your_password"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "access_token": "eyJhbGc...",
    "refresh_token": "eyJhbGc...",
    "expires_in": 3600,
    "token_type": "Bearer"
  }
}
```

### POST /auth/refresh
**Public** - Refresh an expired token

**Request:**
```json
{
  "refresh_token": "eyJhbGc..."
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "access_token": "eyJhbGc...",
    "expires_in": 3600
  }
}
```

### POST /auth/logout
**Public** - Invalidate tokens

**Request:**
```json
{
  "refresh_token": "eyJhbGc..."
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Logged out successfully"
}
```

### GET /auth/me
**Requires:** `cap:auth.me.read`

Get current authenticated user information.

**Response:**
```json
{
  "ok": true,
  "data": {
    "person_id": "uuid",
    "email": "user@example.com",
    "full_name": "John Doe",
    "roles": ["artist", "collector"],
    "capabilities": ["cap:auth.me.read", "cap:marketplace.cart.create"]
  }
}
```

---

## Public Endpoints

### GET /health
**Public** - Health check endpoint

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2026-02-06T12:00:00Z",
  "version": "1.2.0"
}
```

### GET /marketplace/search
**Public** - Search marketplace listings

**Query Parameters:**
- `q` - Search query string
- `category` - Filter by category
- `min_price` - Minimum price in USD cents
- `max_price` - Maximum price in USD cents
- `artist_id` - Filter by artist
- `limit` - Results per page (default: 20, max: 100)
- `offset` - Pagination offset

**Response:**
```json
{
  "ok": true,
  "data": {
    "results": [
      {
        "listing_id": "uuid",
        "token_id": "uuid",
        "title": "Artwork Title",
        "artist_name": "Artist Name",
        "price_usd_cents": 10000,
        "thumbnail_url": "https://...",
        "tier": "gold"
      }
    ],
    "total": 42,
    "limit": 20,
    "offset": 0
  }
}
```

### GET /marketplace/discover
**Public** - Discover featured artworks

**Response:**
```json
{
  "ok": true,
  "data": {
    "featured": [],
    "new_arrivals": [],
    "trending": []
  }
}
```

### GET /marketplace/artists/:id
**Public** - Get artist profile

**Response:**
```json
{
  "ok": true,
  "data": {
    "person_id": "uuid",
    "display_name": "Artist Name",
    "bio": "...",
    "profile_image_url": "https://...",
    "artwork_count": 25,
    "social_links": {}
  }
}
```

### GET /blockchain/status/:token_id
**Public** - Get blockchain minting status

**Response:**
```json
{
  "ok": true,
  "data": {
    "token_id": "uuid",
    "blockchain_status": "minted",
    "transaction_hash": "0x...",
    "block_number": 12345678,
    "minted_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /blockchain/config
**Public** - Get blockchain configuration

**Response:**
```json
{
  "ok": true,
  "data": {
    "chain_id": 1,
    "chain_name": "Ethereum Mainnet",
    "contract_address": "0x...",
    "explorer_url": "https://etherscan.io"
  }
}
```

---

## Marketplace

### POST /marketplace/cart
**Requires:** `cap:marketplace.cart.create`

Create a new shopping cart.

**Request:**
```json
{
  "buyer_person_id": "uuid"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "cart_id": "uuid",
    "created_at": "2026-02-06T12:00:00Z",
    "items": []
  }
}
```

### GET /marketplace/cart/:id
**Requires:** `cap:marketplace.cart.read`

Get cart details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "cart_id": "uuid",
    "items": [
      {
        "cart_item_id": "uuid",
        "token_id": "uuid",
        "listing_id": "uuid",
        "title": "Artwork Title",
        "price_usd_cents": 10000,
        "quantity": 1
      }
    ],
    "subtotal_usd_cents": 10000,
    "tax_usd_cents": 800,
    "shipping_usd_cents": 1500,
    "total_usd_cents": 12300
  }
}
```

### POST /marketplace/cart/:id/items
**Requires:** `cap:marketplace.cart.update`

Add item to cart.

**Request:**
```json
{
  "listing_id": "uuid",
  "quantity": 1
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Item added to cart",
  "data": {
    "cart_item_id": "uuid"
  }
}
```

### DELETE /marketplace/cart/items/:item_id
**Requires:** `cap:marketplace.cart.delete`

Remove item from cart.

**Response:**
```json
{
  "ok": true,
  "message": "Item removed from cart"
}
```

### POST /marketplace/checkout
**Requires:** `cap:marketplace.checkout.create`

Create a checkout session.

**Request:**
```json
{
  "cart_id": "uuid",
  "shipping_address": {
    "line1": "123 Main St",
    "city": "San Francisco",
    "state": "CA",
    "postal_code": "94102",
    "country": "US"
  },
  "payment_method_id": "pm_stripe_id"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "checkout_session_id": "uuid",
    "stripe_payment_intent_id": "pi_...",
    "total_usd_cents": 12300,
    "status": "pending"
  }
}
```

### POST /marketplace/checkout/:id/complete
**Requires:** `cap:marketplace.checkout.update`

Complete checkout and create order.

**Response:**
```json
{
  "ok": true,
  "data": {
    "order_id": "uuid",
    "order_number": "EFA-2026-0001",
    "status": "paid",
    "total_usd_cents": 12300
  }
}
```

### GET /marketplace/orders/:id
**Requires:** `cap:marketplace.orders.read`

Get order details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "order_id": "uuid",
    "order_number": "EFA-2026-0001",
    "status": "paid",
    "buyer_person_id": "uuid",
    "total_usd_cents": 12300,
    "items": [
      {
        "order_item_id": "uuid",
        "token_id": "uuid",
        "title": "Artwork Title",
        "price_usd_cents": 10000,
        "artist_royalty_cents": 1000,
        "platform_fee_cents": 1000
      }
    ],
    "payment_status": "succeeded",
    "fulfillment_status": "pending",
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### POST /marketplace/wishlist
**Requires:** `cap:marketplace.wishlist.create`

Add item to wishlist.

**Request:**
```json
{
  "token_id": "uuid"
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Added to wishlist"
}
```

---

## Financial & Payments

### POST /ops/revenue/splits
**Requires:** `cap:ops.revenue_splits.create`

Configure revenue split for a master asset.

**Request:**
```json
{
  "master_id": "uuid",
  "platform_fee_bps": 1000,
  "artist_royalty_bps": 1000,
  "fulfillment_cost_cents": 3000
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Revenue split configured",
  "data": {
    "master_id": "uuid",
    "platform_fee_percentage": 10.0,
    "artist_royalty_percentage": 10.0
  }
}
```

### GET /ops/revenue/splits/:master_id
**Requires:** `cap:ops.revenue_splits.read`

Get revenue split configuration.

**Response:**
```json
{
  "ok": true,
  "data": {
    "master_id": "uuid",
    "platform_fee_bps": 1000,
    "artist_royalty_bps": 1000,
    "fulfillment_cost_cents": 3000
  }
}
```

### GET /ops/financials/transactions
**Requires:** `cap:ops.financials.read`

List all ledger transactions.

**Query Parameters:**
- `limit` - Results per page (default: 50)
- `offset` - Pagination offset
- `account_code` - Filter by account
- `start_date` - Filter by date range (ISO 8601)
- `end_date` - Filter by date range (ISO 8601)

**Response:**
```json
{
  "ok": true,
  "data": {
    "transactions": [
      {
        "transaction_id": "uuid",
        "entries": [
          {
            "entry_id": "uuid",
            "account_code": "1000",
            "account_name": "Cash",
            "entry_type": "debit",
            "amount_cents": 11500,
            "description": "Cash received from customer"
          }
        ],
        "posted_at": "2026-02-06T12:00:00Z"
      }
    ],
    "total": 100,
    "limit": 50,
    "offset": 0
  }
}
```

### GET /ops/financials/reconcile/order/:order_id
**Requires:** `cap:ops.financials.read`

Reconcile order financials.

**Response:**
```json
{
  "ok": true,
  "data": {
    "order_id": "uuid",
    "total_charge_cents": 11500,
    "stripe_fee_cents": 364,
    "platform_fee_cents": 1000,
    "artist_royalty_cents": 1000,
    "fulfillment_cost_cents": 0,
    "net_to_platform_cents": 9136,
    "balanced": true,
    "transactions": []
  }
}
```

### GET /ops/financials/earnings/:artist_id
**Requires:** `cap:ops.financials.read`

Get artist earnings summary.

**Response:**
```json
{
  "ok": true,
  "data": {
    "artist_id": "uuid",
    "total_earned_cents": 50000,
    "paid_out_cents": 25000,
    "pending_cents": 25000,
    "next_payout_date": "2026-02-13",
    "orders": []
  }
}
```

### POST /ops/financials/payouts
**Requires:** `cap:ops.financials.create`

Execute artist payout.

**Request:**
```json
{
  "artist_id": "uuid",
  "amount_cents": 25000,
  "payout_method": "stripe_connect"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "payout_id": "uuid",
    "amount_cents": 25000,
    "status": "pending",
    "stripe_transfer_id": "tr_..."
  }
}
```

### GET /ops/financials/config
**Requires:** `cap:ops.financials.read`

Get financial system configuration.

**Response:**
```json
{
  "ok": true,
  "data": {
    "platform_fee_bps": 1000,
    "artist_royalty_bps": 1000,
    "stripe_fee_rate": 0.029,
    "stripe_fee_fixed_cents": 30,
    "payout_schedule": "weekly",
    "payout_minimum_usd": 25.00
  }
}
```

### PATCH /ops/financials/config/:key
**Requires:** `cap:ops.financials.update`

Update financial configuration.

**Request:**
```json
{
  "value": 1500
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Configuration updated"
}
```

### POST /webhooks/stripe
**Public** - Stripe webhook handler

Stripe webhook events are automatically processed.

**Headers Required:**
- `stripe-signature` - Stripe webhook signature

---

## Master Assets & Media

### POST /ops/master-assets
**Requires:** `cap:ops.master_assets.create`

Create a new master asset.

**Request:**
```json
{
  "creator_person_id": "uuid",
  "title": "Artwork Title",
  "description": "Description of the artwork",
  "medium": "Photography",
  "dimensions": "24x36 inches",
  "year_created": 2026,
  "edition_size": 100,
  "metadata": {}
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "master_id": "uuid",
    "state": "draft",
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/master-assets
**Requires:** `cap:ops.master_assets.read`

List master assets.

**Query Parameters:**
- `state` - Filter by state (draft, certified, active, archived)
- `creator_id` - Filter by creator
- `limit` - Results per page
- `offset` - Pagination offset

**Response:**
```json
{
  "ok": true,
  "data": {
    "master_assets": [
      {
        "master_id": "uuid",
        "title": "Artwork Title",
        "creator_name": "Artist Name",
        "state": "active",
        "edition_size": 100,
        "minted_count": 50
      }
    ],
    "total": 25
  }
}
```

### GET /ops/master-assets/:master_id
**Requires:** `cap:ops.master_assets.read`

Get master asset details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "master_id": "uuid",
    "creator_person_id": "uuid",
    "title": "Artwork Title",
    "description": "...",
    "state": "active",
    "medium": "Photography",
    "dimensions": "24x36 inches",
    "year_created": 2026,
    "edition_size": 100,
    "media_files": [
      {
        "file_id": "uuid",
        "role": "primary",
        "url": "https://..."
      }
    ],
    "metadata": {},
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/master-assets/:master_id/transitions
**Requires:** `cap:ops.master_assets.read`

Get state transition history.

**Response:**
```json
{
  "ok": true,
  "data": {
    "transitions": [
      {
        "from_state": "draft",
        "to_state": "certified",
        "transitioned_at": "2026-02-06T12:00:00Z",
        "transitioned_by": "uuid"
      }
    ]
  }
}
```

### PATCH /ops/master-assets/:master_id/certify
**Requires:** `cap:ops.master_assets.update`

Transition master asset to certified state.

**Response:**
```json
{
  "ok": true,
  "message": "Master asset certified",
  "data": {
    "master_id": "uuid",
    "state": "certified"
  }
}
```

### PATCH /ops/master-assets/:master_id/activate
**Requires:** `cap:ops.master_assets.admin`

Activate master asset for distribution.

**Response:**
```json
{
  "ok": true,
  "message": "Master asset activated"
}
```

### PATCH /ops/master-assets/:master_id/distribute
**Requires:** `cap:ops.master_assets.admin`

Mark master asset as distributed.

**Response:**
```json
{
  "ok": true,
  "message": "Master asset marked as distributed"
}
```

### PATCH /ops/master-assets/:master_id/archive
**Requires:** `cap:ops.master_assets.admin`

Archive master asset.

**Response:**
```json
{
  "ok": true,
  "message": "Master asset archived"
}
```

### POST /ops/media/upload
**Requires:** `cap:ops.media.create`

Upload media file.

**Request:**
- `Content-Type: multipart/form-data`
- Field: `file` (max 100MB)
- Supported formats: JPEG, PNG, TIFF

**Response:**
```json
{
  "ok": true,
  "data": {
    "file_id": "uuid",
    "original_filename": "image.jpg",
    "stored_filename": "uuid.jpg",
    "mime_type": "image/jpeg",
    "file_size_bytes": 12345678,
    "uploaded_at": "2026-02-06T12:00:00Z"
  }
}
```

### POST /ops/master-assets/:master_id/attach-media
**Requires:** `cap:ops.media.update`

Attach media file to master asset.

**Request:**
```json
{
  "file_id": "uuid",
  "role": "primary"
}
```

**Roles:** `primary`, `thumbnail`, `derivative`, `proof`

**Response:**
```json
{
  "ok": true,
  "message": "Media attached to master asset",
  "data": {
    "attachment_id": "uuid"
  }
}
```

### GET /ops/media/:file_id
**Requires:** `cap:ops.media.read`

Get media file metadata.

**Response:**
```json
{
  "ok": true,
  "data": {
    "file_id": "uuid",
    "original_filename": "image.jpg",
    "mime_type": "image/jpeg",
    "file_size_bytes": 12345678,
    "url": "https://..."
  }
}
```

### GET /ops/media/:file_id/download
**Requires:** `cap:ops.media.read`

Download media file (returns binary data).

---

## Certifications

### POST /ops/certifications
**Requires:** `cap:ops.certifications.create`

Create optical certificate for master asset.

**Request:**
```json
{
  "master_id": "uuid",
  "certification_type": "optical",
  "metadata": {}
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "cert_id": "uuid",
    "master_id": "uuid",
    "certification_type": "optical",
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/certifications/:cert_id
**Requires:** `cap:ops.certifications.read`

Get certificate details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "cert_id": "uuid",
    "master_id": "uuid",
    "certification_type": "optical",
    "fingerprint": "sha256:...",
    "verified": true,
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/certifications/master/:master_id
**Requires:** `cap:ops.certifications.read`

Get all certificates for a master asset.

**Response:**
```json
{
  "ok": true,
  "data": {
    "certificates": [
      {
        "cert_id": "uuid",
        "certification_type": "optical",
        "verified": true
      }
    ]
  }
}
```

### POST /ops/certifications/:cert_id/physical
**Requires:** `cap:ops.certifications.update`

Attach physical certificate.

**Request:**
```json
{
  "physical_id": "PC-2026-0001",
  "issued_date": "2026-02-06"
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Physical certificate attached"
}
```

### GET /ops/certifications/:cert_id/pdf
**Requires:** `cap:ops.certifications.read`

Download certificate PDF (returns PDF binary).

### POST /public/verify-certificate
**Public** - Verify certificate authenticity

**Request:**
```json
{
  "cert_id": "uuid",
  "fingerprint": "sha256:..."
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "valid": true,
    "master_asset": {
      "title": "Artwork Title",
      "artist": "Artist Name"
    }
  }
}
```

---

## Tokens & Blockchain

### POST /ops/tokens
**Requires:** `cap:ops.tokens.create`

Create a new token.

**Request:**
```json
{
  "master_id": "uuid",
  "tier": "gold",
  "edition_number": 1,
  "metadata_uri": "ipfs://..."
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "token_id": "uuid",
    "master_id": "uuid",
    "tier": "gold",
    "edition_number": 1,
    "state": "reserved"
  }
}
```

### GET /ops/tokens
**Requires:** `cap:ops.tokens.read`

List tokens.

**Query Parameters:**
- `master_id` - Filter by master asset
- `tier` - Filter by tier
- `state` - Filter by state
- `limit`, `offset` - Pagination

**Response:**
```json
{
  "ok": true,
  "data": {
    "tokens": [
      {
        "token_id": "uuid",
        "edition_number": 1,
        "tier": "gold",
        "state": "minted",
        "owner_person_id": "uuid"
      }
    ],
    "total": 100
  }
}
```

### GET /ops/tokens/:token_id
**Requires:** `cap:ops.tokens.read`

Get token details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "token_id": "uuid",
    "master_id": "uuid",
    "tier": "gold",
    "edition_number": 1,
    "state": "minted",
    "owner_person_id": "uuid",
    "blockchain_status": "minted",
    "transaction_hash": "0x...",
    "metadata_uri": "ipfs://...",
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/tokens/:token_id/utility
**Requires:** `cap:ops.tokens.read`

Get token utility features.

**Response:**
```json
{
  "ok": true,
  "data": {
    "tier": "gold",
    "benefits": [
      "Physical print",
      "High-res digital",
      "Artist signature"
    ],
    "print_eligible": true,
    "discount_percentage": 10
  }
}
```

### GET /ops/tokens/:token_id/pricing
**Requires:** `cap:ops.tokens.read`

Get token pricing.

**Response:**
```json
{
  "ok": true,
  "data": {
    "base_price_usd_cents": 10000,
    "tier_multiplier": 1.5,
    "final_price_usd_cents": 15000
  }
}
```

### PATCH /ops/tokens/:token_id/reserve
**Requires:** `cap:ops.tokens.update`

Reserve token for purchase.

**Request:**
```json
{
  "buyer_person_id": "uuid"
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Token reserved"
}
```

### POST /ops/tokens/batch
**Requires:** `cap:ops.tokens.create`

Create multiple tokens.

**Request:**
```json
{
  "master_id": "uuid",
  "count": 10,
  "tier": "silver"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "created_count": 10,
    "token_ids": ["uuid1", "uuid2", ...]
  }
}
```

### POST /blockchain/mint/:token_id
**Requires:** `cap:ops.blockchain.admin`

Mint token on blockchain.

**Response:**
```json
{
  "ok": true,
  "data": {
    "token_id": "uuid",
    "queue_id": "uuid",
    "status": "queued"
  }
}
```

### POST /blockchain/retry/:queue_id
**Requires:** `cap:ops.blockchain.admin`

Retry failed mint operation.

**Response:**
```json
{
  "ok": true,
  "message": "Mint operation queued for retry"
}
```

### GET /blockchain/queue/stats
**Requires:** `cap:ops.blockchain.admin`

Get minting queue statistics.

**Response:**
```json
{
  "ok": true,
  "data": {
    "queued": 5,
    "processing": 2,
    "completed": 100,
    "failed": 3
  }
}
```

### GET /marketplace/tokens/tier/:tier
**Public** - Get tokens by tier

**Response:**
```json
{
  "ok": true,
  "data": {
    "tokens": []
  }
}
```

---

## Print Orders & Fulfillment

### POST /ops/print-orders
**Requires:** `cap:ops.print_orders.create`

Create print order.

**Request:**
```json
{
  "order_id": "uuid",
  "order_item_id": "uuid",
  "token_id": "uuid",
  "print_specifications": {
    "size": "24x36",
    "paper_type": "fine_art_matte",
    "finish": "unframed"
  },
  "shipping_address": {
    "line1": "123 Main St",
    "city": "San Francisco",
    "state": "CA",
    "postal_code": "94102",
    "country": "US"
  }
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "print_order_id": "uuid",
    "status": "pending",
    "created_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/print-orders
**Requires:** `cap:ops.print_orders.read`

List print orders.

**Query Parameters:**
- `status` - Filter by status
- `partner_id` - Filter by print partner
- `limit`, `offset` - Pagination

**Response:**
```json
{
  "ok": true,
  "data": {
    "print_orders": [
      {
        "print_order_id": "uuid",
        "order_number": "PO-2026-0001",
        "status": "printing",
        "partner_name": "Print Partner Inc",
        "created_at": "2026-02-06T12:00:00Z"
      }
    ],
    "total": 50
  }
}
```

### GET /ops/print-orders/:order_id
**Requires:** `cap:ops.print_orders.read`

Get print order details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "print_order_id": "uuid",
    "order_number": "PO-2026-0001",
    "status": "printing",
    "token_id": "uuid",
    "print_specifications": {},
    "assigned_partner_id": "uuid",
    "shipping_address": {},
    "created_at": "2026-02-06T12:00:00Z",
    "updated_at": "2026-02-06T13:00:00Z"
  }
}
```

### GET /ops/print-orders/:order_id/events
**Requires:** `cap:ops.print_orders.read`

Get print order event history.

**Response:**
```json
{
  "ok": true,
  "data": {
    "events": [
      {
        "event_id": "uuid",
        "event_type": "order_created",
        "timestamp": "2026-02-06T12:00:00Z",
        "metadata": {}
      }
    ]
  }
}
```

### POST /ops/print-orders/:order_id/issue-job
**Requires:** `cap:ops.print_orders.create`

Issue print job to fulfillment queue.

**Response:**
```json
{
  "ok": true,
  "data": {
    "queue_id": "uuid",
    "status": "queued"
  }
}
```

### POST /ops/print-orders/:order_id/assign-partner
**Requires:** `cap:ops.print_orders.update`

Assign print order to partner.

**Request:**
```json
{
  "partner_id": "uuid"
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Print order assigned to partner"
}
```

### POST /ops/print-orders/batch
**Requires:** `cap:ops.print_orders.create`

Create multiple print orders.

**Request:**
```json
{
  "orders": [
    {
      "order_id": "uuid",
      "token_id": "uuid",
      "print_specifications": {}
    }
  ]
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "created_count": 5,
    "print_order_ids": []
  }
}
```

### GET /lab/queue
**Requires:** `cap:lab.queue.read`

Get lab fulfillment queue.

**Response:**
```json
{
  "ok": true,
  "data": {
    "queue_items": [
      {
        "queue_id": "uuid",
        "print_order_id": "uuid",
        "status": "queued",
        "priority": 1,
        "created_at": "2026-02-06T12:00:00Z"
      }
    ]
  }
}
```

### POST /lab/queue/:queue_id/claim
**Requires:** `cap:lab.queue.update`

Claim queue item for processing.

**Response:**
```json
{
  "ok": true,
  "message": "Queue item claimed"
}
```

### POST /lab/queue/:queue_id/start-printing
**Requires:** `cap:lab.queue.update`

Mark print job as started.

**Response:**
```json
{
  "ok": true,
  "message": "Print job started"
}
```

### POST /lab/queue/:queue_id/mark-printed
**Requires:** `cap:lab.queue.update`

Mark print job as completed.

**Response:**
```json
{
  "ok": true,
  "message": "Print job completed"
}
```

### POST /lab/queue/:queue_id/qc-pass
**Requires:** `cap:lab.queue.update`

Mark QC as passed.

**Response:**
```json
{
  "ok": true,
  "message": "QC passed"
}
```

### POST /lab/queue/:queue_id/qc-fail
**Requires:** `cap:lab.queue.update`

Mark QC as failed.

**Request:**
```json
{
  "reason": "Color mismatch",
  "notes": "..."
}
```

**Response:**
```json
{
  "ok": true,
  "message": "QC failed, reprint queued"
}
```

### POST /lab/queue/:queue_id/pack
**Requires:** `cap:lab.queue.update`

Mark item as packed.

**Response:**
```json
{
  "ok": true,
  "message": "Item packed"
}
```

### POST /lab/queue/:queue_id/create-shipment
**Requires:** `cap:lab.queue.update`

Create shipment.

**Request:**
```json
{
  "carrier": "USPS",
  "service": "Priority Mail",
  "tracking_number": "..."
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "shipment_id": "uuid",
    "tracking_number": "...",
    "tracking_url": "https://..."
  }
}
```

### POST /lab/queue/:queue_id/mark-shipped
**Requires:** `cap:lab.queue.update`

Mark item as shipped.

**Response:**
```json
{
  "ok": true,
  "message": "Item shipped"
}
```

### POST /lab/queue/:queue_id/mark-delivered
**Requires:** `cap:lab.queue.update`

Mark item as delivered.

**Response:**
```json
{
  "ok": true,
  "message": "Item delivered"
}
```

### POST /lab/queue/:queue_id/complete
**Requires:** `cap:lab.queue.update`

Complete queue item.

**Response:**
```json
{
  "ok": true,
  "message": "Queue item completed"
}
```

### POST /lab/queue/:queue_id/reprint
**Requires:** `cap:lab.queue.update`

Queue item for reprint.

**Request:**
```json
{
  "reason": "Customer request"
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Reprint queued"
}
```

### POST /lab/queue/:queue_id/fail
**Requires:** `cap:lab.queue.update`

Mark queue item as failed.

**Request:**
```json
{
  "reason": "Unable to fulfill"
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Queue item failed"
}
```

### GET /lab/fulfillment-queue
**Requires:** `cap:lab.queue.read`

Get fulfillment intent queue.

**Response:**
```json
{
  "ok": true,
  "data": {
    "intents": []
  }
}
```

### POST /lab/fulfillment-queue/:intent_id/issue
**Requires:** `cap:lab.queue.update`

Issue fulfillment intent to print queue.

**Response:**
```json
{
  "ok": true,
  "message": "Fulfillment intent issued"
}
```

### POST /lab/fulfillment-queue/:intent_id/cancel
**Requires:** `cap:lab.queue.update`

Cancel fulfillment intent.

**Response:**
```json
{
  "ok": true,
  "message": "Fulfillment intent cancelled"
}
```

---

## Print Partners

### POST /ops/print-partners
**Requires:** `cap:ops.print_partners.create`

Register new print partner.

**Request:**
```json
{
  "partner_name": "Print Partner Inc",
  "contact_email": "partner@example.com",
  "location": {
    "city": "San Francisco",
    "state": "CA",
    "country": "US"
  },
  "capabilities": ["fine_art", "canvas", "metal"],
  "max_dimensions": "48x72"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "partner_id": "uuid",
    "partner_name": "Print Partner Inc",
    "status": "active"
  }
}
```

### GET /ops/print-partners
**Requires:** `cap:ops.print_partners.read`

List print partners.

**Response:**
```json
{
  "ok": true,
  "data": {
    "partners": [
      {
        "partner_id": "uuid",
        "partner_name": "Print Partner Inc",
        "status": "active",
        "capabilities": [],
        "total_orders": 100,
        "success_rate": 98.5
      }
    ]
  }
}
```

### GET /ops/print-partners/:partner_id
**Requires:** `cap:ops.print_partners.read`

Get print partner details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "partner_id": "uuid",
    "partner_name": "Print Partner Inc",
    "contact_email": "partner@example.com",
    "status": "active",
    "capabilities": [],
    "location": {},
    "statistics": {
      "total_orders": 100,
      "completed_orders": 98,
      "failed_orders": 2,
      "average_turnaround_days": 3.5
    }
  }
}
```

### PATCH /ops/print-partners/:partner_id
**Requires:** `cap:ops.print_partners.update`

Update print partner.

**Request:**
```json
{
  "status": "inactive",
  "capabilities": ["fine_art", "canvas"]
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Print partner updated"
}
```

### POST /ops/print-partners/:partner_id/capacity
**Requires:** `cap:ops.print_partners.update`

Update partner capacity.

**Request:**
```json
{
  "date": "2026-02-07",
  "max_orders": 50,
  "available_slots": 25
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Capacity updated"
}
```

### GET /ops/print-partners/:partner_id/capacity
**Requires:** `cap:ops.print_partners.read`

Get partner capacity.

**Query Parameters:**
- `start_date` - ISO 8601 date
- `end_date` - ISO 8601 date

**Response:**
```json
{
  "ok": true,
  "data": {
    "capacity": [
      {
        "date": "2026-02-07",
        "max_orders": 50,
        "available_slots": 25,
        "utilization_percentage": 50.0
      }
    ]
  }
}
```

---

## AI & Metadata

### POST /ops/metadata/:master_id
**Requires:** `cap:ops.metadata.create`

Generate AI metadata for master asset.

**Request:**
```json
{
  "analyze_vision": true,
  "analyze_text": false,
  "extract_embeddings": true
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "metadata_id": "uuid",
    "master_id": "uuid",
    "vision_analysis": {
      "colors": ["#FF5733", "#33FF57"],
      "composition": "Rule of thirds",
      "style": "Abstract"
    },
    "embeddings": [0.123, 0.456, ...],
    "generated_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/metadata/:master_id
**Requires:** `cap:ops.metadata.read`

Get AI metadata.

**Response:**
```json
{
  "ok": true,
  "data": {
    "metadata_id": "uuid",
    "master_id": "uuid",
    "vision_analysis": {},
    "text_analysis": {},
    "embeddings": [],
    "generated_at": "2026-02-06T12:00:00Z"
  }
}
```

### POST /ops/arc-meta/:master_id/generate
**Requires:** `cap:ops.arc_meta.create`

Generate ARC-META structured metadata.

**Response:**
```json
{
  "ok": true,
  "data": {
    "arc_meta_id": "uuid",
    "master_id": "uuid",
    "arc_meta": {
      "version": "1.0",
      "artwork": {},
      "certification": {},
      "provenance": []
    }
  }
}
```

### GET /ops/arc-meta/:master_id
**Requires:** `cap:ops.arc_meta.read`

Get ARC-META data.

**Response:**
```json
{
  "ok": true,
  "data": {
    "arc_meta": {}
  }
}
```

### POST /ops/provenance/:master_id/events
**Requires:** `cap:ops.provenance.create`

Add provenance event.

**Request:**
```json
{
  "event_type": "transfer",
  "description": "Sold to collector",
  "timestamp": "2026-02-06T12:00:00Z",
  "metadata": {}
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "event_id": "uuid"
  }
}
```

### GET /ops/provenance/:master_id
**Requires:** `cap:ops.provenance.read`

Get provenance chain.

**Response:**
```json
{
  "ok": true,
  "data": {
    "events": [
      {
        "event_id": "uuid",
        "event_type": "creation",
        "description": "Artwork created",
        "timestamp": "2026-01-01T00:00:00Z"
      }
    ]
  }
}
```

---

## Operations & Control Tower

### GET /ops/control-tower/summary
**Requires:** `cap:ops.control_tower.read`

Get operations summary dashboard.

**Response:**
```json
{
  "ok": true,
  "data": {
    "master_assets": {
      "total": 100,
      "by_state": {
        "draft": 10,
        "certified": 20,
        "active": 50,
        "archived": 20
      }
    },
    "tokens": {
      "total": 1000,
      "minted": 800,
      "sold": 500
    },
    "orders": {
      "total": 250,
      "pending": 10,
      "paid": 200,
      "fulfilled": 40
    },
    "print_queue": {
      "queued": 15,
      "printing": 5,
      "shipped": 20
    },
    "financials": {
      "total_revenue_cents": 2500000,
      "pending_payouts_cents": 50000
    }
  }
}
```

### POST /ops/capture/sessions
**Requires:** `cap:ops.capture_sessions.create`

Create capture session.

**Request:**
```json
{
  "session_name": "Studio Session 2026-02-06",
  "artist_id": "uuid",
  "planned_captures": 10
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "session_id": "uuid",
    "status": "created"
  }
}
```

### PATCH /ops/capture/sessions/:id/upload
**Requires:** `cap:ops.capture_sessions.update`

Upload captures to session.

**Request:**
- `Content-Type: multipart/form-data`
- Multiple files

**Response:**
```json
{
  "ok": true,
  "data": {
    "uploaded_count": 5
  }
}
```

### POST /ops/capture/sessions/:id/qc
**Requires:** `cap:ops.capture_sessions.update`

Run QC on session.

**Response:**
```json
{
  "ok": true,
  "data": {
    "qc_passed": 8,
    "qc_failed": 2
  }
}
```

### POST /ops/capture/sessions/:id/approve
**Requires:** `cap:ops.capture_sessions.update`

Approve session.

**Response:**
```json
{
  "ok": true,
  "message": "Session approved"
}
```

### GET /ops/capture/sessions
**Requires:** `cap:ops.capture_sessions.read`

List capture sessions.

**Response:**
```json
{
  "ok": true,
  "data": {
    "sessions": []
  }
}
```

### GET /ops/capture/sessions/:id
**Requires:** `cap:ops.capture_sessions.read`

Get session details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "session_id": "uuid",
    "session_name": "...",
    "status": "approved",
    "captures": []
  }
}
```

### POST /ops/listings
**Requires:** `cap:ops.listings.create`

Create marketplace listing.

**Request:**
```json
{
  "token_id": "uuid",
  "price_usd_cents": 10000,
  "active": true
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "listing_id": "uuid"
  }
}
```

### POST /ops/listings/:listing_id/cancel
**Requires:** `cap:ops.listings.update`

Cancel listing.

**Response:**
```json
{
  "ok": true,
  "message": "Listing cancelled"
}
```

### POST /ops/marketplace/manual-settle
**Requires:** `cap:ops.marketplace.settle`

Manually settle marketplace transaction.

**Request:**
```json
{
  "checkout_session_id": "uuid",
  "stripe_payment_intent_id": "pi_..."
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "order_id": "uuid"
  }
}
```

### GET /ops/marketplace/checkout-sessions/:id
**Requires:** `cap:ops.marketplace.settle`

Get checkout session details.

**Response:**
```json
{
  "ok": true,
  "data": {
    "checkout_session_id": "uuid",
    "status": "completed",
    "order_id": "uuid"
  }
}
```

### GET /ops/_authz-check
**Requires:** `cap:ops.authz.check`

Check authorization diagnostic.

**Query Parameters:**
- `capability` - Capability to check

**Response:**
```json
{
  "ok": true,
  "data": {
    "has_capability": true,
    "user_capabilities": []
  }
}
```

### GET /ops/people/:person_id/rewards
**Requires:** `cap:ops.holder_rewards.read`

Get token holder rewards.

**Response:**
```json
{
  "ok": true,
  "data": {
    "rewards": []
  }
}
```

### POST /ops/tokens/:token_id/check-rewards
**Requires:** `cap:ops.tokens.update`

Check token for rewards eligibility.

**Response:**
```json
{
  "ok": true,
  "data": {
    "eligible": true,
    "rewards": []
  }
}
```

### POST /ops/master-assets/:master_id/calculate-fingerprint
**Requires:** `cap:ops.archive.admin`

Calculate master asset fingerprint.

**Response:**
```json
{
  "ok": true,
  "data": {
    "fingerprint": "sha256:..."
  }
}
```

### POST /ops/master-assets/:master_id/archive
**Requires:** `cap:ops.archive.admin`

Archive master asset to cold storage.

**Response:**
```json
{
  "ok": true,
  "message": "Master asset archived"
}
```

### GET /ops/master-assets/:master_id/archive-status
**Requires:** `cap:ops.archive.read`

Get archive status.

**Response:**
```json
{
  "ok": true,
  "data": {
    "archived": true,
    "archive_location": "s3://...",
    "archived_at": "2026-02-06T12:00:00Z"
  }
}
```

### GET /ops/master-assets/archived
**Requires:** `cap:ops.archive.read`

List archived master assets.

**Response:**
```json
{
  "ok": true,
  "data": {
    "archived_assets": []
  }
}
```

### GET /metrics
**Requires:** `cap:ops.metrics.read`

Get system metrics (Prometheus format).

Returns metrics in Prometheus text format.

### GET /metrics/json
**Requires:** `cap:ops.metrics.read`

Get system metrics as JSON.

**Response:**
```json
{
  "ok": true,
  "data": {
    "http_requests_total": 1000,
    "http_request_duration_seconds": {},
    "database_connections": 10
  }
}
```

---

## Error Handling

All API endpoints return consistent error responses:

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request parameters",
    "details": {
      "field": "email",
      "issue": "Invalid email format"
    }
  }
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `UNAUTHORIZED` | 401 | Missing or invalid authentication token |
| `FORBIDDEN` | 403 | Insufficient permissions (missing capability) |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 400 | Invalid request parameters |
| `CONFLICT` | 409 | Resource conflict (e.g., duplicate) |
| `INTERNAL_ERROR` | 500 | Server error |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |

### Capability-Based Errors

When a user lacks required capabilities:

```json
{
  "ok": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Missing required capability: cap:ops.tokens.create",
    "details": {
      "required_capability": "cap:ops.tokens.create",
      "user_capabilities": ["cap:auth.me.read"]
    }
  }
}
```

---

## Rate Limiting

The API implements rate limiting per user:

- **Default:** 100 requests per minute per user
- **Burst:** Up to 200 requests allowed in short bursts
- **Headers:**
  - `X-RateLimit-Limit` - Total requests allowed
  - `X-RateLimit-Remaining` - Requests remaining
  - `X-RateLimit-Reset` - Unix timestamp when limit resets

When rate limit is exceeded:

```json
{
  "ok": false,
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Rate limit exceeded. Try again in 30 seconds.",
    "details": {
      "retry_after": 30
    }
  }
}
```

---

## Pagination

List endpoints support pagination:

**Query Parameters:**
- `limit` - Results per page (default: 20, max: 100)
- `offset` - Skip N results

**Response:**
```json
{
  "ok": true,
  "data": {
    "items": [],
    "total": 1000,
    "limit": 20,
    "offset": 0,
    "has_more": true
  }
}
```

---

## Capabilities System

The API uses a capability-based authorization system. Each endpoint requires specific capabilities:

**Capability Format:** `cap:<domain>.<resource>.<action>`

**Examples:**
- `cap:ops.tokens.create` - Create tokens
- `cap:ops.financials.read` - Read financial data
- `cap:marketplace.cart.update` - Update shopping cart

**Roles and Capabilities:**
- **Admin:** All capabilities
- **Ops:** Most ops.* capabilities
- **Artist:** Limited ops.* + marketplace.*
- **Collector:** marketplace.* only
- **Guest:** Public endpoints only

---

## Webhooks

### Stripe Webhooks

**Endpoint:** `POST /webhooks/stripe`

Stripe webhook events are automatically processed:

**Supported Events:**
- `payment_intent.succeeded` - Order payment succeeded
- `payment_intent.payment_failed` - Payment failed
- `charge.refunded` - Charge refunded
- `transfer.created` - Payout transfer created
- `transfer.paid` - Payout completed

**Webhook Signature:** Stripe signature verification is required via `stripe-signature` header.

---

## Best Practices

### Authentication
1. Store JWT tokens securely (httpOnly cookies recommended)
2. Refresh tokens before expiration
3. Implement logout on client-side

### Error Handling
1. Always check `ok` field in response
2. Handle capability errors by showing upgrade prompts
3. Implement exponential backoff for retries

### Performance
1. Use pagination for large result sets
2. Cache public endpoint responses
3. Implement request debouncing for search

### Security
1. Never expose tokens in URLs
2. Use HTTPS in production
3. Validate all user inputs client-side
4. Implement CSRF protection

---

## Versioning

**Current Version:** 1.2
**API Base:** `/` (no version prefix currently)

Future versions will use URL versioning: `/v2/...`

**Breaking Changes:**
- Will be announced 90 days in advance
- Old versions supported for 180 days after deprecation
- Migration guides provided

---

## Support

**API Status:** https://status.efa-arc.com
**Documentation:** https://docs.efa-arc.com
**Support:** support@efa-arc.com

---

**Generated:** 2026-02-06
**Status:** Production Ready ✅
