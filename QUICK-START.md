# ARC Core - Quick Start Guide

## What Was Built

This implementation adds the complete ARC domain model to arc-core, including:

✅ **Master Assets** - Asset digitization with certification workflow
✅ **Tokens** - Edition management (open/limited/master) with scarcity pricing
✅ **Print Orders** - Foundation for print fulfillment network
✅ **People/Identity** - Artist and collector identity management
✅ **Metrics** - Prometheus-compatible monitoring
✅ **Mutation Gate** - Comprehensive auth→authz→validate→mutate→audit pipeline

## Quick Test

### 1. Start the Server

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm install
npm run build:app
node dist-app/server.js
```

The server will:
- Auto-run database migrations (creates `db/arc.sqlite`)
- Start on port 3000 (or PORT env var)
- Print: "Server listening on http://127.0.0.1:3000"

### 2. Check Health

```bash
curl http://localhost:3000/health
```

### 3. View Metrics

```bash
curl http://localhost:3000/metrics/json
```

### 4. Create a Master Asset

```bash
curl -X POST http://localhost:3000/ops/master-assets \
  -H "Authorization: Bearer valid-token" \
  -H "Content-Type: application/json" \
  -d '{
    "master_id": "asset-demo-001",
    "title": "Test Digital Artwork",
    "creator_person_id": "artist1",
    "era_id": "era1",
    "asset_kind": "digital_born",
    "resolution": "8192x5464"
  }'
```

**Note:** The seed data includes `artist1` and `era1` by default.

### 5. Certify the Asset

```bash
curl -X PATCH http://localhost:3000/ops/master-assets/asset-demo-001/certify \
  -H "Authorization: Bearer valid-token" \
  -H "Content-Type: application/json" \
  -d '{
    "certification_id": "cert-demo-001",
    "asset_digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "color_managed": true,
    "optical_precision_level": 4
  }'
```

### 6. Mint a Token

```bash
curl -X POST http://localhost:3000/ops/tokens \
  -H "Authorization: Bearer valid-token" \
  -H "Content-Type: application/json" \
  -d '{
    "token_id": "token-demo-001",
    "master_id": "asset-demo-001",
    "edition_type": "limited",
    "edition_size": 100,
    "edition_number": 1,
    "price_usd": 500.00,
    "rights_tier": "personal"
  }'
```

### 7. List Tokens

```bash
curl http://localhost:3000/ops/tokens?master_id=asset-demo-001
```

### 8. Create a Print Order

```bash
curl -X POST http://localhost:3000/ops/print-orders \
  -H "Authorization: Bearer valid-token" \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "order-demo-001",
    "token_id": "token-demo-001",
    "requester_person_id": "artist1",
    "quantity": 2,
    "print_size": "24x36",
    "paper_type": "fine_art_matte"
  }'
```

## Database Inspection

```bash
# Install sqlite3 if needed: brew install sqlite3
sqlite3 db/arc.sqlite

# View tables
.tables

# View master assets
SELECT master_id, title, state, is_certified FROM master_assets;

# View tokens
SELECT token_id, edition_type, edition_number, status FROM tokens;

# View audit events
SELECT timestamp, action, object_type, actor_person_id FROM audit_events LIMIT 10;

# Exit
.quit
```

## Authentication

The current implementation uses a **stub token** for testing:
- Token: `valid-token`
- Actor ID: `123`
- Scopes: All scopes (asset:create, asset:certify, token:create, etc.)

To use in requests:
```bash
-H "Authorization: Bearer valid-token"
```

## API Endpoints

### Master Assets
- `POST /ops/master-assets` - Create asset
- `PATCH /ops/master-assets/:id/certify` - Certify asset
- `GET /ops/master-assets/:id` - Get single asset
- `GET /ops/master-assets` - List assets (with filters)

### Tokens
- `POST /ops/tokens` - Mint token
- `PATCH /ops/tokens/:id/reserve` - Update token status
- `GET /ops/tokens/:id` - Get single token
- `GET /ops/tokens` - List tokens (with filters)

### Print Orders
- `POST /ops/print-orders` - Create print order
- `GET /ops/print-orders/:id` - Get single order
- `GET /ops/print-orders` - List orders (with filters)

### System
- `GET /health` - Health check
- `GET /metrics` - Prometheus metrics (text)
- `GET /metrics/json` - Metrics (JSON)

## Troubleshooting

### Error: "Master asset must be certified before tokenization"
**Solution:** Run the PATCH `/ops/master-assets/:id/certify` endpoint first.

### Error: "Creator person_id does not exist"
**Solution:** Use `artist1` or `tech1` (seeded in migration 003), or add new people to the database.

### Error: "Era is not active"
**Solution:** Use `era1` (seeded in migration 002), or ensure your era has status='active'.

### Error: "Edition number already exists"
**Solution:** Each edition number must be unique per asset and edition type.

## Next Steps

1. **Replace stub authentication** - Implement real JWT verification in `src/services/authz.ts`
2. **Add lifecycle routes** - Implement activate, distribute, and archive endpoints
3. **Connect print network** - Replace simulated costs with real print lab API
4. **Add UI** - Build Creator Dashboard to consume these APIs
5. **Blockchain anchoring** - Add provenance chain to blockchain
6. **AI metadata** - Integrate AI Metadata Engine for tagging

## File Structure

```
src/
├── db/
│   └── migrate.ts              # Database migration runner
├── routes/
│   ├── masterAssets.ts         # Asset CRUD + certification
│   ├── tokens.ts               # Token minting + management
│   └── printOrders.ts          # Print order creation
├── schemas/
│   └── index.ts                # AJV validation schemas
├── services/
│   ├── mutationGate.ts         # Auth→Authz→Validate→Mutate→Audit
│   ├── metrics.ts              # Prometheus metrics
│   └── authz.ts                # Authentication plugin
└── server.ts                   # Fastify server setup

db/migrations/
└── 003_tokens_and_extensions.sql  # Schema for tokens, people, print orders

tests/
└── integration.test.ts         # Full API test suite
```

## Success Metrics

After running the quick test commands above, you should see:
- ✅ Master asset in 'mastered' state with certification
- ✅ Token minted with edition 1/100
- ✅ Print order created with calculated cost
- ✅ Audit events for each mutation
- ✅ Metrics showing requests and mutations

All data is stored in SQLite with append-only audit trail and SHA-256 signatures for non-repudiation.

## Support

See [IMPLEMENTATION-SUMMARY.md](./IMPLEMENTATION-SUMMARY.md) for detailed documentation of all features, security model, and alignment with the ARC blueprint.
