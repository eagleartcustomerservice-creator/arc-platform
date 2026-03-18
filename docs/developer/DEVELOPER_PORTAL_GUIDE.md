# ARC Developer Portal Guide

**Complete guide to building on the ARC platform**

Version 1.0 | Last Updated: February 2024

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [Getting Started](#getting-started)
3. [API Keys & Authentication](#api-keys--authentication)
4. [API Reference](#api-reference)
5. [Webhooks](#webhooks)
6. [Rate Limiting](#rate-limiting)
7. [Subscription Plans](#subscription-plans)
8. [Error Handling](#error-handling)
9. [Support](#support)
10. [Best Practices](#best-practices)

---

## Quick Start

**Get started in 5 minutes:**

### 1. Create Developer Account

```bash
curl -X POST https://api.arc.art/api/developers \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "user_abc123",
    "company_name": "Your Company",
    "developer_type": "startup"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "developer_id": "dev_xyz789",
    "tier": "free",
    "monthly_quota": 1000,
    "created_at": 1707350400
  }
}
```

### 2. Create API Key

```bash
curl -X POST https://api.arc.art/api/developers/dev_xyz789/keys \
  -H "Content-Type: application/json" \
  -d '{
    "key_name": "Production Key",
    "key_type": "live"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "api_key": "arc_live_1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p",
    "key_id": "key_abc123",
    "key_prefix": "arc_live_1a2b3c4d"
  },
  "message": "Save this API key securely. It will not be shown again."
}
```

### 3. Make Your First Request

```bash
curl -X GET https://api.arc.art/api/artworks \
  -H "Authorization: Bearer arc_live_1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p"
```

**That's it!** You're now ready to build on ARC.

---

## Getting Started

### Developer Types

Choose the type that best describes you:

| Type | Description | Typical Use Case |
|------|-------------|------------------|
| **Individual** | Solo developer, hobbyist | Personal projects, experiments |
| **Startup** | Small team, funded company | Building an art-tech product |
| **Enterprise** | Large organization | Museum, gallery, corporate integration |

### Account Setup

1. **Sign Up**: Create your developer account
2. **Verify Email**: Confirm your email address
3. **Create API Key**: Generate your first API key
4. **Test Connection**: Make a test API call
5. **Integrate**: Build your application

### Development vs Production

We recommend using **test mode** during development:

```javascript
// Test mode (sandbox data)
const testKey = 'arc_test_1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p';

// Production mode (real data)
const liveKey = 'arc_live_1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p';
```

**Test mode:**
- Separate database from production
- No charges for test transactions
- Ideal for development and QA

**Live mode:**
- Real production data
- Real transactions and charges
- Use only after thorough testing

---

## API Keys & Authentication

### Creating API Keys

Each API key has:
- **Name**: Human-readable identifier (e.g., "Production Server")
- **Type**: `live` or `test`
- **Scopes**: Optional permission restrictions
- **Expiration**: Optional expiration date

**Example:**
```bash
curl -X POST https://api.arc.art/api/developers/dev_xyz789/keys \
  -H "Content-Type: application/json" \
  -d '{
    "key_name": "Mobile App",
    "key_type": "live",
    "scopes": ["read:artworks", "write:orders"],
    "expires_at": 1735689600
  }'
```

### Using API Keys

Include your API key in the `Authorization` header:

```bash
Authorization: Bearer arc_live_1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p
```

**Example:**
```bash
curl -X GET https://api.arc.art/api/artworks \
  -H "Authorization: Bearer YOUR_API_KEY"
```

### API Key Security

**🔒 Security Best Practices:**

1. **Never commit keys to Git**
   ```bash
   # Add to .gitignore
   .env
   .env.local
   config/secrets.json
   ```

2. **Use environment variables**
   ```javascript
   const apiKey = process.env.ARC_API_KEY;
   ```

3. **Rotate keys regularly**
   - Create new key
   - Update all services
   - Revoke old key

4. **Separate test and live keys**
   - Use test keys in development
   - Use live keys only in production

5. **Restrict scopes when possible**
   ```json
   {
     "scopes": ["read:artworks", "read:marketplace"]
   }
   ```

### Revoking Keys

Immediately revoke compromised keys:

```bash
curl -X DELETE https://api.arc.art/api/developers/dev_xyz789/keys/key_abc123
```

---

## API Reference

### Base URL

```
https://api.arc.art
```

### Authentication

All API requests require authentication via API key:

```
Authorization: Bearer YOUR_API_KEY
```

### Response Format

All responses follow this structure:

```json
{
  "success": true,
  "data": { ... },
  "error": null
}
```

**Error response:**
```json
{
  "success": false,
  "error": "Invalid API key",
  "code": "INVALID_API_KEY"
}
```

### Core Endpoints

#### 1. Artworks API

**List artworks:**
```bash
GET /api/artworks
```

Query parameters:
- `limit` (integer): Results per page (default: 20, max: 100)
- `offset` (integer): Pagination offset
- `artist` (string): Filter by artist name
- `status` (string): Filter by status (active, sold, archived)

**Example:**
```bash
curl -X GET "https://api.arc.art/api/artworks?limit=10&artist=Mossback" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

**Response:**
```json
{
  "success": true,
  "data": {
    "artworks": [
      {
        "master_id": "mast_abc123",
        "title": "Sunset Over Mountains",
        "artist": "Mossback",
        "year_created": 2024,
        "medium": "Digital",
        "dimensions": "4000x3000",
        "price_cents": 120000,
        "status": "active"
      }
    ],
    "pagination": {
      "total": 150,
      "limit": 10,
      "offset": 0,
      "has_more": true
    }
  }
}
```

**Get artwork details:**
```bash
GET /api/artworks/{master_id}
```

**Get artwork metadata:**
```bash
GET /api/artworks/{master_id}/metadata
```

**Get artwork provenance:**
```bash
GET /api/artworks/{master_id}/provenance
```

#### 2. Marketplace API

**Create order:**
```bash
POST /api/marketplace/cart/checkout
```

**Request body:**
```json
{
  "items": [
    {
      "master_id": "mast_abc123",
      "type": "print",
      "quantity": 1
    }
  ],
  "shipping_address": {
    "name": "John Doe",
    "street": "123 Main St",
    "city": "New York",
    "state": "NY",
    "zip": "10001",
    "country": "US"
  }
}
```

**Get order status:**
```bash
GET /api/marketplace/orders/{order_id}
```

**Track shipment:**
```bash
GET /api/marketplace/orders/{order_id}/tracking
```

#### 3. Blockchain API

**Get wallet balance:**
```bash
GET /api/blockchain/balance/{wallet_address}
```

**Get NFT details:**
```bash
GET /api/blockchain/nft/{token_id}
```

**Verify provenance:**
```bash
GET /api/blockchain/provenance/{token_id}
```

#### 4. Licensing API

**Get license types:**
```bash
GET /api/enterprise/license-types
```

**Calculate license fee:**
```bash
POST /api/enterprise/calculate-fee
```

**Request body:**
```json
{
  "license_type_code": "commercial_limited",
  "client_type": "brand",
  "is_exclusive": false,
  "duration_days": 365,
  "territory": "north_america"
}
```

**Create license:**
```bash
POST /api/enterprise/licenses
```

**Track usage:**
```bash
POST /api/enterprise/usage/track
```

---

## Webhooks

### What are Webhooks?

Webhooks allow you to receive real-time notifications when events occur on the ARC platform.

**Example use cases:**
- Send customer confirmation email when order is placed
- Update inventory when print sells out
- Notify users when NFT is minted
- Track license renewals

### Setting Up Webhooks

**1. Create webhook endpoint:**
```bash
curl -X POST https://api.arc.art/api/developers/dev_xyz789/webhooks \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-app.com/webhooks/arc",
    "description": "Production webhook",
    "events": [
      "order.created",
      "order.completed",
      "nft.minted"
    ]
  }'
```

**2. Implement webhook handler:**
```javascript
const express = require('express');
const crypto = require('crypto');

app.post('/webhooks/arc', express.raw({type: 'application/json'}), (req, res) => {
  const signature = req.headers['arc-signature'];
  const payload = req.body;

  // Verify signature
  const expectedSignature = crypto
    .createHmac('sha256', process.env.WEBHOOK_SECRET)
    .update(payload)
    .digest('hex');

  if (signature !== `sha256=${expectedSignature}`) {
    return res.status(401).send('Invalid signature');
  }

  // Parse event
  const event = JSON.parse(payload);

  // Handle event
  switch (event.type) {
    case 'order.created':
      console.log('New order:', event.data.order_id);
      // Send confirmation email
      break;
    case 'nft.minted':
      console.log('NFT minted:', event.data.token_id);
      // Update database
      break;
  }

  res.status(200).send('OK');
});
```

### Available Events

| Event | Description | Payload |
|-------|-------------|---------|
| `artwork.created` | New artwork published | `{ master_id, title }` |
| `artwork.updated` | Artwork metadata updated | `{ master_id, changes }` |
| `order.created` | New order placed | `{ order_id, total_cents }` |
| `order.completed` | Order fulfilled | `{ order_id, tracking_number }` |
| `order.cancelled` | Order cancelled | `{ order_id, reason }` |
| `license.created` | New license signed | `{ agreement_id, license_type }` |
| `license.renewed` | License renewed | `{ agreement_id, renewal_period }` |
| `license.expired` | License expired | `{ agreement_id, expired_at }` |
| `nft.minted` | NFT minted | `{ token_id, contract_address }` |
| `nft.transferred` | NFT transferred | `{ token_id, from_address, to_address }` |

### Webhook Signature Verification

**Always verify webhook signatures** to ensure requests are from ARC:

```javascript
function verifyWebhookSignature(payload, signature, secret) {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  return signature === `sha256=${expectedSignature}`;
}
```

### Webhook Retries

If your endpoint returns an error (non-2xx status code), we'll retry:

- **Attempt 1**: Immediately
- **Attempt 2**: 1 minute later
- **Attempt 3**: 5 minutes later
- **Attempt 4**: 30 minutes later (final attempt)

After 4 failed attempts, the webhook is marked as failed and you'll be notified.

### Testing Webhooks

Use tools like **ngrok** or **localtunnel** to test webhooks locally:

```bash
# Install ngrok
npm install -g ngrok

# Start tunnel
ngrok http 3000

# Use the public URL in your webhook configuration
https://abc123.ngrok.io/webhooks/arc
```

---

## Rate Limiting

### Rate Limit Tiers

| Tier | Requests/Month | Requests/Second | Burst |
|------|----------------|-----------------|-------|
| **Free** | 1,000 | 1 req/s | 5 |
| **Starter** | 10,000 | 5 req/s | 20 |
| **Professional** | 100,000 | 20 req/s | 100 |
| **Enterprise** | Unlimited | 100 req/s | 500 |

### Rate Limit Headers

Every API response includes rate limit headers:

```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 847
X-RateLimit-Reset: 1707436800
```

**Example response:**
```bash
HTTP/1.1 200 OK
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 847
X-RateLimit-Reset: 1707436800
Content-Type: application/json

{
  "success": true,
  "data": { ... }
}
```

### Rate Limit Exceeded

When you exceed your rate limit:

```bash
HTTP/1.1 429 Too Many Requests
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1707436800
Retry-After: 60

{
  "success": false,
  "error": "Rate limit exceeded",
  "code": "RATE_LIMIT_EXCEEDED",
  "retry_after": 60
}
```

### Handling Rate Limits

**Implement exponential backoff:**

```javascript
async function makeAPIRequest(url, options, retries = 3) {
  try {
    const response = await fetch(url, options);

    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get('Retry-After') || '60');

      if (retries > 0) {
        await sleep(retryAfter * 1000);
        return makeAPIRequest(url, options, retries - 1);
      }
    }

    return response;
  } catch (error) {
    if (retries > 0) {
      await sleep(1000 * (4 - retries)); // Exponential backoff
      return makeAPIRequest(url, options, retries - 1);
    }
    throw error;
  }
}
```

### Best Practices

1. **Cache responses** when possible
2. **Batch requests** to reduce API calls
3. **Monitor usage** via dashboard
4. **Upgrade tier** before hitting limits
5. **Handle 429 errors** gracefully

---

## Subscription Plans

### Free Tier

**Perfect for:** Hobbyists, testing, small projects

**Features:**
- 1,000 API calls/month
- 1 req/second
- Read-only API access
- Community support
- 1 API key

**Price:** $0/month

### Starter ($99/month)

**Perfect for:** Startups, growing projects

**Features:**
- 10,000 API calls/month
- 5 req/second
- Full API access
- Email support (24-48 hour response)
- 5 API keys
- Webhooks
- Test mode

**Price:** $99/month or $999/year (save 17%)

### Professional ($499/month)

**Perfect for:** Production apps, agencies

**Features:**
- 100,000 API calls/month
- 20 req/second
- Full API access
- Priority support (4-8 hour response)
- Unlimited API keys
- Webhooks
- Advanced analytics
- AI endpoints

**Price:** $499/month or $4,999/year (save 17%)

### Enterprise (Custom)

**Perfect for:** Museums, large galleries, corporations

**Features:**
- Unlimited API calls
- 100 req/second
- Full API access
- Dedicated support (1 hour response)
- Unlimited API keys
- Webhooks
- Advanced analytics
- AI endpoints
- Custom integrations
- 99.9% uptime SLA
- Dedicated account manager

**Price:** Starting at $5,000/month (custom pricing)

**Contact:** enterprise@arc.art

### Upgrading Plans

**Upgrade via API:**
```bash
curl -X POST https://api.arc.art/api/developers/dev_xyz789/subscription \
  -H "Content-Type: application/json" \
  -d '{
    "plan_code": "professional",
    "billing_interval": "annual"
  }'
```

**Upgrade via Dashboard:**
1. Go to Settings → Billing
2. Click "Upgrade Plan"
3. Select new tier
4. Enter payment details
5. Confirm upgrade

### Usage Overages

If you exceed your monthly quota:

- **Free Tier**: API calls blocked until next month
- **Starter/Professional**: $0.01 per overage request
- **Enterprise**: Unlimited (no overages)

**View usage:**
```bash
curl -X GET https://api.arc.art/api/developers/dev_xyz789/usage/current \
  -H "Authorization: Bearer YOUR_API_KEY"
```

---

## Error Handling

### HTTP Status Codes

| Code | Meaning | Action |
|------|---------|--------|
| `200` | Success | Request completed successfully |
| `201` | Created | Resource created successfully |
| `400` | Bad Request | Check request parameters |
| `401` | Unauthorized | Invalid or missing API key |
| `403` | Forbidden | Insufficient permissions |
| `404` | Not Found | Resource doesn't exist |
| `429` | Too Many Requests | Rate limit exceeded, retry later |
| `500` | Server Error | Contact support |

### Error Response Format

```json
{
  "success": false,
  "error": "Invalid API key",
  "code": "INVALID_API_KEY",
  "details": {
    "key_prefix": "arc_live_1a2b3c4d"
  }
}
```

### Error Codes

| Code | Description | Resolution |
|------|-------------|------------|
| `INVALID_API_KEY` | API key is invalid or revoked | Verify key or create new one |
| `RATE_LIMIT_EXCEEDED` | Too many requests | Wait and retry |
| `INSUFFICIENT_QUOTA` | Monthly quota exceeded | Upgrade plan or wait for reset |
| `INVALID_PARAMETERS` | Request parameters invalid | Check API documentation |
| `RESOURCE_NOT_FOUND` | Resource doesn't exist | Verify resource ID |
| `PERMISSION_DENIED` | Insufficient permissions | Check API key scopes |

### Handling Errors

**Example error handling:**

```javascript
async function getArtwork(masterId) {
  try {
    const response = await fetch(`https://api.arc.art/api/artworks/${masterId}`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });

    const data = await response.json();

    if (!data.success) {
      throw new Error(data.error);
    }

    return data.data;
  } catch (error) {
    console.error('Error fetching artwork:', error);

    // Handle specific error codes
    if (error.code === 'RATE_LIMIT_EXCEEDED') {
      // Wait and retry
      await sleep(60000);
      return getArtwork(masterId);
    }

    throw error;
  }
}
```

---

## Support

### Support Levels

| Tier | Support Level | Response Time | Channels |
|------|---------------|---------------|----------|
| **Free** | Community | Best effort | Forum, docs |
| **Starter** | Email | 24-48 hours | Email, docs |
| **Professional** | Priority | 4-8 hours | Email, docs, chat |
| **Enterprise** | Dedicated | 1 hour | Email, docs, chat, phone |

### Creating Support Tickets

**Via API:**
```bash
curl -X POST https://api.arc.art/api/developers/dev_xyz789/tickets \
  -H "Content-Type: application/json" \
  -d '{
    "subject": "API returning 500 errors",
    "description": "Getting 500 errors on /api/artworks endpoint",
    "priority": "high",
    "category": "technical"
  }'
```

**Via Dashboard:**
1. Go to Support → New Ticket
2. Fill in details
3. Click Submit

**Via Email:**
support@arc.art

### Resources

- **Documentation**: https://docs.arc.art
- **API Reference**: https://api.arc.art/docs
- **Community Forum**: https://community.arc.art
- **Status Page**: https://status.arc.art
- **GitHub**: https://github.com/arc-platform

---

## Best Practices

### 1. Security

**✅ DO:**
- Store API keys in environment variables
- Use HTTPS for all requests
- Verify webhook signatures
- Rotate keys regularly
- Use test mode for development

**❌ DON'T:**
- Commit keys to version control
- Share keys via email or chat
- Use live keys in client-side code
- Ignore security warnings

### 2. Performance

**✅ DO:**
- Cache responses when possible
- Use pagination for large datasets
- Implement request retry logic
- Monitor API usage
- Use webhooks instead of polling

**❌ DON'T:**
- Make unnecessary API calls
- Poll endpoints repeatedly
- Ignore rate limit headers
- Skip error handling

### 3. Integration

**✅ DO:**
- Read API documentation thoroughly
- Test in test mode first
- Handle all error cases
- Log API requests for debugging
- Monitor webhook deliveries

**❌ DON'T:**
- Skip testing edge cases
- Assume requests always succeed
- Ignore webhook failures
- Deploy without monitoring

### 4. Monitoring

**Track these metrics:**
- API request volume
- Error rates
- Response times
- Rate limit usage
- Webhook delivery success

**Set up alerts for:**
- Error rate > 5%
- Response time > 2 seconds
- Rate limit > 80% used
- Webhook failures > 3

### 5. Cost Optimization

**Save money by:**
- Caching frequently accessed data
- Batching requests when possible
- Using appropriate tier for usage
- Monitoring overage charges
- Upgrading to annual billing

---

## SDK Libraries

### JavaScript/TypeScript

```bash
npm install @arc/sdk
```

```javascript
import { ArcClient } from '@arc/sdk';

const arc = new ArcClient({
  apiKey: process.env.ARC_API_KEY
});

// Get artwork
const artwork = await arc.artworks.get('mast_abc123');

// Create order
const order = await arc.marketplace.createOrder({
  artwork_id: 'mast_abc123',
  type: 'print',
  quantity: 1
});
```

### Python

```bash
pip install arc-python
```

```python
from arc import ArcClient

arc = ArcClient(api_key=os.getenv('ARC_API_KEY'))

# Get artwork
artwork = arc.artworks.get('mast_abc123')

# Create order
order = arc.marketplace.create_order({
    'artwork_id': 'mast_abc123',
    'type': 'print',
    'quantity': 1
})
```

### Swift

```swift
import ArcSDK

let arc = ArcClient(apiKey: ProcessInfo.processInfo.environment["ARC_API_KEY"])

// Get artwork
let artwork = try await arc.artworks.get("mast_abc123")

// Create order
let order = try await arc.marketplace.createOrder(
    artworkId: "mast_abc123",
    type: .print,
    quantity: 1
)
```

---

## Examples

### Example 1: Display Artwork Gallery

```javascript
// Fetch and display artworks
async function displayGallery() {
  const response = await fetch('https://api.arc.art/api/artworks?limit=20', {
    headers: {
      'Authorization': `Bearer ${apiKey}`
    }
  });

  const { data } = await response.json();

  data.artworks.forEach(artwork => {
    const div = document.createElement('div');
    div.innerHTML = `
      <img src="${artwork.thumbnail_url}" alt="${artwork.title}">
      <h3>${artwork.title}</h3>
      <p>by ${artwork.artist}</p>
      <p>$${(artwork.price_cents / 100).toFixed(2)}</p>
    `;
    document.getElementById('gallery').appendChild(div);
  });
}
```

### Example 2: Process Orders

```javascript
// Handle order webhook
app.post('/webhooks/arc', async (req, res) => {
  const event = req.body;

  if (event.type === 'order.created') {
    const orderId = event.data.order_id;

    // Send confirmation email
    await sendEmail({
      to: event.data.customer_email,
      subject: 'Order Confirmation',
      body: `Your order ${orderId} has been received!`
    });

    // Update inventory
    await updateInventory(event.data.items);

    // Log to analytics
    await logAnalytics('order_created', event.data);
  }

  res.status(200).send('OK');
});
```

### Example 3: Track License Usage

```javascript
// Track when licensed artwork is displayed
async function trackLicenseUsage(masterId, impressions) {
  const response = await fetch('https://api.arc.art/api/enterprise/usage/track', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      master_id: masterId,
      impressions: impressions,
      timestamp: Date.now()
    })
  });

  const { data } = await response.json();
  console.log('Usage tracked:', data);
}
```

---

## Changelog

### Version 1.0 (February 2024)
- Initial release
- Developer accounts and API keys
- Usage tracking and rate limiting
- Webhooks system
- Subscription plans
- Support tickets

---

## Get Help

**Questions?** We're here to help!

- **Email**: support@arc.art
- **Chat**: Available in dashboard
- **Forum**: https://community.arc.art
- **Twitter**: @ARCPlatform

---

**Built with ❤️ by the ARC team**
