## Event Emission Guide

**Purpose:** Add event tracking to existing endpoints to populate the Data Lake with real platform events.

---

## Quick Start

### 1. Import the Helper Functions

```typescript
import {
  emitUserCreated,
  emitUserVerified,
  emitTransactionCompleted,
  emitArtworkPurchased,
  emitNftMintCompleted,
  emitAdminAction,
} from '../services/eventEmissionHelper.js';
```

### 2. Emit Events After Successful Operations

```typescript
// Example: After creating a transaction
fastify.post('/payments/process', async (request, reply) => {
  const startTime = Date.now();

  // Process payment logic here...
  const transaction = await processPayment(params);

  // Emit event (non-blocking, won't fail the request)
  await emitTransactionCompleted(fastify, request, {
    transaction_id: transaction.id,
    transaction_type: 'payment',
    amount_usd: transaction.amount,
    from_person_id: buyerId,
    to_person_id: sellerId,
    processing_time_ms: Date.now() - startTime,
    payment_provider: 'stripe',
  });

  return reply.send({ ok: true, data: transaction });
});
```

---

## Event Types & Use Cases

### User Events

**1. User Created** (`user.created`)
- **When**: New user account is created
- **Where**: User registration, admin user creation
- **Example**:
```typescript
// After inserting into `people` table
await emitUserCreated(fastify, request, {
  person_id: newUserId,
  email: 'user@example.com',
  identity_type: 'artist',
  tier: 'established',
  verified: false,
});
```

**2. User Verified** (`user.verified`)
- **When**: User email is verified or account is manually verified
- **Where**: Email verification endpoint, admin verification
- **Example**:
```typescript
// After marking user as verified
await emitUserVerified(fastify, request, {
  person_id: userId,
  email: userEmail,
  verification_method: 'email',
});
```

**3. User Suspended** (`user.suspended`)
- **When**: Admin suspends a user account
- **Where**: `POST /v1/ops/users/:id/suspend`
- **Example**:
```typescript
// src/routes/adminApi.ts - Line ~150
fastify.post('/v1/ops/users/:id/suspend', async (request, reply) => {
  const { id } = request.params as { id: string };
  const { reason } = request.body as { reason: string };
  const actor = (request as any).actor;

  // Suspend user in database
  db.prepare('UPDATE people SET status = ? WHERE person_id = ?')
    .run('suspended', id);

  // Emit event
  await emitUserSuspended(fastify, request, {
    person_id: id,
    email: user.email,
    reason,
    suspended_by: actor.actor_person_id,
  });

  sendOk(reply, { suspended: true });
});
```

### Transaction Events

**4. Transaction Completed** (`transaction.completed`)
- **When**: Payment successfully processed
- **Where**: `POST /payments/...` endpoints
- **Example**:
```typescript
// src/routes/payments.ts - After Stripe charge succeeds
const startTime = Date.now();

// ... Stripe payment processing ...

await emitTransactionCompleted(fastify, request, {
  transaction_id: txId,
  transaction_type: 'payment',
  amount_usd: amountUsd,
  from_person_id: buyerId,
  to_person_id: sellerId,
  processing_time_ms: Date.now() - startTime,
  payment_provider: 'stripe',
});
```

**5. Transaction Failed** (`transaction.failed`)
- **When**: Payment fails (declined card, insufficient funds, etc.)
- **Where**: Payment error handling
- **Example**:
```typescript
// In catch block or error path
await emitTransactionFailed(fastify, request, {
  transaction_id: txId,
  transaction_type: 'payment',
  amount_usd: amountUsd,
  from_person_id: buyerId,
  to_person_id: sellerId,
  failure_reason: error.message,
  error_code: error.code,
});
```

**6. Transaction Refunded** (`transaction.refunded`)
- **When**: Admin issues a refund
- **Where**: `POST /v1/ops/transactions/:id/refund`
- **Example**:
```typescript
// src/routes/adminApi.ts - Line ~320
fastify.post('/v1/ops/transactions/:id/refund', async (request, reply) => {
  const { id } = request.params as { id: string };
  const { reason, amount } = request.body as { reason: string; amount?: number };
  const actor = (request as any).actor;

  // Process refund via Stripe
  const refund = await stripe.refunds.create({ charge: originalChargeId });

  // Emit event
  await emitTransactionRefunded(fastify, request, {
    transaction_id: refund.id,
    original_transaction_id: id,
    amount_usd: refund.amount / 100,
    refund_reason: reason,
    refunded_by: actor.actor_person_id,
    partial_refund: amount !== undefined,
  });

  sendOk(reply, { refunded: true });
});
```

### Artwork Events

**7. Artwork Created** (`artwork.created`)
- **When**: Artist uploads a new artwork
- **Where**: Artwork creation endpoint
- **Example**:
```typescript
// src/routes/masterAssets.ts - After INSERT into master_assets
await emitArtworkCreated(fastify, request, {
  artwork_id: assetId,
  artist_person_id: artistId,
  title: artworkTitle,
  medium: 'digital',
  price_usd: 500.00,
  visibility: 'public',
});
```

**8. Artwork Purchased** (`artwork.purchased`)
- **When**: Buyer purchases an artwork
- **Where**: Marketplace purchase endpoint
- **Example**:
```typescript
// src/routes/marketplace.ts - After successful order
await emitArtworkPurchased(fastify, request, {
  artwork_id: artworkId,
  artist_person_id: artistId,
  buyer_person_id: buyerId,
  transaction_id: txId,
  price_usd: purchasePrice,
  edition_number: 1,
  total_editions: 10,
});
```

### NFT Events

**9. NFT Mint Completed** (`nft.mint_completed`)
- **When**: NFT successfully minted on blockchain
- **Where**: NFT minting queue worker
- **Example**:
```typescript
// src/jobs/nftMintingQueue.ts - After successful mint
await emitNftMintCompleted(fastify, request, {
  mint_id: mintJob.id,
  artwork_id: mintJob.artwork_id,
  artist_person_id: artistId,
  buyer_person_id: buyerId,
  token_id: tokenId.toString(),
  contract_address: CONTRACT_ADDRESS,
  blockchain_tx_hash: receipt.transactionHash,
  gas_used: receipt.gasUsed,
  gas_price_gwei: gasPrice / 1e9,
});
```

**10. NFT Mint Failed** (`nft.mint_failed`)
- **When**: NFT mint fails (gas issues, reverted tx, etc.)
- **Where**: NFT minting error handling
- **Example**:
```typescript
// In catch block
await emitNftMintFailed(fastify, request, {
  mint_id: mintJob.id,
  artwork_id: mintJob.artwork_id,
  artist_person_id: artistId,
  failure_reason: error.message,
  error_code: error.code,
  retry_count: mintJob.retry_count,
});
```

### Admin Events

**11. Admin Action** (`admin.action`)
- **When**: Admin performs any privileged action
- **Where**: All admin API endpoints
- **Example**:
```typescript
// Generic admin action tracking
fastify.post('/v1/ops/users/:id/suspend', async (request, reply) => {
  const { id } = request.params as { id: string };
  const actor = (request as any).actor;

  // Perform action
  const success = suspendUser(id);

  // Emit admin action event
  await emitAdminAction(fastify, request, {
    action_type: 'user.suspend',
    resource_type: 'user',
    resource_id: id,
    admin_person_id: actor.actor_person_id,
    admin_email: actor.email,
    action_success: success,
    action_details: { reason: 'Terms violation' },
  });

  sendOk(reply, { suspended: success });
});
```

---

## Implementation Checklist

### Phase 2.1: User Events (Priority 1)
- [ ] `emitUserCreated` - Add to user registration flow
- [ ] `emitUserVerified` - Add to email verification endpoint
- [ ] `emitUserSuspended` - Add to `/v1/ops/users/:id/suspend`
- [ ] `emitUserReactivated` - Add to `/v1/ops/users/:id/reactivate`

### Phase 2.2: Transaction Events (Priority 1)
- [ ] `emitTransactionCompleted` - Add to payment success in `src/routes/payments.ts`
- [ ] `emitTransactionFailed` - Add to payment error handling
- [ ] `emitTransactionRefunded` - Add to `/v1/ops/transactions/:id/refund`

### Phase 2.3: Artwork Events (Priority 2)
- [ ] `emitArtworkCreated` - Add to artwork upload in `src/routes/masterAssets.ts`
- [ ] `emitArtworkPublished` - Add to artwork publish endpoint
- [ ] `emitArtworkPurchased` - Add to marketplace purchase

### Phase 2.4: NFT Events (Priority 2)
- [ ] `emitNftMintRequested` - Add to mint request endpoint
- [ ] `emitNftMintCompleted` - Add to minting queue worker success
- [ ] `emitNftMintFailed` - Add to minting queue worker error

### Phase 2.5: Admin Events (Priority 3)
- [ ] `emitAdminAction` - Add to all admin endpoints
- [ ] `emitAdminLogin` - Add to admin login endpoint
- [ ] `emitAdminLogout` - Add to admin logout endpoint

---

## Testing Event Emission

### 1. Manual Testing

```bash
# Start the server
npm run dev

# Trigger an action (e.g., create transaction)
curl -X POST http://localhost:3000/v1/payments/process \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"amount": 100, "buyer_id": "user123"}'

# Check that event file was created
ls -la data-lake/events/category=transaction/date=$(date +%Y-%m-%d)/

# Read the event
cat data-lake/events/category=transaction/date=$(date +%Y-%m-%d)/events_001.jsonl
```

### 2. Query Events via API

```bash
# Get transaction metrics
curl -H "Authorization: Bearer <admin-jwt>" \
  http://localhost:3000/v1/analytics/lake/revenue?limit=7

# Get user growth
curl -H "Authorization: Bearer <admin-jwt>" \
  http://localhost:3000/v1/analytics/lake/user-growth?limit=7

# Check writer stats
curl -H "Authorization: Bearer <admin-jwt>" \
  http://localhost:3000/v1/analytics/lake/writer-stats
```

### 3. Verify Event Structure

Expected event structure:
```json
{
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "event_type": "transaction.completed",
  "event_category": "transaction",
  "timestamp": "2026-02-15T14:30:00.000Z",
  "actor_person_id": "person_abc123",
  "actor_role": "collector",
  "session_id": "session_xyz789",
  "ip_address": "192.168.1.100",
  "user_agent": "Mozilla/5.0...",
  "metadata": {
    "transaction_id": "tx_123",
    "transaction_type": "payment",
    "amount_usd": 250.00,
    "from_person_id": "person_buyer",
    "to_person_id": "person_artist",
    "processing_time_ms": 1250,
    "payment_provider": "stripe"
  }
}
```

---

## Best Practices

### 1. Always Emit After Success
Only emit events AFTER the operation succeeds. Don't emit if there's a database error or validation failure.

```typescript
// ✅ GOOD
const user = createUser(params);
await emitUserCreated(fastify, request, { ... });
return reply.send({ ok: true, data: user });

// ❌ BAD
await emitUserCreated(fastify, request, { ... });
const user = createUser(params); // Might fail!
```

### 2. Non-Blocking Emission
Event emission is non-blocking and won't fail requests. But still use `await` to ensure proper error logging.

```typescript
// ✅ GOOD
await emitTransactionCompleted(fastify, request, params);

// ⚠️  OK but less ideal (errors won't be logged immediately)
emitTransactionCompleted(fastify, request, params);
```

### 3. Include All Relevant Context
Provide as much metadata as possible for analytics:

```typescript
// ✅ GOOD - Rich context
await emitTransactionCompleted(fastify, request, {
  transaction_id: tx.id,
  transaction_type: 'payment',
  amount_usd: 250.00,
  from_person_id: buyerId,
  to_person_id: sellerId,
  processing_time_ms: 1250,
  payment_provider: 'stripe',
});

// ❌ BAD - Missing context
await emitTransactionCompleted(fastify, request, {
  transaction_id: tx.id,
  transaction_type: 'payment',
  amount_usd: 250.00,
});
```

### 4. Use Consistent Event Types
Stick to the predefined event types in `src/types/events.ts`. Don't create custom event types without adding them to the contract first.

### 5. Track Errors Too
Emit events for failures, not just successes:

```typescript
try {
  const result = await mintNFT(params);
  await emitNftMintCompleted(fastify, request, { ... });
} catch (err) {
  await emitNftMintFailed(fastify, request, {
    mint_id: params.id,
    failure_reason: err.message,
    error_code: err.code,
    retry_count: retries,
  });
  throw err;
}
```

---

## Common Patterns

### Pattern 1: Track Processing Time

```typescript
const startTime = Date.now();

// ... operation ...

await emitTransactionCompleted(fastify, request, {
  // ... other fields
  processing_time_ms: Date.now() - startTime,
});
```

### Pattern 2: Extract Actor from Request

The helper automatically extracts actor info from the request, but you can override:

```typescript
// Automatic extraction (recommended)
await emitUserCreated(fastify, request, params);

// Manual actor (for background jobs)
const event = createEvent('user.created', 'user', metadata, {
  person_id: 'system',
  role: 'system',
  session_id: undefined,
  ip_address: undefined,
  user_agent: 'background-job',
});
await fastify.dataLakeWriter.writeEvent(event);
```

### Pattern 3: Batch Emission (Background Jobs)

For bulk operations, use batch emission:

```typescript
const events = users.map(user =>
  createEvent('user.created', 'user', {
    person_id: user.id,
    email: user.email,
    // ...
  })
);

await fastify.dataLakeWriter.writeEvents(events);
```

---

## Troubleshooting

### Event Not Appearing in Files

1. **Check flush interval**: Events are buffered for 5 seconds by default
   ```bash
   # Force flush for testing
   curl -X POST http://localhost:3000/v1/analytics/lake/flush
   ```

2. **Check writer stats**:
   ```bash
   curl http://localhost:3000/v1/analytics/lake/writer-stats
   ```

3. **Check logs**:
   ```bash
   grep "Failed to emit event" logs/app.log
   ```

### Query Returns No Results

1. **Check date range**: Files are partitioned by date
   ```bash
   ls -la data-lake/events/category=transaction/
   ```

2. **Check event category**: Ensure you're querying the right category
   ```typescript
   // User events are in category=user, not category=transaction
   await lakeQuery.getUserGrowthMetrics({ startDate: '2026-02-15' });
   ```

3. **Check DuckDB logs**:
   ```bash
   # DuckDB errors will appear in app logs
   grep "DuckDB" logs/app.log
   ```

---

## Next Steps

1. **Implement Priority 1 Events** - User and transaction events (most valuable for analytics)
2. **Test on Staging** - Verify events are captured correctly
3. **Build Dashboards** - Create Control Center UI to visualize the data
4. **Monitor Performance** - Ensure event emission doesn't impact request latency

---

**Questions?** See `DATA_LAKE_IMPLEMENTATION.md` for architecture details or `src/services/eventEmissionHelper.ts` for implementation.
