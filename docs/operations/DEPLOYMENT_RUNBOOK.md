# ARC Platform — Deployment Runbook

**Version**: 1.3.0
**Last Updated**: 2026-02-13

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Architecture Overview](#architecture-overview)
3. [Standard Deployment](#standard-deployment)
4. [Hotfix Deployment](#hotfix-deployment)
5. [Rollback Procedure](#rollback-procedure)
6. [Database Migration Strategy](#database-migration-strategy)
7. [Environment Variable Reference](#environment-variable-reference)
8. [Post-Deploy Verification](#post-deploy-verification)

---

## Prerequisites

### Infrastructure Requirements

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| Node.js | 20.x LTS | 22.x LTS |
| SQLite | 3.40+ | 3.45+ (via better-sqlite3) |
| Docker | 24.x | 25.x |
| Kubernetes | 1.28+ | 1.30+ |
| Redis (optional) | 7.x | 7.2+ (for BullMQ queue) |

### Required Secrets

Generate before first deployment:

```bash
# JWT secret (minimum 32 bytes)
openssl rand -hex 32

# Auth bootstrap secret (one-time admin provisioning)
openssl rand -hex 24

# Media signing secret
openssl rand -hex 32
```

### DNS Records

| Hostname | Target | Purpose |
|----------|--------|---------|
| `api.arc.art` | Ingress LB | API server (port 3000) |
| `marketplace.arc.art` | Ingress LB | Marketplace portal (port 3100) |
| `admin.arc.art` | Ingress LB | Admin portal (port 3200) |
| `artist.arc.art` | Ingress LB | Artist portal (port 3300) |
| `lab.arc.art` | Ingress LB | Lab console (port 3400) |

---

## Architecture Overview

```
                    ┌─────────────────┐
                    │  nginx-ingress   │
                    │  + cert-manager  │
                    └────────┬────────┘
         ┌──────────┬────────┼────────┬──────────┐
         ▼          ▼        ▼        ▼          ▼
    ┌─────────┐ ┌────────┐ ┌──────┐ ┌────────┐ ┌─────┐
    │Marketplace│ │ Admin  │ │ API  │ │Artist  │ │ Lab │
    │ :3100    │ │ :3200  │ │:3000 │ │ :3300  │ │:3400│
    └─────────┘ └────────┘ └──┬───┘ └────────┘ └─────┘
                               │
                    ┌──────────┼──────────┐
                    ▼          ▼          ▼
               ┌────────┐ ┌────────┐ ┌────────┐
               │ SQLite │ │ Queue  │ │Storage │
               │ (WAL)  │ │local/  │ │FS/S3/  │
               │        │ │ Redis  │ │  R2    │
               └────────┘ └────────┘ └────────┘
```

**Namespace**: `arc-platform`
**K8s Manifests**: `infra/k8s/base/` (base) + `infra/k8s/overlays/{staging,production}/`

---

## Standard Deployment

### Step 1: Pre-flight Checks

```bash
# Verify CI is green
gh run list --workflow=ci.yml --limit 5

# Verify current cluster state
kubectl -n arc-platform get pods
kubectl -n arc-platform get deployments

# Check current version
curl -s https://api.arc.art/health/ready | jq '.version'
```

### Step 2: Build and Push

```bash
# Build Docker image
docker build -t arc-api:$TAG -f Dockerfile .

# Tag and push to registry
docker tag arc-api:$TAG $REGISTRY/arc-api:$TAG
docker push $REGISTRY/arc-api:$TAG
```

### Step 3: Run Migrations

Migrations run automatically on startup via `src/db/migrate.ts`. The migration system:
- Reads SQL files from `src/db/migrations/` (62 sequential files: `001-` through `062-`)
- Tracks applied migrations in `arc_migrations` table
- Runs inside a transaction (all-or-nothing per file)
- Is idempotent (safe to re-run)

**For manual migration in production:**

```bash
# Dry-run: verify which migrations are pending
NODE_ENV=production DB_PATH=/app/data/arc-core.db \
  node -e "import('./dist-app/db/migrate.js').then(m => m.migrate())"
```

### Step 4: Deploy to Kubernetes

```bash
# Staging
kubectl kustomize infra/k8s/overlays/staging | kubectl apply -f -

# Production
kubectl kustomize infra/k8s/overlays/production | kubectl apply -f -

# Watch rollout
kubectl -n arc-platform rollout status deployment/arc-api --timeout=120s
```

### Step 4a: Canary and Auto-Rollback Policy

- Production rollout is API-canary-first:
  - Deploy API image only
  - Run 60s health/readiness soak
  - If configured, query Prometheus burn-rate signals before full rollout
- Full overlay (API + portals) is applied only after canary passes.
- On any production failure in CD, baseline revisions are auto-restored for:
  - `arc-api`
  - `arc-marketplace`
  - `arc-admin`
  - `arc-artist`
  - `arc-lab`
- Optional secrets for burn-rate canary checks:
  - `PROMETHEUS_URL`
  - `PROMETHEUS_BEARER_TOKEN`

### Step 5: Post-Deploy Verification

```bash
# Health probes
curl -s https://api.arc.art/health/live  | jq .
curl -s https://api.arc.art/health/ready | jq .

# API version check
curl -s https://api.arc.art/health/ready | jq '.version'

# Smoke test (requires admin token)
curl -s https://api.arc.art/v1/ops/dashboard/overview \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq .
```

---

## Hotfix Deployment

For critical production fixes that bypass the normal release cycle:

```bash
# 1. Create hotfix branch from production tag
git checkout -b hotfix/description v$CURRENT_VERSION

# 2. Apply fix, commit, push
git add <files>
git commit -m "fix: description of critical fix"
git push -u origin hotfix/description

# 3. Fast-track CI (all gates must still pass)
gh pr create --title "HOTFIX: description" --base main

# 4. After merge, tag and deploy
git tag v$NEW_VERSION
docker build -t arc-api:$NEW_VERSION .
# ... follow Standard Deployment steps 4-5
```

---

## Rollback Procedure

### Application Rollback

```bash
# 1. Identify the previous working version
kubectl -n arc-platform rollout history deployment/arc-api

# 2. Rollback to previous revision
kubectl -n arc-platform rollout undo deployment/arc-api

# 3. Verify rollback
kubectl -n arc-platform rollout status deployment/arc-api
curl -s https://api.arc.art/health/ready | jq '.version'
```

CD note:
- The deployment workflow captures baseline deployment revisions before rollout and performs automated rollback on failure.
- Manual rollback remains available for operator-directed recovery.

### Database Rollback

> SQLite migrations are forward-only. For schema rollback, restore from backup.

```bash
# 1. Stop the application
kubectl -n arc-platform scale deployment/arc-api --replicas=0

# 2. Restore from Litestream
litestream restore -config infra/litestream.yml /app/data/arc-core.db

# 3. Or restore from S3 backup snapshot
aws s3 cp s3://$S3_BACKUP_BUCKET/$S3_BACKUP_PREFIX/latest.db /app/data/arc-core.db

# 4. Restart
kubectl -n arc-platform scale deployment/arc-api --replicas=2
```

---

## Database Migration Strategy

### Sequential Migration System

Migrations are numbered `001-` through `062-` and run in order. The system:

1. Reads `arc_migrations` table for already-applied migrations
2. Finds any unapplied `.sql` files in `src/db/migrations/`
3. Applies them in numeric order, each inside a transaction
4. Records the filename and timestamp in `arc_migrations`

### Key Migrations

| Migration | Purpose |
|-----------|---------|
| `001-initial-schema.sql` | Core tables (persons, masters, tokens) |
| `020-financial-system.sql` | Ledger, payouts, revenue splits |
| `040-blockchain-integration.sql` | NFT contract references |
| `055-mfa-totp.sql` | Multi-factor authentication |
| `062-api-versioning.sql` | API version tracking |
| `063-audit-immutability.sql` | Audit log protection triggers |

### Adding New Migrations

```bash
# Name format: NNN-description.sql
# Next number: 064
touch src/db/migrations/064-your-feature.sql
```

### Backup Before Migration

```bash
# Always snapshot before applying migrations in production
cp /app/data/arc-core.db /app/data/arc-core.db.pre-migration-$(date +%s)
```

---

## Environment Variable Reference

### Required (Production)

| Variable | Example | Description |
|----------|---------|-------------|
| `NODE_ENV` | `production` | Runtime environment |
| `HOST` | `0.0.0.0` | Bind address |
| `PORT` | `3000` | API server port |
| `DB_PATH` | `/app/data/arc-core.db` | SQLite database path |
| `JWT_SECRET` | `(64-char hex)` | JWT signing key (min 32 bytes) |
| `JWT_ALGORITHM` | `HS256` | JWT algorithm |
| `JWT_ACCESS_EXPIRY` | `15m` | Access token TTL |
| `JWT_REFRESH_EXPIRY` | `7d` | Refresh token TTL |
| `CORS_ORIGIN` | `https://marketplace.arc.art,https://admin.arc.art` | Allowed CORS origins |

### Authentication

| Variable | Default | Description |
|----------|---------|-------------|
| `AUTH_BOOTSTRAP_SECRET` | (none) | One-time admin bootstrap; unset after use |
| `MEDIA_SIGNING_SECRET` | falls back to `JWT_SECRET` | Signed media URL key |

### Payments

| Variable | Default | Description |
|----------|---------|-------------|
| `STRIPE_ENABLED` | `false` | Enable Stripe integration |
| `STRIPE_SECRET_KEY` | — | Stripe API secret key |
| `STRIPE_WEBHOOK_SECRET` | — | Stripe webhook signing secret |
| `PLATFORM_FEE_PERCENTAGE` | `10.0` | Platform fee on sales |
| `ARTIST_ROYALTY_PERCENTAGE` | `10.0` | Artist royalty on secondary sales |
| `PAYOUT_MINIMUM_USD` | `25.0` | Minimum payout amount |
| `PAYOUT_SCHEDULE` | `weekly` | `weekly`, `monthly`, `manual` |
| `HOLD_PERIOD_DAYS` | `7` | Post-delivery hold period |

### Storage

| Variable | Default | Description |
|----------|---------|-------------|
| `MEDIA_STORAGE_PROVIDER` | `filesystem` | `filesystem`, `s3`, `r2` |
| `MEDIA_STORAGE_PATH` | `./var/arc/captures` | Local filesystem path |
| `S3_BUCKET` | — | S3/R2 bucket name |
| `S3_REGION` | `us-east-1` | AWS region |
| `S3_ACCESS_KEY_ID` | — | AWS access key |
| `S3_SECRET_ACCESS_KEY` | — | AWS secret key |

### Queue

| Variable | Default | Description |
|----------|---------|-------------|
| `QUEUE_PROVIDER` | `local` | `local` (in-process) or `redis` (BullMQ) |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection URL |

### Observability

| Variable | Default | Description |
|----------|---------|-------------|
| `ALERT_WEBHOOK_URL` | (none) | Webhook URL for critical alerts |
| `ALERT_RATE_LIMIT_WINDOW_MS` | `60000` | Alert dedup window (ms) |
| `ALERT_WEBHOOK_TIMEOUT_MS` | `5000` | Webhook request timeout (ms) |
| `SLA_WATCHDOG_ENABLED` | `false` | Enable SLA violation monitoring |
| `SENTRY_DSN` | (none) | Sentry error tracking DSN |

### Email

| Variable | Default | Description |
|----------|---------|-------------|
| `EMAIL_ENABLED` | `false` | Enable email delivery |
| `EMAIL_PROVIDER` | `console` | `console` (dev) or `sendgrid` (prod) |
| `SENDGRID_API_KEY` | — | SendGrid API key |

### CDC / Data Lake

| Variable | Default | Description |
|----------|---------|-------------|
| `CDC_ENABLED` | `true` | Enable change data capture |
| `CDC_EXPORT_DIR` | `./data/lake` | CDC export directory |
| `CDC_BATCH_SIZE` | `1000` | Records per export batch |
| `CDC_INTERVAL_MS` | `60000` | Export interval (ms) |
| `CDC_EXPORT_FORMAT` | `ndjson` | `ndjson`, `csv`, `json` |

### Backup (Litestream)

| Variable | Default | Description |
|----------|---------|-------------|
| `LITESTREAM_S3_BUCKET` | `arc-backups` | Replication bucket |
| `LITESTREAM_S3_PREFIX` | `db/arc-core` | Object key prefix |
| `LITESTREAM_S3_REGION` | `us-east-1` | S3 region |
| `LITESTREAM_S3_ENDPOINT` | (none) | Custom endpoint (R2/MinIO) |
| `BACKUP_STALE_WARNING_HOURS` | `25` | Warning threshold |
| `BACKUP_STALE_CRITICAL_HOURS` | `50` | Critical threshold |

### Rate Limiting

| Variable | Default | Description |
|----------|---------|-------------|
| `RATE_LIMIT_MAX` | `100` | Default tier max requests/window |
| `RATE_LIMIT_WINDOW` | `60000` | Window duration (ms) |
| `RATE_LIMIT_ALLOW_LIST` | (none) | Comma-separated exempt IPs |

### AI Services

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | — | OpenAI API key (vision/embeddings) |
| `TESSERACT_PATH` | `tesseract` | Tesseract OCR binary path |
| `MINT_DAILY_CAP` | `50` | Max AI-assisted mints per day |
| `AI_MONTHLY_BUDGET` | `5.00` | Monthly AI spend limit (USD) |
| `AI_CONFIDENCE_THRESHOLD` | `0.6` | Min confidence for auto-accept |

### Blockchain

| Variable | Default | Description |
|----------|---------|-------------|
| `BLOCKCHAIN_ENABLED` | `false` | Enable on-chain minting |
| `BLOCKCHAIN_NETWORK` | `polygon-amoy` | Target network |
| `POLYGON_RPC_URL` | — | Polygon RPC endpoint |
| `PLATFORM_WALLET_PRIVATE_KEY` | — | Minter wallet key |
| `ARC_MASTERWORKS_ADDRESS` | — | Deployed contract address |

---

## Post-Deploy Verification

### Automated Checks

```bash
#!/bin/bash
# post-deploy-check.sh

API_URL="${1:-https://api.arc.art}"
TOKEN="${2:-$ADMIN_TOKEN}"

echo "=== ARC Post-Deploy Verification ==="

# 1. Liveness
echo -n "Liveness:  "
curl -sf "$API_URL/health/live" | jq -r '.ok' || echo "FAIL"

# 2. Readiness
echo -n "Readiness: "
READY=$(curl -sf "$API_URL/health/ready")
echo "$READY" | jq -r '.status'
echo "  DB latency: $(echo "$READY" | jq -r '.checks.database.latency_ms')ms"
echo "  Version:    $(echo "$READY" | jq -r '.version')"

# 3. API responds with /v1/ prefix
echo -n "API v1:    "
curl -sf "$API_URL/v1/marketplace/discover" | jq -r '.ok // "OK"' || echo "FAIL"

# 4. Monitoring endpoints (admin)
echo -n "Dashboard: "
curl -sf "$API_URL/v1/ops/dashboard/overview" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.ok // "OK"' || echo "FAIL"

echo "=== Verification Complete ==="
```

### Manual Smoke Tests

1. Open marketplace portal — verify homepage loads
2. Open admin portal — verify dashboard renders data
3. Trigger a test order in staging — verify checkout flow
4. Check monitoring dashboard at `/health/monitoring`
