# Stripe Integration Guide

**Status**: ✅ Implemented (optional, graceful fallback to manual settlement)

---

## Overview

The ARC platform integrates with Stripe for automated payment processing while maintaining manual settlement as a fallback option. The system gracefully handles both modes without requiring code changes.

### Key Features

- **Graceful Degradation**: System works with or without Stripe configured
- **Environment-Based**: Enable/disable via environment variables
- **Identical Database Records**: Both payment methods produce the same data structure
- **Backward Compatible**: Manual settlement continues to work alongside Stripe
- **Webhook Security**: Signature verification prevents unauthorized settlement attempts

---

## Quick Start

### 1. Install Stripe SDK

Already installed in this project:
```bash
npm install stripe@latest
```

### 2. Set Environment Variables

```bash
# Enable Stripe
STRIPE_ENABLED=true

# Production keys
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...

# OR Test keys for development
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

### 3. Configure Stripe Webhook

1. Go to Stripe Dashboard → Developers → Webhooks
2. Add endpoint: `https://yourdomain.com/webhooks/stripe`
3. Select events to listen for:
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed` (optional - for logging/alerts)
4. Copy the signing secret to `STRIPE_WEBHOOK_SECRET`

### 4. Test the Integration

```bash
# Test with Stripe disabled (graceful fallback)
npm run build:app
node tests/stripe-graceful-fallback.test.mjs

# Test with Stripe enabled (requires test keys)
STRIPE_ENABLED=true \
STRIPE_SECRET_KEY=sk_test_... \
STRIPE_WEBHOOK_SECRET=whsec_... \
node tests/stripe-integration.test.mjs
```

---

## How It Works

### Payment Flow

#### With Stripe Enabled:

```
1. Customer adds items to cart
   POST /marketplace/cart
   POST /marketplace/cart/{cart_id}/items

2. Customer initiates checkout
   POST /marketplace/checkout
   → StripeServiceImpl.createPaymentIntent()
   → Returns clientSecret for Stripe Elements

3. Customer completes payment on frontend
   → Stripe processes payment
   → Fires webhook: payment_intent.succeeded

4. Webhook settles order
   POST /webhooks/stripe
   → Verify signature
   → Extract checkoutSessionId from metadata
   → MarketplaceService.settleOrder()
   → Transfer token, create financial records
```

#### With Stripe Disabled:

```
1. Customer adds items to cart (same as above)

2. Customer initiates checkout
   POST /marketplace/checkout
   → StripeServiceImpl.isEnabled() returns false
   → Returns manual_settlement_required: true

3. Customer pays offline (check, wire, cash)

4. Operator manually settles
   POST /ops/marketplace/manual-settle
   → MarketplaceService.settleOrder()
   → Same settlement logic as Stripe webhook
```

### Settlement Process

Both Stripe and manual settlement call the same `MarketplaceService.settleOrder()` method, ensuring identical behavior:

1. ✅ Creates marketplace order with immutable items snapshot
2. ✅ Transfers token ownership to buyer
3. ✅ Records token transfer in `token_transfers`
4. ✅ Creates financial transactions (platform fee, royalty, payout)
5. ✅ Updates listing status to `sold`
6. ✅ Enqueues print fulfillment (if print order)
7. ✅ Resets holder duration for new owner
8. ✅ Optionally enqueues blockchain mint

---

## Implementation Details

### StripeServiceImpl

Located at: `src/services/stripe-impl.ts`

```typescript
export class StripeServiceImpl {
  private stripe: Stripe | null = null;
  private webhookSecret: string | null = null;
  private enabled: boolean = false;

  constructor() {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    const enabled = process.env.STRIPE_ENABLED === 'true';

    if (enabled && secretKey) {
      this.stripe = new Stripe(secretKey, {
        apiVersion: '2026-01-28.clover',
        typescript: true
      });
      this.webhookSecret = webhookSecret || null;
      this.enabled = true;
    }
  }

  isEnabled(): boolean {
    return this.enabled && this.stripe !== null;
  }

  async createPaymentIntent(params: PaymentIntentParams): Promise<{
    paymentIntentId: string;
    clientSecret: string;
  }> { ... }

  verifyWebhook(payload: string | Buffer, signature: string): Stripe.Event { ... }

  async handleWebhookEvent(event: Stripe.Event): Promise<string | null> { ... }

  // Stripe Connect methods (for artist payouts)
  async createConnectedAccount(...): Promise<Stripe.Account> { ... }
  async createAccountLink(...): Promise<Stripe.AccountLink> { ... }
  async transferToConnectedAccount(...): Promise<Stripe.Transfer> { ... }
}
```

### Checkout Endpoint

Located at: `src/routes/marketplace.ts`

```typescript
fastify.post('/marketplace/checkout', async (request, reply) => {
  // ... validation ...

  const marketplaceService = new MarketplaceService(db, request.log);
  const checkoutSession = marketplaceService.createCheckoutSession({
    cart_id,
    person_id,
    email
  });

  const stripeServiceImpl = new StripeServiceImpl();

  if (!stripeServiceImpl.isEnabled()) {
    // Stripe not configured - return for manual settlement
    return reply.send({
      ok: true,
      message: 'Checkout session created. Use /ops/marketplace/manual-settle to complete payment.',
      data: {
        ...checkoutSession,
        payment_method: 'manual',
        manual_settlement_required: true
      }
    });
  }

  // Stripe enabled - create payment intent
  const { paymentIntentId, clientSecret } = await stripeServiceImpl.createPaymentIntent({
    amount: Math.round(checkoutSession.total_usd * 100), // Convert to cents
    metadata: {
      checkoutSessionId: checkoutSession.session_id,
      cartId: cart_id,
      personId: person_id,
      email
    },
    description: `ARC Marketplace Order - ${checkoutSession.session_id}`
  });

  // Update session with payment intent ID
  db.prepare('UPDATE checkout_sessions SET payment_intent_id = ? WHERE session_id = ?')
    .run(paymentIntentId, checkoutSession.session_id);

  return reply.send({
    ok: true,
    message: 'Checkout session created with Stripe payment intent',
    data: {
      ...checkoutSession,
      payment_intent_id: paymentIntentId,
      client_secret: clientSecret,
      payment_method: 'stripe'
    }
  });
});
```

### Webhook Endpoint

Located at: `src/routes/webhooks.ts`

```typescript
const webhooksRoutes: FastifyPluginAsync = async (fastify) => {
  const stripeService = new StripeServiceImpl();

  fastify.post('/webhooks/stripe', {
    config: { rawBody: true } // Required for signature verification
  }, async (request, reply) => {
    if (!stripeService.isEnabled()) {
      return reply.code(400).send({
        error: 'Stripe webhooks not configured',
        message: 'Set STRIPE_ENABLED=true and STRIPE_WEBHOOK_SECRET to enable webhooks'
      });
    }

    const signature = request.headers['stripe-signature'] as string;
    if (!signature) {
      return reply.code(400).send({ error: 'Missing stripe-signature header' });
    }

    // Verify webhook signature
    const rawBody = (request as any).rawBody || JSON.stringify(request.body);
    const event = stripeService.verifyWebhook(rawBody, signature);

    // Handle the event
    const paymentIntentId = await stripeService.handleWebhookEvent(event);

    if (paymentIntentId && event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object as any;
      const checkoutSessionId = paymentIntent.metadata?.checkoutSessionId;

      if (!checkoutSessionId) {
        fastify.log.warn({ payment_intent_id: paymentIntentId },
          'Payment intent missing checkoutSessionId metadata');
        return reply.code(200).send({ received: true, settled: false });
      }

      // Settle the order using marketplace service
      const db = (fastify as any).db;
      const marketplaceService = new MarketplaceService(db, fastify.log);

      try {
        const order = marketplaceService.settleOrder(checkoutSessionId, paymentIntentId);

        fastify.log.info({
          order_id: order.order_id,
          order_number: order.order_number,
          checkout_session_id: checkoutSessionId,
          payment_intent_id: paymentIntentId
        }, 'Order settled via Stripe webhook');

        return reply.code(200).send({ received: true, settled: true, order_id: order.order_id });
      } catch (err: any) {
        fastify.log.error({
          error: err.message,
          checkout_session_id: checkoutSessionId,
          payment_intent_id: paymentIntentId
        }, 'Failed to settle order from Stripe webhook');

        return reply.code(500).send({
          received: true,
          settled: false,
          error: 'Settlement failed'
        });
      }
    }

    return reply.code(200).send({ received: true });
  });
};
```

---

## Frontend Integration

### Stripe Elements (React Example)

```jsx
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';

const stripePromise = loadStripe('pk_test_...');

function CheckoutForm({ clientSecret, checkoutSessionId }) {
  const stripe = useStripe();
  const elements = useElements();

  const handleSubmit = async (e) => {
    e.preventDefault();

    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/order/${checkoutSessionId}`,
      },
    });

    if (error) {
      // Show error to customer
      console.error(error.message);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <PaymentElement />
      <button disabled={!stripe}>Pay</button>
    </form>
  );
}

export default function Checkout() {
  const [clientSecret, setClientSecret] = useState(null);
  const [sessionId, setSessionId] = useState(null);

  useEffect(() => {
    // Create checkout session
    fetch('/marketplace/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cart_id, person_id, email })
    })
      .then(res => res.json())
      .then(data => {
        if (data.data.manual_settlement_required) {
          // Stripe not configured - show manual payment instructions
          window.location = '/manual-payment';
        } else {
          setClientSecret(data.data.client_secret);
          setSessionId(data.data.session_id);
        }
      });
  }, []);

  return (
    <Elements stripe={stripePromise} options={{ clientSecret }}>
      <CheckoutForm clientSecret={clientSecret} checkoutSessionId={sessionId} />
    </Elements>
  );
}
```

---

## Testing

### Test Stripe Keys

Get test keys from: https://dashboard.stripe.com/test/apikeys

```bash
STRIPE_ENABLED=true
STRIPE_SECRET_KEY=sk_test_51...
STRIPE_WEBHOOK_SECRET=whsec_...
```

### Test Cards

| Card Number | Description |
|-------------|-------------|
| 4242 4242 4242 4242 | Success |
| 4000 0000 0000 9995 | Declined (insufficient funds) |
| 4000 0000 0000 0002 | Declined (card declined) |
| 4000 0025 0000 3155 | Requires authentication (3D Secure) |

Use any future expiry date and any 3-digit CVC.

### Test Webhook Locally

Use Stripe CLI to forward webhooks to localhost:

```bash
# Install Stripe CLI: https://stripe.com/docs/stripe-cli

# Login
stripe login

# Forward webhooks to local server
stripe listen --forward-to localhost:3000/webhooks/stripe

# Trigger test events
stripe trigger payment_intent.succeeded
```

### Automated Tests

```bash
# Test graceful fallback (Stripe disabled)
node tests/stripe-graceful-fallback.test.mjs

# Test with Stripe enabled (requires test keys)
STRIPE_ENABLED=true \
STRIPE_SECRET_KEY=sk_test_... \
STRIPE_WEBHOOK_SECRET=whsec_... \
node tests/stripe-integration.test.mjs
```

---

## Production Deployment

### 1. Get Production Keys

1. Go to https://dashboard.stripe.com/apikeys
2. Switch to "Live mode"
3. Copy "Secret key" (starts with `sk_live_`)
4. Create webhook endpoint for production domain
5. Copy "Signing secret" (starts with `whsec_`)

### 2. Set Environment Variables

```bash
STRIPE_ENABLED=true
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

### 3. Verify Webhook

```bash
# Test production webhook
curl -X POST https://yourdomain.com/webhooks/stripe \
  -H "stripe-signature: test" \
  -d '{"type":"payment_intent.succeeded"}'

# Should return 400 with "Invalid signature" (expected - signature verification working)
```

### 4. Monitor Webhooks

- Stripe Dashboard → Developers → Webhooks → [Your Endpoint]
- Check delivery status and response logs
- Set up alerts for failed deliveries

---

## Stripe Connect (Artist Payouts)

The `StripeServiceImpl` includes methods for Stripe Connect, enabling direct payouts to artists:

### Create Connected Account

```typescript
const account = await stripeService.createConnectedAccount({
  email: 'artist@example.com',
  country: 'US',
  business_type: 'individual',
  capabilities: ['transfers']
});
```

### Create Account Link (Onboarding)

```typescript
const accountLink = await stripeService.createAccountLink(
  account.id,
  'https://yourdomain.com/connect/return',
  'https://yourdomain.com/connect/refresh'
);

// Redirect artist to accountLink.url to complete onboarding
```

### Transfer Funds to Artist

```typescript
const transfer = await stripeService.transferToConnectedAccount({
  amount: 4500, // $45.00 in cents
  connectedAccountId: 'acct_...',
  transferGroup: `order-${order_id}`,
  metadata: { order_id, artist_person_id }
});
```

---

## Troubleshooting

### Error: "Stripe is not configured"

**Cause**: Stripe SDK not initialized
**Fix**: Set `STRIPE_ENABLED=true` and `STRIPE_SECRET_KEY`

### Error: "Stripe webhooks not configured"

**Cause**: Webhook endpoint called but Stripe not enabled
**Fix**: Set `STRIPE_ENABLED=true` and `STRIPE_WEBHOOK_SECRET`

### Error: "Invalid signature"

**Cause**: Webhook signature verification failed
**Fix**:
- Ensure `STRIPE_WEBHOOK_SECRET` matches Stripe Dashboard
- Ensure raw body is passed to `verifyWebhook()` (not JSON-parsed)
- Check that Fastify `rawBody` plugin is enabled

### Error: "Payment intent missing checkoutSessionId metadata"

**Cause**: Checkout session ID not stored in Stripe payment intent metadata
**Fix**: Update checkout endpoint to include `checkoutSessionId` in payment intent metadata

### Webhook Not Receiving Events

**Check**:
1. Webhook URL is publicly accessible
2. Webhook endpoint is registered in Stripe Dashboard
3. Events are selected (`payment_intent.succeeded`)
4. Firewall/load balancer allows POST requests to `/webhooks/stripe`

### Payments Succeeding But Orders Not Settling

**Check**:
1. Webhook signature verification passing
2. Checkout session ID extracted from payment intent metadata
3. `MarketplaceService.settleOrder()` not throwing errors
4. Database constraints not blocking settlement
5. Application logs for settlement errors

---

## Security Considerations

### Webhook Signature Verification

**Always verify webhook signatures** before processing events. Without verification, attackers could send fake webhooks to settle orders without payment.

```typescript
// ✅ SECURE - Verifies signature
const event = stripeService.verifyWebhook(rawBody, signature);

// ❌ INSECURE - Trusts all webhooks
const event = JSON.parse(request.body);
```

### API Key Security

- **Never** commit API keys to git
- **Never** expose secret keys in client-side code
- Use environment variables for all keys
- Rotate keys if compromised
- Use test keys for development, live keys only in production

### HTTPS Required

Stripe requires HTTPS for production webhooks. Use a valid SSL certificate.

---

## Comparison: Stripe vs Manual Settlement

| Feature | Stripe | Manual Settlement |
|---------|--------|-------------------|
| **Payment Processing** | Automated | Operator-initiated |
| **Customer Experience** | Instant checkout | Offline coordination |
| **Transaction Fees** | 2.9% + $0.30 | None (your processing costs) |
| **Settlement Speed** | Seconds (via webhook) | Hours/days (manual) |
| **Refunds** | API-driven | Manual process |
| **International** | 135+ currencies | Check/wire only |
| **Setup Complexity** | Medium (API keys, webhooks) | None |
| **Best For** | Online sales, automation | VIP customers, large transactions |

---

## Migration Path

### Starting Without Stripe

1. Deploy with Stripe disabled (`STRIPE_ENABLED=false`)
2. Use manual settlement for all orders
3. Test manual settlement workflow thoroughly

### Adding Stripe Later

1. Get Stripe API keys (test mode first)
2. Set environment variables
3. Test checkout and webhook in test mode
4. Deploy to production with live keys
5. Keep manual settlement for edge cases

### Running Both Simultaneously

- Stripe for most transactions
- Manual settlement for:
  - VIP customers with wire payments
  - International customers without Stripe
  - Large enterprise transactions
  - Payment processor downtime

---

## See Also

- **Manual Settlement Guide**: `docs/MANUAL-SETTLEMENT-QUICKSTART.md`
- **Marketplace Engine**: `docs/MARKETPLACE-ENGINE.md`
- **Economic Engine**: `docs/ECONOMIC-ENGINE.md`
- **Implementation**: `src/services/stripe-impl.ts`, `src/routes/webhooks.ts`
- **Stripe Documentation**: https://stripe.com/docs/api
- **Stripe Connect**: https://stripe.com/docs/connect

---

**Last Updated**: 2026-02-05
**Status**: ✅ Production Ready (Graceful Fallback Mode)
