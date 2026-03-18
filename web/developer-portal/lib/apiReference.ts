/**
 * API Reference — Endpoint Catalog
 *
 * Comprehensive data structure defining all public ARC API categories
 * and endpoints. Used by the three-panel API reference page.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ApiParameter {
  name: string;
  in: 'path' | 'query' | 'body';
  type: string;
  required: boolean;
  description: string;
}

export interface ApiEndpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  title: string;
  description: string;
  parameters?: ApiParameter[];
  requestBody?: {
    fields: Array<{ name: string; type: string; required: boolean; description: string }>;
  };
  responses: Array<{ status: number; description: string; example: string }>;
  codeExamples: { curl: string; node: string; python: string };
}

export interface ApiCategory {
  id: string;
  title: string;
  description: string;
  endpoints: ApiEndpoint[];
}

// ---------------------------------------------------------------------------
// Endpoint Catalog
// ---------------------------------------------------------------------------

export const API_CATEGORIES: ApiCategory[] = [
  // =========================================================================
  // 1. Authentication
  // =========================================================================
  {
    id: 'authentication',
    title: 'Authentication',
    description: 'Authenticate with the ARC API using JWT tokens. All authenticated endpoints require a Bearer token in the Authorization header.',
    endpoints: [
      {
        method: 'POST',
        path: '/v1/auth/login',
        title: 'Login',
        description: 'Authenticate with email and password to receive a JWT access token and refresh token. The access token expires after 15 minutes; use the refresh endpoint to obtain a new one.',
        requestBody: {
          fields: [
            { name: 'email', type: 'string', required: true, description: 'The email address associated with the developer account.' },
            { name: 'password', type: 'string', required: true, description: 'Account password. Must be at least 8 characters.' },
          ],
        },
        responses: [
          {
            status: 200,
            description: 'Login successful. Returns access and refresh tokens.',
            example: JSON.stringify({
              ok: true,
              data: {
                access_token: 'eyJhbGciOiJIUzI1NiIs...',
                refresh_token: 'rt_a1b2c3d4e5f6...',
                expires_in: 900,
                token_type: 'Bearer',
              },
            }, null, 2),
          },
          {
            status: 401,
            description: 'Invalid credentials.',
            example: JSON.stringify({ ok: false, error: 'Invalid email or password' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{
    "email": "dev@example.com",
    "password": "your-secure-password"
  }'`,
          node: `import { ArcClient } from '@arc-platform/sdk';

const arc = new ArcClient();

const { access_token, refresh_token } = await arc.auth.login({
  email: 'dev@example.com',
  password: 'your-secure-password',
});

console.log('Authenticated:', access_token.slice(0, 20) + '...');`,
          python: `import arc

client = arc.Client()

tokens = client.auth.login(
    email="dev@example.com",
    password="your-secure-password",
)

print(f"Authenticated: {tokens.access_token[:20]}...")`,
        },
      },
      {
        method: 'POST',
        path: '/v1/auth/refresh',
        title: 'Refresh Token',
        description: 'Exchange a valid refresh token for a new access token without re-authenticating. Refresh tokens are single-use; a new refresh token is issued with each call.',
        requestBody: {
          fields: [
            { name: 'refresh_token', type: 'string', required: true, description: 'The refresh token received from login or a previous refresh call.' },
          ],
        },
        responses: [
          {
            status: 200,
            description: 'Token refreshed successfully.',
            example: JSON.stringify({
              ok: true,
              data: {
                access_token: 'eyJhbGciOiJIUzI1NiIs...',
                refresh_token: 'rt_f6e5d4c3b2a1...',
                expires_in: 900,
                token_type: 'Bearer',
              },
            }, null, 2),
          },
          {
            status: 401,
            description: 'Invalid or expired refresh token.',
            example: JSON.stringify({ ok: false, error: 'Invalid refresh token' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/auth/refresh \\
  -H "Content-Type: application/json" \\
  -d '{
    "refresh_token": "rt_a1b2c3d4e5f6..."
  }'`,
          node: `const { access_token, refresh_token: newRefresh } = await arc.auth.refresh({
  refresh_token: 'rt_a1b2c3d4e5f6...',
});

// Update stored tokens
arc.setAccessToken(access_token);`,
          python: `tokens = client.auth.refresh(
    refresh_token="rt_a1b2c3d4e5f6...",
)

# SDK auto-updates the stored token
print(f"New token expires in {tokens.expires_in}s")`,
        },
      },
      {
        method: 'POST',
        path: '/v1/auth/revoke',
        title: 'Revoke Token',
        description: 'Revoke an active refresh token, invalidating it for future use. Useful for explicit sign-out or when rotating credentials.',
        requestBody: {
          fields: [
            { name: 'refresh_token', type: 'string', required: true, description: 'The refresh token to revoke.' },
          ],
        },
        responses: [
          {
            status: 200,
            description: 'Token revoked successfully.',
            example: JSON.stringify({ ok: true, data: { revoked: true } }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/auth/revoke \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -d '{
    "refresh_token": "rt_a1b2c3d4e5f6..."
  }'`,
          node: `await arc.auth.revoke({
  refresh_token: 'rt_a1b2c3d4e5f6...',
});

console.log('Token revoked');`,
          python: `client.auth.revoke(
    refresh_token="rt_a1b2c3d4e5f6...",
)

print("Token revoked")`,
        },
      },
    ],
  },

  // =========================================================================
  // 2. Master Assets
  // =========================================================================
  {
    id: 'master-assets',
    title: 'Master Assets',
    description: 'Master assets are canonical, fingerprinted art records. Each asset has a unique fingerprint hash, lifecycle state, and provenance chain tracked on the ARC platform.',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/masters/:master_id',
        title: 'Get Master Asset',
        description: 'Retrieve the full metadata for a single master asset, including its lifecycle state, fingerprint hash, provenance chain, and associated creator information.',
        parameters: [
          { name: 'master_id', in: 'path', type: 'string', required: true, description: 'The unique identifier for the master asset (e.g., mst_abc123).' },
        ],
        responses: [
          {
            status: 200,
            description: 'Master asset found.',
            example: JSON.stringify({
              ok: true,
              data: {
                master_id: 'mst_abc123',
                title: 'Sunset Over Mountains',
                state: 'activated',
                lifecycle_phase: 'active_circulation',
                creator_person_id: 'person_7x9k2m',
                era_id: 'era_2024_spring',
                fingerprint_hash: 'sha256:e3b0c44298fc1c14...',
                created_at: '2026-01-15T09:30:00.000Z',
                updated_at: '2026-02-10T14:22:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 404,
            description: 'Master asset not found.',
            example: JSON.stringify({ ok: false, error: 'Master asset not found' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/masters/mst_abc123 \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const asset = await arc.masters.get('mst_abc123');

console.log(asset.title);         // "Sunset Over Mountains"
console.log(asset.state);         // "activated"
console.log(asset.fingerprint_hash);`,
          python: `asset = client.masters.get("mst_abc123")

print(asset.title)           # "Sunset Over Mountains"
print(asset.state)           # "activated"
print(asset.fingerprint_hash)`,
        },
      },
      {
        method: 'GET',
        path: '/v1/masters',
        title: 'List Master Assets',
        description: 'Retrieve a paginated list of master assets. Supports filtering by state, lifecycle phase, creator, and date range. Results are sorted by creation date descending.',
        parameters: [
          { name: 'state', in: 'query', type: 'string', required: false, description: 'Filter by lifecycle state: captured, mastered, activated, distributed, or archived.' },
          { name: 'creator_person_id', in: 'query', type: 'string', required: false, description: 'Filter by creator person ID.' },
          { name: 'limit', in: 'query', type: 'integer', required: false, description: 'Maximum number of results (1-100, default 25).' },
          { name: 'offset', in: 'query', type: 'integer', required: false, description: 'Number of results to skip for pagination.' },
        ],
        responses: [
          {
            status: 200,
            description: 'Paginated list of master assets.',
            example: JSON.stringify({
              ok: true,
              data: {
                items: [
                  {
                    master_id: 'mst_abc123',
                    title: 'Sunset Over Mountains',
                    state: 'activated',
                    creator_person_id: 'person_7x9k2m',
                    fingerprint_hash: 'sha256:e3b0c44298fc1c14...',
                    created_at: '2026-01-15T09:30:00.000Z',
                  },
                ],
                total: 142,
                limit: 25,
                offset: 0,
              },
            }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl "https://api.arc.io/v1/masters?state=activated&limit=10" \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const { items, total } = await arc.masters.list({
  state: 'activated',
  limit: 10,
});

console.log(\`Found \${total} assets\`);
items.forEach(a => console.log(a.title));`,
          python: `result = client.masters.list(state="activated", limit=10)

print(f"Found {result.total} assets")
for asset in result.items:
    print(asset.title)`,
        },
      },
      {
        method: 'POST',
        path: '/v1/masters',
        title: 'Create Master Asset',
        description: 'Register a new master asset on the platform. The asset enters the "captured" state and must be promoted through the lifecycle (mastered, activated) before it can be licensed or listed on the marketplace.',
        requestBody: {
          fields: [
            { name: 'title', type: 'string', required: true, description: 'Title of the artwork.' },
            { name: 'era_id', type: 'string', required: true, description: 'The era/collection this asset belongs to.' },
            { name: 'fingerprint_hash', type: 'string', required: true, description: 'SHA-256 fingerprint hash of the source file.' },
            { name: 'description', type: 'string', required: false, description: 'Detailed description of the artwork.' },
            { name: 'medium', type: 'string', required: false, description: 'Art medium (e.g., oil on canvas, digital, photography).' },
          ],
        },
        responses: [
          {
            status: 201,
            description: 'Master asset created.',
            example: JSON.stringify({
              ok: true,
              data: {
                master_id: 'mst_n3w1d',
                title: 'Abstract Composition No. 7',
                state: 'captured',
                lifecycle_phase: 'active_circulation',
                creator_person_id: 'person_7x9k2m',
                era_id: 'era_2026_spring',
                fingerprint_hash: 'sha256:9f86d081884c7d65...',
                created_at: '2026-03-10T12:00:00.000Z',
                updated_at: '2026-03-10T12:00:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 409,
            description: 'Duplicate fingerprint hash.',
            example: JSON.stringify({ ok: false, error: 'Asset with this fingerprint already exists' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/masters \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Abstract Composition No. 7",
    "era_id": "era_2026_spring",
    "fingerprint_hash": "sha256:9f86d081884c7d65...",
    "medium": "oil on canvas"
  }'`,
          node: `const asset = await arc.masters.create({
  title: 'Abstract Composition No. 7',
  era_id: 'era_2026_spring',
  fingerprint_hash: 'sha256:9f86d081884c7d65...',
  medium: 'oil on canvas',
});

console.log(\`Created: \${asset.master_id}\`);`,
          python: `asset = client.masters.create(
    title="Abstract Composition No. 7",
    era_id="era_2026_spring",
    fingerprint_hash="sha256:9f86d081884c7d65...",
    medium="oil on canvas",
)

print(f"Created: {asset.master_id}")`,
        },
      },
    ],
  },

  // =========================================================================
  // 3. Licensing
  // =========================================================================
  {
    id: 'licensing',
    title: 'Licensing',
    description: 'Create and manage licensing deals for master assets. Each deal moves through a draft, pending, approved, active, and completed lifecycle.',
    endpoints: [
      {
        method: 'POST',
        path: '/v1/licensing/deals',
        title: 'Create Licensing Deal',
        description: 'Create a new licensing deal draft. The deal must reference an activated master asset and specify terms including territory, duration, and usage rights. The deal enters "draft" status for review.',
        requestBody: {
          fields: [
            { name: 'master_id', type: 'string', required: true, description: 'ID of the master asset to license.' },
            { name: 'licensee_name', type: 'string', required: true, description: 'Name of the licensing party.' },
            { name: 'license_type', type: 'string', required: true, description: 'Type of license: exclusive, non_exclusive, or limited.' },
            { name: 'territory', type: 'string', required: true, description: 'Geographic territory for the license (e.g., "worldwide", "US", "EU").' },
            { name: 'duration_months', type: 'integer', required: true, description: 'License duration in months.' },
            { name: 'fee_cents', type: 'integer', required: true, description: 'Total licensing fee in cents (USD).' },
            { name: 'usage_rights', type: 'string[]', required: false, description: 'Array of permitted usage types (e.g., ["print", "digital", "merchandise"]).' },
          ],
        },
        responses: [
          {
            status: 201,
            description: 'Licensing deal created in draft status.',
            example: JSON.stringify({
              ok: true,
              data: {
                deal_id: 'deal_x7k9m2',
                master_id: 'mst_abc123',
                licensee_name: 'Gallery Modern NYC',
                license_type: 'non_exclusive',
                territory: 'US',
                duration_months: 12,
                fee_cents: 250000,
                status: 'draft',
                created_at: '2026-03-10T12:00:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 400,
            description: 'Invalid deal parameters.',
            example: JSON.stringify({ ok: false, error: 'Master asset must be in activated state' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/licensing/deals \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "master_id": "mst_abc123",
    "licensee_name": "Gallery Modern NYC",
    "license_type": "non_exclusive",
    "territory": "US",
    "duration_months": 12,
    "fee_cents": 250000,
    "usage_rights": ["print", "digital"]
  }'`,
          node: `const deal = await arc.licensing.createDeal({
  master_id: 'mst_abc123',
  licensee_name: 'Gallery Modern NYC',
  license_type: 'non_exclusive',
  territory: 'US',
  duration_months: 12,
  fee_cents: 250000,
  usage_rights: ['print', 'digital'],
});

console.log(\`Deal \${deal.deal_id} created: \${deal.status}\`);`,
          python: `deal = client.licensing.create_deal(
    master_id="mst_abc123",
    licensee_name="Gallery Modern NYC",
    license_type="non_exclusive",
    territory="US",
    duration_months=12,
    fee_cents=250000,
    usage_rights=["print", "digital"],
)

print(f"Deal {deal.deal_id} created: {deal.status}")`,
        },
      },
      {
        method: 'GET',
        path: '/v1/licensing/deals',
        title: 'List Licensing Deals',
        description: 'Retrieve a paginated list of licensing deals. Supports filtering by status, master asset, and licensee. Results are sorted by creation date descending.',
        parameters: [
          { name: 'status', in: 'query', type: 'string', required: false, description: 'Filter by deal status: draft, pending, approved, active, completed, or terminated.' },
          { name: 'master_id', in: 'query', type: 'string', required: false, description: 'Filter by master asset ID.' },
          { name: 'limit', in: 'query', type: 'integer', required: false, description: 'Maximum number of results (1-100, default 25).' },
          { name: 'offset', in: 'query', type: 'integer', required: false, description: 'Number of results to skip.' },
        ],
        responses: [
          {
            status: 200,
            description: 'Paginated list of licensing deals.',
            example: JSON.stringify({
              ok: true,
              data: {
                items: [
                  {
                    deal_id: 'deal_x7k9m2',
                    master_id: 'mst_abc123',
                    licensee_name: 'Gallery Modern NYC',
                    license_type: 'non_exclusive',
                    status: 'active',
                    fee_cents: 250000,
                    created_at: '2026-03-10T12:00:00.000Z',
                  },
                ],
                total: 28,
                limit: 25,
                offset: 0,
              },
            }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl "https://api.arc.io/v1/licensing/deals?status=active&limit=10" \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const { items, total } = await arc.licensing.listDeals({
  status: 'active',
  limit: 10,
});

console.log(\`\${total} active deals\`);
items.forEach(d => console.log(\`\${d.deal_id}: \${d.licensee_name}\`));`,
          python: `result = client.licensing.list_deals(status="active", limit=10)

print(f"{result.total} active deals")
for deal in result.items:
    print(f"{deal.deal_id}: {deal.licensee_name}")`,
        },
      },
      {
        method: 'PATCH',
        path: '/v1/licensing/deals/:deal_id/status',
        title: 'Update Deal Status',
        description: 'Advance a licensing deal through its lifecycle. Valid transitions: draft to pending, pending to approved/rejected, approved to active, active to completed/terminated.',
        parameters: [
          { name: 'deal_id', in: 'path', type: 'string', required: true, description: 'The unique identifier for the licensing deal.' },
        ],
        requestBody: {
          fields: [
            { name: 'status', type: 'string', required: true, description: 'Target status: pending, approved, rejected, active, completed, or terminated.' },
            { name: 'reason', type: 'string', required: false, description: 'Reason for the status change (required for rejection and termination).' },
          ],
        },
        responses: [
          {
            status: 200,
            description: 'Deal status updated.',
            example: JSON.stringify({
              ok: true,
              data: {
                deal_id: 'deal_x7k9m2',
                status: 'approved',
                previous_status: 'pending',
                updated_at: '2026-03-10T14:30:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 400,
            description: 'Invalid status transition.',
            example: JSON.stringify({ ok: false, error: 'Cannot transition from draft to active' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X PATCH https://api.arc.io/v1/licensing/deals/deal_x7k9m2/status \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "status": "approved"
  }'`,
          node: `const result = await arc.licensing.updateDealStatus('deal_x7k9m2', {
  status: 'approved',
});

console.log(\`\${result.previous_status} -> \${result.status}\`);`,
          python: `result = client.licensing.update_deal_status(
    "deal_x7k9m2",
    status="approved",
)

print(f"{result.previous_status} -> {result.status}")`,
        },
      },
    ],
  },

  // =========================================================================
  // 4. Marketplace
  // =========================================================================
  {
    id: 'marketplace',
    title: 'Marketplace',
    description: 'Search, browse, and purchase artwork listings on the ARC marketplace. Supports full-text search, faceted filtering, and secure order placement.',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/marketplace/search',
        title: 'Search Listings',
        description: 'Full-text search across marketplace listings with faceted filtering by artist, medium, price range, and listing type. Returns relevance-ranked results with pagination.',
        parameters: [
          { name: 'q', in: 'query', type: 'string', required: false, description: 'Free-text search query across titles, descriptions, and artist names.' },
          { name: 'medium', in: 'query', type: 'string', required: false, description: 'Filter by art medium (e.g., photography, oil, digital).' },
          { name: 'min_price', in: 'query', type: 'integer', required: false, description: 'Minimum price in cents (USD).' },
          { name: 'max_price', in: 'query', type: 'integer', required: false, description: 'Maximum price in cents (USD).' },
          { name: 'sort', in: 'query', type: 'string', required: false, description: 'Sort order: relevance, price_asc, price_desc, newest, popular.' },
          { name: 'limit', in: 'query', type: 'integer', required: false, description: 'Results per page (1-50, default 20).' },
          { name: 'offset', in: 'query', type: 'integer', required: false, description: 'Pagination offset.' },
        ],
        responses: [
          {
            status: 200,
            description: 'Search results with metadata.',
            example: JSON.stringify({
              ok: true,
              data: {
                items: [
                  {
                    listing_id: 'lst_m8n2p4',
                    title: 'Nocturne in Blue',
                    artist_name: 'Elena Vasquez',
                    price_cents: 1500000,
                    currency: 'USD',
                    medium: 'oil on canvas',
                    thumbnail_url: 'https://cdn.arc.io/thumb/lst_m8n2p4.jpg',
                  },
                ],
                total: 347,
                facets: { medium: { oil: 89, photography: 156, digital: 102 } },
              },
            }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl "https://api.arc.io/v1/marketplace/search?q=landscape&medium=oil&sort=newest&limit=10" \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const results = await arc.marketplace.search({
  q: 'landscape',
  medium: 'oil',
  sort: 'newest',
  limit: 10,
});

console.log(\`\${results.total} matches\`);
results.items.forEach(l => console.log(\`\${l.title} — $\${l.price_cents / 100}\`));`,
          python: `results = client.marketplace.search(
    q="landscape",
    medium="oil",
    sort="newest",
    limit=10,
)

print(f"{results.total} matches")
for listing in results.items:
    print(f"{listing.title} — \${listing.price_cents / 100}")`,
        },
      },
      {
        method: 'GET',
        path: '/v1/marketplace/listings/:listing_id',
        title: 'Get Listing',
        description: 'Retrieve full details for a marketplace listing, including pricing, edition information, provenance, and the associated master asset metadata.',
        parameters: [
          { name: 'listing_id', in: 'path', type: 'string', required: true, description: 'The unique listing identifier.' },
        ],
        responses: [
          {
            status: 200,
            description: 'Full listing details.',
            example: JSON.stringify({
              ok: true,
              data: {
                listing_id: 'lst_m8n2p4',
                master_id: 'mst_abc123',
                title: 'Nocturne in Blue',
                artist_name: 'Elena Vasquez',
                description: 'An evocative study of urban twilight...',
                price_cents: 1500000,
                currency: 'USD',
                edition_number: 3,
                edition_total: 25,
                medium: 'oil on canvas',
                dimensions: { width_cm: 120, height_cm: 90 },
                provenance: [
                  { event: 'created', date: '2025-06-15' },
                  { event: 'exhibited', date: '2025-09-01', venue: 'MoMA PS1' },
                ],
                status: 'available',
              },
            }, null, 2),
          },
          {
            status: 404,
            description: 'Listing not found.',
            example: JSON.stringify({ ok: false, error: 'Listing not found' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/marketplace/listings/lst_m8n2p4 \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const listing = await arc.marketplace.getListing('lst_m8n2p4');

console.log(listing.title);
console.log(\`Edition \${listing.edition_number}/\${listing.edition_total}\`);
console.log(\`$\${listing.price_cents / 100}\`);`,
          python: `listing = client.marketplace.get_listing("lst_m8n2p4")

print(listing.title)
print(f"Edition {listing.edition_number}/{listing.edition_total}")
print(f"\${listing.price_cents / 100}")`,
        },
      },
      {
        method: 'POST',
        path: '/v1/marketplace/orders',
        title: 'Create Order',
        description: 'Place an order for a marketplace listing. Initiates payment processing and reserves the edition. The order enters "pending" status until payment confirmation.',
        requestBody: {
          fields: [
            { name: 'listing_id', type: 'string', required: true, description: 'ID of the listing to purchase.' },
            { name: 'payment_method_id', type: 'string', required: true, description: 'ID of the saved payment method to charge.' },
            { name: 'shipping_address', type: 'object', required: false, description: 'Shipping address for physical works (street, city, state, zip, country).' },
            { name: 'note', type: 'string', required: false, description: 'Optional note to the seller.' },
          ],
        },
        responses: [
          {
            status: 201,
            description: 'Order created and payment initiated.',
            example: JSON.stringify({
              ok: true,
              data: {
                order_id: 'ord_q3w5e7',
                listing_id: 'lst_m8n2p4',
                status: 'pending',
                total_cents: 1500000,
                currency: 'USD',
                payment_status: 'processing',
                created_at: '2026-03-10T12:00:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 409,
            description: 'Listing no longer available.',
            example: JSON.stringify({ ok: false, error: 'Listing is no longer available' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/marketplace/orders \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "listing_id": "lst_m8n2p4",
    "payment_method_id": "pm_visa_4242",
    "shipping_address": {
      "street": "123 Gallery Lane",
      "city": "New York",
      "state": "NY",
      "zip": "10001",
      "country": "US"
    }
  }'`,
          node: `const order = await arc.marketplace.createOrder({
  listing_id: 'lst_m8n2p4',
  payment_method_id: 'pm_visa_4242',
  shipping_address: {
    street: '123 Gallery Lane',
    city: 'New York',
    state: 'NY',
    zip: '10001',
    country: 'US',
  },
});

console.log(\`Order \${order.order_id}: \${order.status}\`);`,
          python: `order = client.marketplace.create_order(
    listing_id="lst_m8n2p4",
    payment_method_id="pm_visa_4242",
    shipping_address={
        "street": "123 Gallery Lane",
        "city": "New York",
        "state": "NY",
        "zip": "10001",
        "country": "US",
    },
)

print(f"Order {order.order_id}: {order.status}")`,
        },
      },
    ],
  },

  // =========================================================================
  // 5. Webhooks
  // =========================================================================
  {
    id: 'webhooks',
    title: 'Webhooks',
    description: 'Subscribe to real-time event notifications delivered via HMAC-signed HTTP callbacks. Events cover minting, licensing, marketplace transactions, and asset state changes.',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/webhooks/events/types',
        title: 'List Event Types',
        description: 'Retrieve all available webhook event types grouped by category. Use these event type strings when creating or updating webhook endpoint subscriptions.',
        responses: [
          {
            status: 200,
            description: 'List of all event types.',
            example: JSON.stringify({
              ok: true,
              data: [
                { event_type: 'asset.created', category: 'assets', description: 'A new master asset was registered.' },
                { event_type: 'asset.state_changed', category: 'assets', description: 'A master asset lifecycle state changed.' },
                { event_type: 'license.created', category: 'licensing', description: 'A new licensing deal was created.' },
                { event_type: 'license.approved', category: 'licensing', description: 'A licensing deal was approved.' },
                { event_type: 'order.created', category: 'marketplace', description: 'A new marketplace order was placed.' },
                { event_type: 'order.completed', category: 'marketplace', description: 'A marketplace order was fulfilled.' },
                { event_type: 'mint.completed', category: 'blockchain', description: 'An NFT token was minted on-chain.' },
              ],
            }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/webhooks/events/types \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const eventTypes = await arc.webhooks.listEventTypes();

eventTypes.forEach(e => {
  console.log(\`[\${e.category}] \${e.event_type}: \${e.description}\`);
});`,
          python: `event_types = client.webhooks.list_event_types()

for e in event_types:
    print(f"[{e.category}] {e.event_type}: {e.description}")`,
        },
      },
      {
        method: 'POST',
        path: '/v1/developers/:developer_id/webhooks',
        title: 'Create Webhook Endpoint',
        description: 'Register a new webhook endpoint URL to receive event notifications. You must specify the event types to subscribe to. The endpoint is verified with a test ping on creation.',
        parameters: [
          { name: 'developer_id', in: 'path', type: 'string', required: true, description: 'Your developer account ID.' },
        ],
        requestBody: {
          fields: [
            { name: 'url', type: 'string', required: true, description: 'The HTTPS URL that will receive webhook POST requests.' },
            { name: 'events', type: 'string[]', required: true, description: 'Array of event types to subscribe to.' },
            { name: 'description', type: 'string', required: false, description: 'Human-readable description of this endpoint.' },
            { name: 'max_retries', type: 'integer', required: false, description: 'Maximum retry attempts on delivery failure (default 5).' },
          ],
        },
        responses: [
          {
            status: 201,
            description: 'Webhook endpoint created. The signing secret is only returned once.',
            example: JSON.stringify({
              ok: true,
              data: {
                endpoint_id: 'we_p9r3t5',
                url: 'https://app.example.com/webhooks/arc',
                events: ['asset.created', 'asset.state_changed', 'order.completed'],
                secret: 'whsec_a1b2c3d4e5f6g7h8...',
                is_active: true,
                created_at: '2026-03-10T12:00:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 400,
            description: 'Invalid URL or event types.',
            example: JSON.stringify({ ok: false, error: 'URL must use HTTPS' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/developers/dev_abc123/webhooks \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://app.example.com/webhooks/arc",
    "events": ["asset.created", "asset.state_changed", "order.completed"],
    "description": "Production webhook receiver"
  }'`,
          node: `const endpoint = await arc.webhooks.create({
  url: 'https://app.example.com/webhooks/arc',
  events: ['asset.created', 'asset.state_changed', 'order.completed'],
  description: 'Production webhook receiver',
});

// Save this secret securely -- it is only shown once
console.log(\`Secret: \${endpoint.secret}\`);`,
          python: `endpoint = client.webhooks.create(
    url="https://app.example.com/webhooks/arc",
    events=["asset.created", "asset.state_changed", "order.completed"],
    description="Production webhook receiver",
)

# Save this secret securely -- it is only shown once
print(f"Secret: {endpoint.secret}")`,
        },
      },
      {
        method: 'DELETE',
        path: '/v1/webhooks/:endpoint_id',
        title: 'Delete Webhook Endpoint',
        description: 'Permanently remove a webhook endpoint. All pending deliveries are cancelled. This action cannot be undone.',
        parameters: [
          { name: 'endpoint_id', in: 'path', type: 'string', required: true, description: 'The webhook endpoint ID to delete.' },
        ],
        responses: [
          {
            status: 200,
            description: 'Endpoint deleted.',
            example: JSON.stringify({ ok: true, data: { deleted: true } }, null, 2),
          },
          {
            status: 404,
            description: 'Endpoint not found.',
            example: JSON.stringify({ ok: false, error: 'Webhook endpoint not found' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X DELETE https://api.arc.io/v1/webhooks/we_p9r3t5 \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `await arc.webhooks.delete('we_p9r3t5');

console.log('Webhook endpoint deleted');`,
          python: `client.webhooks.delete("we_p9r3t5")

print("Webhook endpoint deleted")`,
        },
      },
    ],
  },

  // =========================================================================
  // 6. Blockchain
  // =========================================================================
  {
    id: 'blockchain',
    title: 'Blockchain',
    description: 'Interact with the ARC blockchain infrastructure for NFT minting, on-chain attestation, and provenance verification. All chain operations are asynchronous.',
    endpoints: [
      {
        method: 'GET',
        path: '/v1/blockchain/status',
        title: 'Chain Status',
        description: 'Check the current status of supported blockchain networks including block height, gas prices, and system health. Useful for monitoring before submitting mint transactions.',
        responses: [
          {
            status: 200,
            description: 'Current chain status for all networks.',
            example: JSON.stringify({
              ok: true,
              data: {
                networks: [
                  {
                    chain_id: 1,
                    name: 'Ethereum Mainnet',
                    status: 'healthy',
                    block_height: 19847523,
                    gas_price_gwei: 24.5,
                    pending_mints: 3,
                  },
                  {
                    chain_id: 137,
                    name: 'Polygon',
                    status: 'healthy',
                    block_height: 54892134,
                    gas_price_gwei: 0.8,
                    pending_mints: 0,
                  },
                ],
                last_checked_at: '2026-03-10T12:00:00.000Z',
              },
            }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/blockchain/status \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const status = await arc.blockchain.getStatus();

status.networks.forEach(n => {
  console.log(\`\${n.name}: \${n.status} (block \${n.block_height})\`);
});`,
          python: `status = client.blockchain.get_status()

for network in status.networks:
    print(f"{network.name}: {network.status} (block {network.block_height})")`,
        },
      },
      {
        method: 'POST',
        path: '/v1/blockchain/mint',
        title: 'Mint Token',
        description: 'Submit a mint request for a master asset. The asset must be in the "activated" state with a valid fingerprint. Minting is asynchronous; use the returned job ID to poll for completion or subscribe to the mint.completed webhook event.',
        requestBody: {
          fields: [
            { name: 'master_id', type: 'string', required: true, description: 'ID of the master asset to mint.' },
            { name: 'chain_id', type: 'integer', required: true, description: 'Target blockchain network ID (1 = Ethereum, 137 = Polygon).' },
            { name: 'recipient_address', type: 'string', required: false, description: 'Wallet address to receive the token. Defaults to the creator wallet.' },
            { name: 'metadata_uri', type: 'string', required: false, description: 'IPFS URI for token metadata. Auto-generated from asset data if omitted.' },
          ],
        },
        responses: [
          {
            status: 202,
            description: 'Mint job accepted and queued.',
            example: JSON.stringify({
              ok: true,
              data: {
                job_id: 'job_mint_r4s6t8',
                master_id: 'mst_abc123',
                chain_id: 137,
                status: 'queued',
                estimated_completion_seconds: 30,
                created_at: '2026-03-10T12:00:00.000Z',
              },
            }, null, 2),
          },
          {
            status: 400,
            description: 'Invalid mint request.',
            example: JSON.stringify({ ok: false, error: 'Asset must be in activated state' }, null, 2),
          },
          {
            status: 409,
            description: 'Token already minted for this asset on the specified chain.',
            example: JSON.stringify({ ok: false, error: 'Token already exists on chain 137' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl -X POST https://api.arc.io/v1/blockchain/mint \\
  -H "Authorization: Bearer arc_live_sk_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "master_id": "mst_abc123",
    "chain_id": 137,
    "recipient_address": "0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18"
  }'`,
          node: `const job = await arc.blockchain.mint({
  master_id: 'mst_abc123',
  chain_id: 137,
  recipient_address: '0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18',
});

console.log(\`Mint job \${job.job_id}: \${job.status}\`);
console.log(\`ETA: \${job.estimated_completion_seconds}s\`);`,
          python: `job = client.blockchain.mint(
    master_id="mst_abc123",
    chain_id=137,
    recipient_address="0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18",
)

print(f"Mint job {job.job_id}: {job.status}")
print(f"ETA: {job.estimated_completion_seconds}s")`,
        },
      },
      {
        method: 'GET',
        path: '/v1/blockchain/mint/:job_id',
        title: 'Get Mint Status',
        description: 'Check the status of an asynchronous mint job. Returns the current state, transaction hash (once submitted), and token ID (once confirmed).',
        parameters: [
          { name: 'job_id', in: 'path', type: 'string', required: true, description: 'The mint job ID returned from the mint endpoint.' },
        ],
        responses: [
          {
            status: 200,
            description: 'Mint job status.',
            example: JSON.stringify({
              ok: true,
              data: {
                job_id: 'job_mint_r4s6t8',
                master_id: 'mst_abc123',
                chain_id: 137,
                status: 'confirmed',
                transaction_hash: '0x9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
                token_id: '42',
                contract_address: '0x1234567890abcdef1234567890abcdef12345678',
                block_number: 54892200,
                gas_used: 124500,
                completed_at: '2026-03-10T12:00:45.000Z',
              },
            }, null, 2),
          },
          {
            status: 404,
            description: 'Mint job not found.',
            example: JSON.stringify({ ok: false, error: 'Mint job not found' }, null, 2),
          },
        ],
        codeExamples: {
          curl: `curl https://api.arc.io/v1/blockchain/mint/job_mint_r4s6t8 \\
  -H "Authorization: Bearer arc_live_sk_..."`,
          node: `const job = await arc.blockchain.getMintStatus('job_mint_r4s6t8');

if (job.status === 'confirmed') {
  console.log(\`Token #\${job.token_id} on contract \${job.contract_address}\`);
  console.log(\`TX: \${job.transaction_hash}\`);
}`,
          python: `job = client.blockchain.get_mint_status("job_mint_r4s6t8")

if job.status == "confirmed":
    print(f"Token #{job.token_id} on contract {job.contract_address}")
    print(f"TX: {job.transaction_hash}")`,
        },
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Helper Functions
// ---------------------------------------------------------------------------

/** Flatten all endpoints across all categories into a single array. */
export function getAllEndpoints(): ApiEndpoint[] {
  return API_CATEGORIES.flatMap(c => c.endpoints);
}

/** Look up a category by its slug ID. */
export function getCategoryById(id: string): ApiCategory | undefined {
  return API_CATEGORIES.find(c => c.id === id);
}
