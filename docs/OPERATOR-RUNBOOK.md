# ARC Platform Operator Runbook

**Version**: 1.2.0
**Last Updated**: 2026-02-05

---

## Table of Contents

1. [Quick Reference](#quick-reference)
2. [Daily Operations](#daily-operations)
3. [Monitoring](#monitoring)
4. [Common Tasks](#common-tasks)
5. [Troubleshooting](#troubleshooting)
6. [Emergency Procedures](#emergency-procedures)
7. [API Reference](#api-reference)

---

## Quick Reference

### Essential Endpoints

| Endpoint | Purpose | Frequency |
|----------|---------|-----------|
| GET /admin/dashboard | Platform overview | Check daily |
| GET /admin/health | System health | Monitor continuously |
| GET /ops/payouts/pending | Pending payouts | Check weekly |
| GET /admin/orders | Order management | As needed |

### Critical Thresholds

| Metric | Warning | Critical |
|--------|---------|----------|
| Pending payouts | >$10,000 | >$25,000 |
| Print queue | >50 items | >100 items |
| Failed orders | >5% | >10% |
| API errors | >1% | >5% |

---

## Daily Operations

### Morning Checklist

```bash
# 1. Check system health
curl -X GET http://localhost:3000/admin/health

# Expected: status: "healthy", database: "healthy"

# 2. Review dashboard
curl -X GET http://localhost:3000/admin/dashboard \
  -H "Authorization: Bearer YOUR_TOKEN"

# Check:
# - orders_24h (compare to baseline)
# - revenue_24h_usd
# - print_queue_items (should be < 20)
# - pending_payout_usd

# 3. Check pending payouts
curl -X GET "http://localhost:3000/ops/payouts/pending?minimum=25" \
  -H "Authorization: Bearer YOUR_TOKEN"

# Action if pending_balance_usd > $1000: Initiate payout
```

### Weekly Tasks

**Monday Morning:**
1. Review weekly revenue: GET /admin/dashboard (check revenue_7d_usd)
2. Process artist payouts (see [Payout Process](#artist-payouts))
3. Review failed orders: GET /admin/orders?status=cancelled
4. Check print fulfillment backlog

**Friday Afternoon:**
1. Backup database: `sqlite3 arc-platform.db ".backup arc-platform-backup-$(date +%Y%m%d).db"`
2. Review audit log: GET /admin/activity?limit=100
3. Check for pending Stripe Connect onboarding

---

## Monitoring

### System Health

**Endpoint**: `GET /admin/health`

```json
{
  "status": "healthy",
  "database": { "status": "healthy" },
  "stripe": { "enabled": true, "configured": true },
  "blockchain": { "enabled": false },
  "queues": { "print_fulfillment_pending": 5 },
  "uptime_seconds": 86400
}
```

**Alert Conditions:**
- `status != "healthy"` → Investigate immediately
- `database.status != "healthy"` → Critical - check disk space, permissions
- `queues.print_fulfillment_pending > 50` → Print shop capacity issue

### Dashboard Metrics

**Endpoint**: `GET /admin/dashboard`

**Key Metrics to Monitor:**

1. **Orders**
   - `orders_24h`: Baseline 10-50 depending on traffic
   - Sudden drop: Check Stripe configuration, website uptime
   - Sudden spike: Verify not fraudulent

2. **Revenue**
   - `revenue_24h_usd`: Track trends over time
   - Compare to previous day/week
   - Anomalies may indicate refunds or pricing issues

3. **Pending Payouts**
   - `pending_payout_artists`: Artists waiting for payment
   - `pending_payout_usd`: Total owed
   - **Action threshold**: >$10,000 or >30 days old

4. **Token Stats**
   - `tokens_available`: Should replenish as artists create
   - `tokens_sold`: Cumulative sales metric
   - Low availability → Contact artists for new drops

---

## Common Tasks

### Artist Payouts

**Frequency**: Weekly or when pending balance > $1000

**Process:**

1. **List pending payouts**
```bash
curl -X GET "http://localhost:3000/ops/payouts/pending?minimum=100" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

2. **Verify Stripe Connect status**
```bash
curl -X GET http://localhost:3000/payouts/connect/status/ARTIST_PERSON_ID \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected: `onboarding_complete: true`, `payouts_enabled: true`

3. **Initiate payout**
```bash
curl -X POST http://localhost:3000/ops/payouts/initiate/ARTIST_PERSON_ID \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json"
```

4. **Verify payout in Stripe Dashboard**
   - Go to Stripe Dashboard → Transfers
   - Confirm transfer created
   - Status should be "paid" or "in_transit"

**If Stripe Connect not onboarded:**
- Contact artist
- Send onboarding link: POST /payouts/connect/onboard
- Artist completes KYC
- Retry payout after `payouts_enabled: true`

### Manual Order Settlement

**When**: Stripe webhook failed or offline payment received

**Process:**

1. **Create checkout session** (if not exists)
   - Customer adds to cart
   - POST /marketplace/checkout

2. **Settle manually**
```bash
curl -X POST http://localhost:3000/ops/marketplace/manual-settle \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "checkout_session_id": "SESSION_ID",
    "payment_reference": "CHECK-12345",
    "payment_method": "check",
    "notes": "Received check payment on 2026-02-05"
  }'
```

3. **Verify settlement**
```bash
curl -X GET http://localhost:3000/admin/orders/ORDER_ID \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Check:
- `status: "confirmed"`
- `transactions` includes platform_fee, sale, royalty (if secondary)
- Token ownership transferred

### User Management

**View user details**
```bash
curl -X GET "http://localhost:3000/admin/users?search=EMAIL_OR_NAME" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Returns:
- User profile
- Order history stats
- Tokens owned
- Tokens created (if artist)

**Common actions:**
- Verify user identity before manual settlement
- Check purchase history for fraud detection
- Confirm artist identity before onboarding

### Print Fulfillment

**Check print queue**
```bash
# Database query
sqlite3 arc-platform.db "
SELECT
  pf.*,
  o.order_number,
  p.full_name as buyer_name
FROM print_fulfillment_queue pf
JOIN marketplace_orders o ON pf.related_order_id = o.order_id
JOIN people p ON o.buyer_person_id = p.person_id
WHERE pf.status IN ('pending', 'in_progress')
ORDER BY pf.created_at
"
```

**Update print job status**
```bash
# When print shop accepts job
sqlite3 arc-platform.db "
UPDATE print_fulfillment_queue
SET status = 'in_progress', updated_at = datetime('now')
WHERE queue_item_id = 'QUEUE_ITEM_ID'
"

# When shipped
sqlite3 arc-platform.db "
UPDATE print_fulfillment_queue
SET status = 'completed',
    tracking_number = 'TRACKING_123',
    updated_at = datetime('now')
WHERE queue_item_id = 'QUEUE_ITEM_ID'
"
```

---

## Troubleshooting

### Orders Not Processing

**Symptoms:**
- Checkout succeeds but no order created
- Payment taken but token not transferred

**Diagnosis:**
1. Check Stripe webhook delivery
   - Stripe Dashboard → Developers → Webhooks
   - Look for failed deliveries
   - Check response logs

2. Check database
```bash
sqlite3 arc-platform.db "
SELECT * FROM marketplace_orders
WHERE created_at > datetime('now', '-1 hour')
ORDER BY created_at DESC
"
```

3. Check financial transactions
```bash
sqlite3 arc-platform.db "
SELECT * FROM financial_transactions
WHERE created_at > datetime('now', '-1 hour')
ORDER BY created_at DESC
"
```

**Solutions:**
- **Webhook not delivered**: Manually settle order (see [Manual Order Settlement](#manual-order-settlement))
- **Database error**: Check logs, verify schema
- **Token already sold**: Refund customer, delist token

### Payouts Failing

**Symptoms:**
- POST /ops/payouts/initiate returns error
- Stripe transfer fails

**Common Causes:**

1. **Stripe Connect not onboarded**
   - Error: "STRIPE_NOT_CONNECTED"
   - Solution: Artist must complete onboarding

2. **Insufficient balance**
   - Error: "NO_PENDING_BALANCE"
   - Check: GET /payouts/earnings/:person_id
   - Verify transactions exist and are pending

3. **Below minimum threshold**
   - Default: $25 minimum
   - Configure in platform_config table

4. **Stripe account disabled**
   - Check Stripe Dashboard
   - May require additional verification

**Resolution:**
1. Check exact error in response
2. Verify Stripe Connect status
3. If urgent: Use manual payout with external transfer

### System Degraded

**Symptoms:**
- GET /admin/health returns `status: "degraded"`
- Slow response times
- Database errors

**Immediate Actions:**

1. **Check disk space**
```bash
df -h
# Database needs space for writes
```

2. **Check database lock**
```bash
sqlite3 arc-platform.db "PRAGMA busy_timeout=5000; SELECT 1;"
```

3. **Check process**
```bash
ps aux | grep node
# Verify server process running
```

4. **Check logs**
```bash
# Application logs (if using PM2)
pm2 logs arc-platform

# System logs
tail -f /var/log/syslog | grep arc
```

**Recovery:**
- Restart server if process crashed
- Clear locks: `sqlite3 arc-platform.db ".timeout 1000"`
- Scale up if load issue

---

## Emergency Procedures

### Database Corruption

**Signs:**
- "database disk image is malformed"
- Queries returning inconsistent data
- Write failures

**Recovery:**

1. **Stop application immediately**
```bash
pm2 stop arc-platform
# or kill process
```

2. **Verify corruption**
```bash
sqlite3 arc-platform.db "PRAGMA integrity_check;"
```

3. **Restore from backup**
```bash
# Find latest backup
ls -lt arc-platform-backup-*.db | head -1

# Restore
cp arc-platform-backup-YYYYMMDD.db arc-platform.db

# Verify
sqlite3 arc-platform.db "PRAGMA integrity_check;"
```

4. **Restart application**
```bash
pm2 start arc-platform
```

### Fraudulent Orders

**Detection:**
- Multiple orders from same IP in short time
- Unusual purchase patterns
- Chargeback notification from Stripe

**Immediate Actions:**

1. **Freeze account**
```bash
sqlite3 arc-platform.db "
UPDATE people
SET account_status = 'suspended'
WHERE person_id = 'SUSPICIOUS_PERSON_ID'
"
```

2. **Mark orders for review**
```bash
sqlite3 arc-platform.db "
UPDATE marketplace_orders
SET status = 'under_review'
WHERE buyer_person_id = 'SUSPICIOUS_PERSON_ID'
  AND status NOT IN ('cancelled', 'refunded')
"
```

3. **Hold payouts**
   - Do NOT initiate payouts for related transactions
   - Wait for Stripe dispute resolution

4. **Investigation**
   - Review order history: GET /admin/orders?buyer_person_id=PERSON_ID
   - Check Stripe Dashboard for disputes
   - Contact buyer if needed

5. **Resolution**
   - If legitimate: Unfreeze account, process normally
   - If fraudulent: Refund, ban account, report to Stripe

### Stripe Webhook Outage

**Symptoms:**
- Orders stuck in pending
- Payments successful but no settlement
- Stripe Dashboard shows webhook failures

**Temporary Fix** (manual processing):

1. **Get recent payment intents from Stripe Dashboard**
   - Stripe Dashboard → Payments
   - Filter: Last 24 hours, Status: Succeeded
   - Export list

2. **Manually settle each**
```bash
# For each payment intent
curl -X POST http://localhost:3000/ops/marketplace/manual-settle \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "checkout_session_id": "SESSION_ID_FROM_METADATA",
    "payment_reference": "STRIPE_PAYMENT_INTENT_ID",
    "payment_method": "stripe",
    "notes": "Manual settlement - webhook outage"
  }'
```

**Permanent Fix:**
1. Check webhook endpoint accessibility
```bash
curl -X POST https://yourdomain.com/webhooks/stripe \
  -H "Content-Type: application/json"
# Should return 400 (missing signature) not timeout
```

2. Verify webhook secret matches
   - Stripe Dashboard → Webhooks → Signing secret
   - Compare to STRIPE_WEBHOOK_SECRET env var

3. Check firewall/load balancer
   - Ensure POST /webhooks/stripe allowed
   - No rate limiting on webhook endpoint

---

## API Reference

### Admin Endpoints

All admin endpoints require `cap:ops.financials.read` or admin capability.

#### GET /admin/dashboard

**Response:**
```json
{
  "ok": true,
  "data": {
    "overview": {
      "orders_24h": 15,
      "revenue_24h_usd": 2450.00,
      "orders_7d": 98,
      "revenue_7d_usd": 15340.00,
      "pending_payout_usd": 8750.00
    },
    "recent_orders": [...],
    "health": {...}
  }
}
```

#### GET /admin/orders

**Query Parameters:**
- `limit`: Results per page (default: 50)
- `offset`: Pagination offset (default: 0)
- `status`: Filter by status (pending/confirmed/fulfilled/cancelled)
- `buyer_person_id`: Filter by buyer
- `date_from`: Start date (ISO8601)
- `date_to`: End date (ISO8601)

**Example:**
```bash
curl -X GET "http://localhost:3000/admin/orders?status=confirmed&limit=20" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

#### GET /admin/orders/:order_id

**Response includes:**
- Full order details
- Immutable items snapshot
- Financial transactions
- Print fulfillment status

#### GET /admin/health

**No auth required** (public health check)

**Response:**
```json
{
  "ok": true,
  "data": {
    "status": "healthy",
    "database": { "status": "healthy" },
    "stripe": { "enabled": true, "configured": true },
    "queues": { "print_fulfillment_pending": 5 }
  }
}
```

### Payout Endpoints

#### GET /ops/payouts/pending

**Query Parameters:**
- `minimum`: Minimum balance threshold (default: 25.00)

**Response:**
```json
{
  "ok": true,
  "data": {
    "minimum_threshold_usd": 25.00,
    "pending_payouts": [
      {
        "person_id": "artist123",
        "full_name": "Jane Artist",
        "email": "jane@example.com",
        "pending_balance_usd": 1250.00,
        "pending_transaction_count": 15,
        "oldest_pending_date": "2026-01-15T10:00:00.000Z"
      }
    ],
    "total_artists": 8,
    "total_pending_usd": 8750.00
  }
}
```

#### POST /ops/payouts/initiate/:person_id

**Request:**
```json
{
  "amount": 1250.00  // Optional - defaults to full pending balance
}
```

**Response:**
```json
{
  "ok": true,
  "message": "Payout initiated",
  "data": {
    "earning_id": "earn-uuid",
    "person_id": "artist123",
    "amount_usd": 1250.00,
    "payout_reference": "stripe:tr_xxx"
  }
}
```

### Manual Settlement

#### POST /ops/marketplace/manual-settle

**Request:**
```json
{
  "checkout_session_id": "session-uuid",
  "payment_reference": "CHECK-12345",
  "payment_method": "check",  // check, wire, cash
  "notes": "Received check payment"
}
```

---

## Appendix

### Database Queries

**Useful queries for operators:**

```sql
-- Orders pending settlement
SELECT * FROM marketplace_orders
WHERE status = 'pending'
ORDER BY created_at;

-- Revenue summary (last 30 days)
SELECT
  DATE(created_at) as date,
  COUNT(*) as orders,
  SUM(total_usd) as revenue
FROM marketplace_orders
WHERE created_at >= datetime('now', '-30 days')
GROUP BY DATE(created_at)
ORDER BY date;

-- Top selling tokens
SELECT
  t.token_id,
  m.title,
  COUNT(tt.transfer_id) as sales_count,
  SUM(tt.price_usd) as total_revenue
FROM tokens t
JOIN master_assets m ON t.master_id = m.master_id
JOIN token_transfers tt ON t.token_id = tt.token_id
WHERE tt.transfer_type = 'sale'
GROUP BY t.token_id
ORDER BY total_revenue DESC
LIMIT 10;

-- Artists with most earnings
SELECT
  p.person_id,
  p.full_name,
  SUM(ft.amount_usd) as total_earned
FROM financial_transactions ft
JOIN people p ON ft.to_person_id = p.person_id
WHERE ft.transaction_type IN ('sale', 'royalty')
  AND ft.status = 'completed'
GROUP BY p.person_id
ORDER BY total_earned DESC
LIMIT 10;
```

### Environment Variables

**Required:**
- `NODE_ENV`: production/development
- `PORT`: Server port (default: 3000)
- `DATABASE_URL`: SQLite file path (default: arc-platform.db)

**Optional (Stripe):**
- `STRIPE_ENABLED`: true/false (default: false)
- `STRIPE_SECRET_KEY`: sk_live_... or sk_test_...
- `STRIPE_WEBHOOK_SECRET`: whsec_...

**Optional (Blockchain):**
- `BLOCKCHAIN_ENABLED`: true/false (default: false)
- `ETHEREUM_PROVIDER_URL`: RPC endpoint
- `CONTRACT_ADDRESS`: NFT contract address

### Support Contacts

- **Technical Issues**: dev-team@arc-platform.com
- **Payment Issues**: payments@arc-platform.com
- **Artist Support**: artists@arc-platform.com
- **Emergency**: +1-XXX-XXX-XXXX (24/7 on-call)

---

**Last Updated**: 2026-02-05
**Document Version**: 1.0.0
