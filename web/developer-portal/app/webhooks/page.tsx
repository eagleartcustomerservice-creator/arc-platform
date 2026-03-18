import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Webhooks — ARC Developer Portal',
  description: 'Webhook event catalog, payload examples, and security verification guide',
};

/* ────────────────────────────────────────────────────────────
   Event catalog
   ──────────────────────────────────────────────────────────── */

interface WebhookEvent {
  name: string;
  description: string;
}

interface EventCategory {
  category: string;
  events: WebhookEvent[];
}

const EVENT_CATALOG: EventCategory[] = [
  {
    category: 'Artwork',
    events: [
      { name: 'artwork.created', description: 'A new artwork master has been registered in the system.' },
      { name: 'artwork.updated', description: 'Artwork metadata or state has been modified.' },
      { name: 'artwork.deleted', description: 'An artwork master has been removed or archived.' },
    ],
  },
  {
    category: 'Marketplace',
    events: [
      { name: 'order.created', description: 'A new purchase order has been initiated.' },
      { name: 'order.completed', description: 'An order has been fulfilled and payment settled.' },
      { name: 'order.cancelled', description: 'An order has been cancelled before completion.' },
    ],
  },
  {
    category: 'Licensing',
    events: [
      { name: 'license.created', description: 'A new license agreement has been issued.' },
      { name: 'license.renewed', description: 'An existing license has been extended or renewed.' },
      { name: 'license.expired', description: 'A license has reached its expiration date.' },
    ],
  },
  {
    category: 'Blockchain',
    events: [
      { name: 'nft.minted', description: 'A new NFT has been minted on-chain.' },
      { name: 'nft.transferred', description: 'An NFT ownership has been transferred to a new address.' },
    ],
  },
  {
    category: 'ARC TV',
    events: [
      { name: 'device.registered', description: 'A new display device has been registered.' },
      { name: 'playlist.played', description: 'A playlist has begun playback on a device.' },
    ],
  },
];

/* ────────────────────────────────────────────────────────────
   Code snippets
   ──────────────────────────────────────────────────────────── */

const EXAMPLE_PAYLOAD = `{
  "event_type": "artwork.created",
  "event_id": "evt_abc123",
  "timestamp": "2026-03-10T12:00:00Z",
  "data": {
    "master_id": "mst_xyz",
    "title": "Sunset Over Mountains",
    "creator_person_id": "person_abc"
  }
}`;

const VERIFICATION_CODE = `import crypto from 'crypto';

function verifyWebhook(
  payload: string,
  signature: string,
  secret: string
): boolean {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}

// Usage in an Express/Fastify handler:
app.post('/webhooks/arc', (req, res) => {
  const signature = req.headers['x-arc-signature'] as string;
  const rawBody = JSON.stringify(req.body);

  if (!verifyWebhook(rawBody, signature, process.env.ARC_WEBHOOK_SECRET!)) {
    return res.status(401).send('Invalid signature');
  }

  // Process event asynchronously
  processEvent(req.body).catch(console.error);
  res.status(200).send('OK');
});`;

/* ────────────────────────────────────────────────────────────
   Component
   ──────────────────────────────────────────────────────────── */

export default function WebhooksPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Header */}
      <h1 className="text-4xl font-bold tracking-tight text-arc-text-1">Webhooks</h1>
      <p className="mt-3 max-w-3xl text-lg text-arc-text-2">
        Receive real-time event notifications via HMAC-signed HTTP callbacks. Configure endpoints
        in your dashboard and subscribe to the events that matter to your integration.
      </p>

      {/* ── Event catalog ───────────────────────────────────── */}
      <section className="mt-12">
        <h2 className="text-2xl font-bold text-arc-text-1">Event Types</h2>
        <p className="mt-2 text-sm text-arc-text-2">
          Subscribe to any combination of events. Each event is delivered with a JSON payload
          containing the event type, a unique event ID, timestamp, and relevant data.
        </p>

        <div className="mt-8 space-y-6">
          {EVENT_CATALOG.map((category) => (
            <div
              key={category.category}
              className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden"
            >
              <div className="border-b border-arc-border-1 bg-arc-bg-1 px-6 py-3">
                <h3 className="text-sm font-semibold uppercase tracking-widest text-arc-text-3">
                  {category.category}
                </h3>
              </div>
              <div className="divide-y divide-arc-border-1/50">
                {category.events.map((event) => (
                  <div key={event.name} className="flex items-start gap-4 px-6 py-4">
                    <code className="shrink-0 rounded-[var(--arc-radius-small)] bg-arc-bg-1 border border-arc-border-1 px-2.5 py-1 font-mono text-xs text-arc-info">
                      {event.name}
                    </code>
                    <p className="text-sm text-arc-text-2">{event.description}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Example payload ─────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="text-2xl font-bold text-arc-text-1">Example Payload</h2>
        <p className="mt-2 text-sm text-arc-text-2">
          Every webhook delivery includes these top-level fields. The <code className="font-mono text-arc-info">data</code> object
          varies by event type.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 font-mono text-sm leading-relaxed text-arc-text-2">
          <code>{EXAMPLE_PAYLOAD}</code>
        </pre>

        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          {[
            { field: 'event_type', type: 'string', desc: 'Dot-separated event identifier' },
            { field: 'event_id', type: 'string', desc: 'Unique ID for idempotency' },
            { field: 'timestamp', type: 'ISO 8601', desc: 'When the event occurred' },
            { field: 'data', type: 'object', desc: 'Event-specific payload' },
          ].map((item) => (
            <div
              key={item.field}
              className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-4 py-3"
            >
              <code className="font-mono text-xs text-arc-gold-1">{item.field}</code>
              <p className="mt-1 text-xs text-arc-text-3">{item.type}</p>
              <p className="mt-0.5 text-xs text-arc-text-2">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Security ────────────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="text-2xl font-bold text-arc-text-1">Security</h2>
        <p className="mt-2 text-sm text-arc-text-2">
          Every webhook request includes an <code className="font-mono text-arc-info">X-ARC-Signature</code> header
          containing an HMAC-SHA256 digest of the raw request body, signed with your webhook secret.
          Always verify this signature before processing.
        </p>

        <div className="mt-6 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
          <div className="border-b border-arc-border-1 bg-arc-bg-1 px-6 py-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-arc-text-3">
              Node.js / TypeScript
            </span>
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-sm leading-relaxed text-arc-text-2">
            <code>{VERIFICATION_CODE}</code>
          </pre>
        </div>
      </section>

      {/* ── Retry policy ────────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="text-2xl font-bold text-arc-text-1">Retry Policy</h2>
        <p className="mt-2 text-sm text-arc-text-2">
          If your endpoint returns a non-2xx status or times out, ARC will retry with exponential
          backoff.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            {
              label: 'Max Retries',
              value: '3',
              detail: 'After 3 failed attempts, the event is marked as failed.',
            },
            {
              label: 'Backoff',
              value: 'Exponential',
              detail: 'Retries at ~10s, ~60s, and ~300s intervals.',
            },
            {
              label: 'Timeout',
              value: '30 seconds',
              detail: 'Your endpoint must respond within 30s.',
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5"
            >
              <p className="text-xs font-medium uppercase tracking-widest text-arc-text-3">
                {item.label}
              </p>
              <p className="mt-2 text-xl font-bold font-mono text-arc-text-1">{item.value}</p>
              <p className="mt-2 text-xs text-arc-text-2">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Best practices ──────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="text-2xl font-bold text-arc-text-1">Best Practices</h2>
        <div className="mt-6 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 divide-y divide-arc-border-1/50">
          {[
            {
              title: 'Respond quickly with 2xx',
              description:
                'Return a 200 or 202 status as soon as possible. Process the event payload asynchronously to avoid timeouts.',
            },
            {
              title: 'Handle duplicates via event_id',
              description:
                'Store processed event IDs and check for duplicates before processing. Events may be delivered more than once during retries.',
            },
            {
              title: 'Verify signatures on every request',
              description:
                'Never skip HMAC verification, even in development. Use timing-safe comparison to prevent timing attacks.',
            },
            {
              title: 'Use a dedicated endpoint',
              description:
                'Create a separate route for webhook handling. Do not mix webhook processing with other API logic.',
            },
            {
              title: 'Log and monitor',
              description:
                'Log all received webhooks with their event_id and processing status. Set up alerts for repeated failures.',
            },
          ].map((practice) => (
            <div key={practice.title} className="px-6 py-4">
              <h3 className="text-sm font-semibold text-arc-text-1">{practice.title}</h3>
              <p className="mt-1 text-sm text-arc-text-2">{practice.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
