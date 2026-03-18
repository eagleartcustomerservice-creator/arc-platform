// ---------------------------------------------------------------------------
// Static guide content for the ARC Developer Portal documentation system.
// No CMS or markdown — all content is co-located in TypeScript.
// ---------------------------------------------------------------------------

export interface GuideSection {
  heading: string;
  content: string;
  code?: {
    language: string;
    snippet: string;
  };
}

export interface Guide {
  slug: string;
  title: string;
  category: string;
  description: string;
  sections: GuideSection[];
}

export interface GuideCategory {
  key: string;
  title: string;
  description: string;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const GUIDE_CATEGORIES: GuideCategory[] = [
  {
    key: 'authentication',
    title: 'Authentication',
    description:
      'API key setup, required headers, permission scopes, and token rotation best practices.',
  },
  {
    key: 'core-resources',
    title: 'Core Resources',
    description:
      'Master assets, certificates of authenticity, and licensing deal workflows.',
  },
  {
    key: 'operations',
    title: 'Operational APIs',
    description:
      'Marketplace integration, governance proposals, exhibition loans, and print fulfillment.',
  },
  {
    key: 'reliability',
    title: 'Reliability',
    description:
      'Idempotency keys, retry strategies, structured error handling, and webhook replay.',
  },
];

// ---------------------------------------------------------------------------
// Guides
// ---------------------------------------------------------------------------

export const GUIDES: Guide[] = [
  // --- Authentication -------------------------------------------------------
  {
    slug: 'api-key-setup',
    title: 'Creating and Configuring API Keys',
    category: 'authentication',
    description:
      'Generate live and test API keys, assign scopes, and rotate credentials without downtime.',
    sections: [
      {
        heading: 'Creating an API Key',
        content:
          'Use the Developer Portal dashboard or the REST API to create a new key. Every key is scoped to either live or test mode. Test-mode keys can only access sandbox data and will never touch production assets.',
        code: {
          language: 'bash',
          snippet: `curl -X POST https://api.arc-platform.com/v1/api/developers/{developer_id}/keys \\
  -H "Authorization: Bearer <your-session-token>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "key_name": "production-backend",
    "key_type": "live",
    "scopes": ["masters:read", "licensing:write", "webhooks:manage"]
  }'`,
        },
      },
      {
        heading: 'Using Your API Key',
        content:
          'Include the key in the X-API-Key header on every request. The key prefix (first 8 characters) is safe to log; the remainder is secret and must never be committed to source control.',
        code: {
          language: 'bash',
          snippet: `curl https://api.arc-platform.com/v1/masters \\
  -H "X-API-Key: arc_live_k1a2b3c4..."`,
        },
      },
      {
        heading: 'Key Scopes',
        content:
          'Scopes follow a resource:action pattern. Available scopes include masters:read, masters:write, licensing:read, licensing:write, webhooks:manage, marketplace:read, marketplace:write, and admin:*. Assign the minimum scopes your integration requires. You can update scopes on an existing key without regenerating the secret.',
      },
      {
        heading: 'Key Rotation',
        content:
          'Create a new key with the same scopes, deploy it to your services, verify traffic is flowing on the new key, then revoke the old one. Both keys remain active during the overlap window so there is zero downtime. We recommend rotating keys every 90 days.',
      },
    ],
  },
  {
    slug: 'authentication-headers',
    title: 'Required Headers for All Requests',
    category: 'authentication',
    description:
      'Every request to the ARC API must include a set of required headers for authentication, versioning, and traceability.',
    sections: [
      {
        heading: 'Required Headers',
        content:
          'All API requests must include the headers listed below. The X-API-Key header carries your developer credentials. X-Request-ID is optional but strongly recommended for tracing requests across distributed systems.',
        code: {
          language: 'http',
          snippet: `X-API-Key: arc_live_k1a2b3c4...
Content-Type: application/json
Accept: application/json
X-Request-ID: 550e8400-e29b-41d4-a716-446655440000`,
        },
      },
      {
        heading: 'Rate Limit Headers',
        content:
          'Every response includes rate limit metadata so you can implement client-side throttling. X-RateLimit-Limit is your per-second allowance, X-RateLimit-Remaining is the number of requests left in the current window, and X-RateLimit-Reset is the UTC epoch second when the window resets. When Remaining reaches zero, back off until the Reset timestamp.',
      },
      {
        heading: 'Versioning',
        content:
          'All endpoints are prefixed with /v1. When a breaking change is introduced, a new version prefix (e.g. /v2) will be published and the previous version will remain available for at least 12 months. Non-breaking additions (new fields, new endpoints) are shipped to the current version without a bump.',
      },
    ],
  },

  // --- Core Resources -------------------------------------------------------
  {
    slug: 'master-assets',
    title: 'Working with Master Assets',
    category: 'core-resources',
    description:
      'Master assets are the canonical representation of an artwork on the ARC platform. Learn how to create, retrieve, and manage them.',
    sections: [
      {
        heading: 'What is a Master Asset?',
        content:
          'A master asset is the authoritative digital record of a physical or digital artwork. It includes high-resolution capture data, provenance metadata, a unique fingerprint hash, and lifecycle state. Every certificate, license, and marketplace listing references a single master asset as its source of truth.',
      },
      {
        heading: 'Lifecycle States',
        content:
          'A master asset moves through five states: captured (raw data ingested), mastered (color-corrected and approved), activated (fingerprinted and registered on-chain), distributed (available for licensing and sales), and archived (withdrawn from active circulation). State transitions are audited and some require specific capabilities.',
      },
      {
        heading: 'Retrieving a Master Asset',
        content:
          'Fetch a single master by its ID. The response includes metadata, current lifecycle state, fingerprint hash, and trust status. Use the expand query parameter to include related certificates or licensing history in a single round-trip.',
        code: {
          language: 'typescript',
          snippet: `const response = await fetch(
  'https://api.arc-platform.com/v1/masters/ma_01HXYZ',
  {
    headers: {
      'X-API-Key': process.env.ARC_API_KEY!,
      'Accept': 'application/json',
    },
  }
);

const { ok, data } = await response.json();
// data.master_id, data.title, data.state, data.fingerprint_hash`,
        },
      },
    ],
  },
  {
    slug: 'licensing-deals',
    title: 'Licensing Agreements',
    category: 'core-resources',
    description:
      'Create, negotiate, and finalize licensing deals that grant usage rights to master assets.',
    sections: [
      {
        heading: 'Licensing Overview',
        content:
          'A licensing deal grants a licensee specific usage rights to a master asset for a defined period. Deals progress through draft, pending_approval, active, and expired states. The platform enforces exclusivity constraints — if a master is exclusively licensed, no overlapping deals can be created for the same territory and usage type.',
      },
      {
        heading: 'Creating a License',
        content:
          'Submit a POST request with the master asset ID, licensee details, usage type, territory, duration, and fee structure. The deal is created in draft state. Both parties must approve before it becomes active.',
        code: {
          language: 'typescript',
          snippet: `const deal = await fetch(
  'https://api.arc-platform.com/v1/licensing/deals',
  {
    method: 'POST',
    headers: {
      'X-API-Key': process.env.ARC_API_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      master_id: 'ma_01HXYZ',
      licensee_id: 'dev_98ABC',
      usage_type: 'digital_reproduction',
      territory: 'worldwide',
      duration_months: 12,
      fee_cents: 250000,
    }),
  }
);`,
        },
      },
      {
        heading: 'Deal Approval Workflow',
        content:
          'After creation, the deal enters pending_approval state. The asset owner and the licensee must both confirm. Once both approvals are recorded, the deal transitions to active and the licensee can begin using the asset within the agreed terms. If either party rejects, the deal moves to rejected and cannot be reactivated.',
      },
    ],
  },

  // --- Operations -----------------------------------------------------------
  {
    slug: 'marketplace-integration',
    title: 'Marketplace Integration',
    category: 'operations',
    description:
      'Search, list, and purchase artwork through the ARC marketplace APIs.',
    sections: [
      {
        heading: 'Marketplace Overview',
        content:
          'The ARC marketplace exposes endpoints for browsing artwork listings, placing bids, executing purchases, and managing fractional ownership shares. All transactions are recorded on-chain and linked back to the canonical master asset.',
      },
      {
        heading: 'Searching the Marketplace',
        content:
          'Use the search endpoint with filters for medium, era, price range, artist, and certification status. Results are paginated and include thumbnail URLs, current pricing, and trust scores.',
        code: {
          language: 'typescript',
          snippet: `const results = await fetch(
  'https://api.arc-platform.com/v1/marketplace/search?' +
    new URLSearchParams({
      medium: 'oil_on_canvas',
      min_price: '10000',
      max_price: '500000',
      sort: 'trust_score_desc',
      page: '1',
      per_page: '20',
    }),
  {
    headers: { 'X-API-Key': process.env.ARC_API_KEY! },
  }
);

const { ok, data } = await results.json();
// data.listings[], data.total, data.page, data.per_page`,
        },
      },
      {
        heading: 'Placing an Order',
        content:
          'Submit a purchase request with the listing ID, payment method, and shipping details (for physical prints). The platform validates inventory, processes payment, and returns an order confirmation with a tracking reference. Use idempotency keys to prevent duplicate orders.',
      },
    ],
  },
  {
    slug: 'governance-proposals',
    title: 'Governance Proposals',
    category: 'operations',
    description:
      'Create and vote on governance proposals for fractionally-owned assets.',
    sections: [
      {
        heading: 'Proposal Types',
        content:
          'Governance proposals allow shareholders of fractionally-owned assets to make collective decisions. Supported proposal types include exhibition_loan, licensing_deal, derivative_creation, forced_buyout, and governance_change. Each type has specific quorum and majority requirements.',
      },
      {
        heading: 'Creating a Proposal',
        content:
          'Only shareholders of a fully-funded fractional listing can create proposals. The proposal must specify a type, description, and voting deadline. Once created, all shareholders are notified and can cast their votes.',
        code: {
          language: 'typescript',
          snippet: `const proposal = await fetch(
  'https://api.arc-platform.com/v1/ops/fractional-governance/proposals',
  {
    method: 'POST',
    headers: {
      'X-API-Key': process.env.ARC_API_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      listing_id: 'fl_01ABC',
      proposal_type: 'exhibition_loan',
      description: 'Loan to MoMA for 6-month exhibition',
      voting_deadline: '2026-06-01T00:00:00Z',
    }),
  }
);`,
        },
      },
      {
        heading: 'Voting and Resolution',
        content:
          'Each shareholder votes with weight proportional to their share count. When the voting deadline passes, the platform tallies votes and transitions the proposal to approved or rejected. Approved proposals trigger the corresponding workflow automatically (e.g. initiating an exhibition loan agreement).',
      },
    ],
  },

  // --- Reliability -----------------------------------------------------------
  {
    slug: 'error-handling',
    title: 'Error Handling',
    category: 'reliability',
    description:
      'Understand the ARC response envelope, error codes, and recommended retry strategies.',
    sections: [
      {
        heading: 'Response Envelope',
        content:
          'Every API response uses a consistent JSON envelope. Successful responses include ok: true and a data field. Error responses include ok: false with an error code and a human-readable reason. Always check the ok field rather than relying solely on HTTP status codes.',
        code: {
          language: 'json',
          snippet: `// Success
{
  "ok": true,
  "data": { "master_id": "ma_01HXYZ", "title": "Sunset Over Kyoto" }
}

// Error
{
  "ok": false,
  "error": "NOT_FOUND",
  "reason": "Master asset ma_INVALID does not exist."
}`,
        },
      },
      {
        heading: 'Common Error Codes',
        content:
          'BAD_REQUEST (400) indicates invalid input or missing required fields. UNAUTHORIZED (401) means the API key is missing or revoked. FORBIDDEN (403) means the key lacks the required scope. NOT_FOUND (404) means the resource does not exist. RATE_LIMITED (429) means you have exceeded your per-second or monthly quota. INTERNAL_ERROR (500) indicates a server-side issue — retry with backoff.',
      },
      {
        heading: 'Retry Strategy',
        content:
          'Retry only on 429 and 5xx status codes. Use exponential backoff starting at 500ms with jitter: delay = min(baseDelay * 2^attempt + random(0, 100ms), 30s). Limit retries to 3 attempts. For 429 responses, prefer waiting until the X-RateLimit-Reset timestamp rather than using exponential backoff.',
      },
    ],
  },
  {
    slug: 'idempotency',
    title: 'Idempotency Keys',
    category: 'reliability',
    description:
      'Prevent duplicate operations by attaching idempotency keys to mutating requests.',
    sections: [
      {
        heading: 'Why Idempotency Matters',
        content:
          'Network failures, client timeouts, and retry logic can cause the same request to be sent more than once. Without idempotency protection, this can result in duplicate orders, double charges, or conflicting state transitions. Idempotency keys let the server recognise and deduplicate repeated requests.',
      },
      {
        heading: 'Using Idempotency Keys',
        content:
          'Include an Idempotency-Key header with a unique value (UUID v4 recommended) on any POST, PUT, or PATCH request. If the server receives a second request with the same key within 24 hours, it returns the original response without re-executing the operation.',
        code: {
          language: 'bash',
          snippet: `curl -X POST https://api.arc-platform.com/v1/marketplace/orders \\
  -H "X-API-Key: arc_live_k1a2b3c4..." \\
  -H "Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000" \\
  -H "Content-Type: application/json" \\
  -d '{
    "listing_id": "fl_01ABC",
    "quantity": 1,
    "payment_method": "card_pm_xyz"
  }'`,
        },
      },
      {
        heading: 'Key Lifecycle',
        content:
          'Idempotency keys are stored for 24 hours. After expiration, the same key can be reused for a new request. If you send a request with the same idempotency key but a different request body, the server returns a 409 Conflict error. Always generate a fresh key for each logically distinct operation.',
      },
    ],
  },
  {
    slug: 'webhook-reliability',
    title: 'Webhook Reliability',
    category: 'reliability',
    description:
      'Configure webhook endpoints, handle delivery failures, and replay missed events.',
    sections: [
      {
        heading: 'Webhook Delivery',
        content:
          'When an event occurs (e.g. a licensing deal is approved), the platform sends an HTTP POST to each registered webhook endpoint subscribed to that event type. The payload includes the event type, a unique event ID, a timestamp, and the resource data. Your endpoint must return a 2xx status within the configured timeout (default 10 seconds).',
      },
      {
        heading: 'Retry Policy',
        content:
          'If your endpoint returns a non-2xx status or times out, the platform retries with exponential backoff. The default policy retries up to 5 times over approximately 4 hours. You can configure the retry count and timeout per endpoint. After all retries are exhausted, the delivery is marked as failed and appears in the webhook delivery log.',
      },
      {
        heading: 'Replaying Events',
        content:
          'Use the webhook delivery log to identify failed deliveries and replay them. The replay endpoint re-sends the original payload to your endpoint. Replayed events include an X-Webhook-Replay: true header so your handler can distinguish replays from original deliveries.',
        code: {
          language: 'bash',
          snippet: `# List failed deliveries for an endpoint
curl https://api.arc-platform.com/v1/webhooks/{endpoint_id}/deliveries?status=failed \\
  -H "X-API-Key: arc_live_k1a2b3c4..."

# Replay a specific delivery
curl -X POST https://api.arc-platform.com/v1/webhooks/deliveries/{delivery_id}/replay \\
  -H "X-API-Key: arc_live_k1a2b3c4..."`,
        },
      },
      {
        heading: 'Signature Verification',
        content:
          'Every webhook delivery includes an X-Webhook-Signature header containing an HMAC-SHA256 signature computed with your endpoint secret. Verify this signature before processing the payload to ensure it originated from the ARC platform and was not tampered with in transit.',
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Return all guides belonging to the given category key. */
export function getGuidesByCategory(category: string): Guide[] {
  return GUIDES.filter((g) => g.category === category);
}

/** Look up a single guide by its URL slug. Returns undefined if not found. */
export function getGuideBySlug(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
