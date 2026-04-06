---
chapter: 24
title: "Infrastructure"
part: "6 — Administration"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 24 — Infrastructure

**Part:** 6 — Administration | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

The ARC platform runs on Kubernetes, managed via **Kustomize** with a base + overlay pattern. All infrastructure configuration lives in `infra/k8s/`. The API backend is a single-writer SQLite database served from a `StatefulSet`, with near-real-time disaster recovery via **Litestream** streaming replication to S3. Frontend portals are stateless `Deployments`.

The two environments — **staging** and **production** — share the same base manifests and differ only via Kustomize overlays that patch resource sizing, replica counts, image pull policies, and ConfigMap values.

---

## 2. Who Uses It

| Role | Responsibility |
|------|---------------|
| Platform administrator | Apply manifests, manage overlays, monitor cluster health |
| On-call engineer | Debug pod failures, rollback deployments, validate Litestream replication |
| Security engineer | Review NetworkPolicy, RBAC, cert-manager configuration |
| ARC developer | Does not interact with infra directly; uses CI/CD pipeline |

---

## 3. Architecture

```
Internet → nginx-ingress-controller
               │
               ├── api.arc.art          → arc-api StatefulSet (port 3000)
               ├── marketplace.arc.art  → arc-marketplace Deployment (port 3100)
               ├── portal.arc.art       → arc-portal Deployment (port 3200)
               ├── artist.arc.art       → arc-artist Deployment (port 3300)
               ├── eagle.arc.art        → arc-eagle Deployment (port 3400)
               └── chroma.arc.art       → arc-chroma Deployment (port 3500)

Namespace: arc-platform
─────────────────────────────────────────────────────────────────────
arc-api (StatefulSet, replicas=1)
  ├── Container: Fastify API (port 3000)
  ├── Sidecar-via-entrypoint: Litestream (WAL sync to S3 every 10s)
  ├── PVC: 10Gi base / 50Gi production (SQLite data)
  └── ConfigMap + Secret injection

arc-redis (Deployment)
  └── Rate-limit counters, session cache

Monitoring stack (in arc-platform namespace):
  ├── Prometheus (port 9090) — scrapes API + Redis exporter + Fluent Bit
  ├── Grafana (port 3001) — dashboards
  ├── Alertmanager (port 9093) — alert routing to Slack
  └── Fluent Bit (DaemonSet) — log shipping to S3

TLS: cert-manager (Let's Encrypt, ClusterIssuer: letsencrypt-prod)
```

**Directory structure:**

```
infra/
  k8s/
    base/                  # Shared manifests applied to all environments
      kustomization.yaml   # Manifest list + anti-affinity patch
      api-deployment.yaml  # arc-api StatefulSet + Service + ServiceAccount
      portals.yaml         # 5 portal Deployments + Services
      ingress.yaml         # nginx Ingress rules + TLS
      network-policy.yaml  # Zero-trust NetworkPolicies (8 policies)
      marketplace-hpa.yaml # HPA for arc-marketplace (min=2, max=6)
      redis.yaml           # arc-redis Deployment + Service
      rbac.yaml            # arc-api Role + RoleBinding
      resource-limits.yaml # ResourceQuota for namespace
      backup-cronjob.yaml  # Nightly backup CronJob
      cert-issuer.yaml     # cert-manager ClusterIssuer
      litestream-config.yaml # Litestream ConfigMap
      anti-affinity-patch.yaml # Pod anti-affinity for arc-marketplace
      fluent-bit.yaml      # Fluent Bit DaemonSet
      prometheus.yaml      # Prometheus + Alertmanager + Grafana
      configmap.yaml       # Base ConfigMap (NODE_ENV etc.)
      namespace.yaml       # arc-platform namespace
    overlays/
      staging/
        kustomization.yaml  # Staging patches + ConfigMap overrides
        pdb.yaml            # PodDisruptionBudgets (staging)
      production/
        kustomization.yaml  # Production patches + ConfigMap overrides
        pdb.yaml            # PodDisruptionBudgets (production)
  litestream.yml            # Litestream local dev / manual config
  prometheus.yml            # Prometheus scrape config (non-K8s)
  alertmanager/             # Alertmanager config + routing rules
  grafana/                  # Grafana dashboard JSONs
```

---

## 4. Interface Walkthrough

### Kubernetes Workloads

#### arc-api (StatefulSet)

The API backend runs as a single-replica `StatefulSet` (`replicas: 1`). SQLite is single-writer; do not increase replicas — reads scale via caching, not via read replicas.

**Key characteristics:**
- `podManagementPolicy: OrderedReady` — ensures clean start/stop sequencing
- `updateStrategy: RollingUpdate` — zero-downtime upgrades (one pod at a time; stateful)
- **Litestream entrypoint:** the container runs `/app/scripts/litestream-entrypoint.sh` which starts `litestream replicate` wrapping the Node.js process
- **Probes:** startup (initialDelaySeconds=10, failureThreshold=24 = 120s max), liveness (`/health/live`, period=15s), readiness (`/health/ready`, period=10s)
- **PVC:** 10Gi (base), 50Gi SSD (production) — survives pod rescheduling

**Resource sizing:**

| Environment | CPU Request | CPU Limit | Memory Request | Memory Limit |
|------------|------------|-----------|---------------|-------------|
| Base / Staging | 250m | 1 | 512Mi | 1Gi |
| Production | 500m | 2 | 1Gi | 2Gi |

#### Portal Deployments (5 apps)

All five frontend portals run as stateless `Deployments`:

| App | Name | Port | Replicas (base) | Replicas (prod) |
|-----|------|------|----------------|----------------|
| Marketplace | arc-marketplace | 3100 | 2 | 2 (HPA: 2–6) |
| ARC Portal | arc-portal | 3200 | 1 | 1 |
| Artist Portal | arc-artist | 3300 | 1 | 1 |
| Eagle Portal | arc-eagle | 3400 | 1 | 1 |
| Chroma Portal | arc-chroma | 3500 | 1 | 1 |

All portal pods run as non-root (UID 1001), have `automountServiceAccountToken: false`, and use `RollingUpdate` with `maxUnavailable: 0`.

**Resource sizing (base/staging):** 100m CPU / 256Mi memory request; 500m CPU / 512Mi limit.
**Resource sizing (production marketplace):** 200m CPU / 512Mi request; 1 CPU / 1Gi limit.

#### Marketplace HPA

`HorizontalPodAutoscaler` for `arc-marketplace`:
- Min: 2, Max: 6
- Scale up: when CPU > 70% or memory > 80%; adds up to 2 pods per 60s, stabilization window 30s
- Scale down: removes 1 pod per 60s, stabilization window 300s (5 min)
- Staging overlay patches to min=1/max=2

#### Pod Anti-Affinity

`arc-marketplace` has soft (preferred) pod anti-affinity on `kubernetes.io/hostname`. When 2+ replicas are running, Kubernetes tries to spread them across different nodes. `preferred` (not `required`) so single-node clusters can still schedule.

`arc-api` is exempt — single replica, anti-affinity not applicable.

### Litestream Streaming Replication

Litestream runs as a wrapper process inside the `arc-api` container, reading the SQLite WAL and streaming changes to S3.

**Configuration (from `infra/litestream.yml`):**

| Parameter | Value | Notes |
|-----------|-------|-------|
| Database path | `/app/data/arc-core.db` | Overridable via `DB_PATH` env var |
| Sync interval | 10 seconds | How often WAL segments flush to S3; RPO ~10s |
| Snapshot interval | 24 hours | Full database snapshot taken daily |
| Retention | 168 hours (7 days) | WAL segments kept 7 days |
| Retention check | Every hour | Prunes expired segments |
| Validation interval | 12 hours | Checksum verification on uploaded data |

**S3 configuration (environment variables):**
- `LITESTREAM_S3_BUCKET` — S3 bucket name (default: `arc-backups`)
- `LITESTREAM_S3_PREFIX` — Path prefix in bucket (production: `db/arc-core/production`)
- `LITESTREAM_S3_REGION` — AWS region (default: `us-east-1`)
- `LITESTREAM_S3_ENDPOINT` — Custom endpoint for Cloudflare R2 or MinIO

**Restore from S3:**
```bash
litestream restore -config infra/litestream.yml /app/data/arc-core.db
```

### Ingress (nginx)

The nginx ingress routes six hostnames to internal services. TLS is handled by cert-manager (Let's Encrypt; `ClusterIssuer: letsencrypt-prod`), auto-renewing certificates stored in the `arc-tls` secret.

**Security headers set on all requests:**
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `X-XSS-Protection: 1; mode=block`
- `Referrer-Policy: strict-origin-when-cross-origin`

**Rate limiting (ingress-level):**
- Base: 50 req/s per IP (burst multiplier: 5)
- Production overlay: 100 req/s per IP

Additional per-route rate limiting is applied by the Fastify API itself (JWT-aware, hybrid user/IP keying).

**Proxy timeouts:** read=60s, send=60s, connect=10s. Max request body: 50MB.

### Network Policies (Zero-Trust)

Eight `NetworkPolicy` objects implement default-deny with explicit allow rules:

| Policy | Direction | Subject | Allowed |
|--------|-----------|---------|---------|
| `default-deny-ingress` | Ingress | All pods | Nothing (default deny) |
| `default-deny-egress` | Egress | All pods | Nothing (default deny) |
| `allow-api-ingress` | Ingress | arc-api | From ingress-nginx, frontend pods, Prometheus |
| `allow-api-egress` | Egress | arc-api | DNS (port 53), Redis (6379), external HTTPS (443) |
| `allow-frontend-ingress` | Ingress | frontend pods | From ingress-nginx only |
| `allow-frontend-egress` | Egress | frontend pods | DNS (53), arc-api (3000) only |
| `allow-redis-from-api` | Ingress | arc-redis | From arc-api only |
| `deny-redis-egress` | Egress | arc-redis | Nothing (explicit deny for clarity) |
| `allow-prometheus-*` | Both | Prometheus | Scrape API/Redis/Fluent Bit; accept from Grafana |
| `allow-alertmanager-*` | Both | Alertmanager | From Prometheus; external HTTPS for Slack |
| `allow-grafana-*` | Both | Grafana | From ingress-nginx; to Prometheus |

**External egress:** Only `arc-api` can reach external HTTPS (0.0.0.0/0 excluding RFC1918) — used for Stripe, SendGrid, blockchain RPCs, S3, CDN. Frontend pods cannot make external calls.

### RBAC

`arc-api` service account has a `Role` that permits:
- `configmaps`: get, list, watch (for runtime config)
- `secrets` (only `arc-api-secrets`): get (for JWT keys and API keys)

Portal pods have `automountServiceAccountToken: false` and use the default service account with no bindings — they cannot access the Kubernetes API.

### Pod Disruption Budgets (Production)

| PDB | Selector | Policy |
|-----|----------|--------|
| `arc-api-pdb` | `arc-api` | `maxUnavailable: 1` |
| `arc-marketplace-pdb` | `arc-marketplace` | `minAvailable: 1` |

The API uses `maxUnavailable: 1` (not `minAvailable: 1`) because `minAvailable: 1` on a single-replica pod would block all voluntary disruptions (node drains, upgrades). With `maxUnavailable: 1`, the pod can be evicted and Litestream restores from S3 on reschedule.

---

## 5. Key Workflows

### Workflow 1 — Applying Changes to Production

```bash
# Validate diff before applying
kubectl diff -k infra/k8s/overlays/production

# Apply changes
kubectl apply -k infra/k8s/overlays/production

# Monitor rollout
kubectl rollout status deployment/arc-marketplace -n arc-platform
kubectl rollout status statefulset/arc-api -n arc-platform
```

### Workflow 2 — Applying Changes to Staging

```bash
kubectl apply -k infra/k8s/overlays/staging
kubectl rollout status deployment/arc-marketplace -n arc-platform
```

### Workflow 3 — Rolling Back a Deployment

```bash
# View rollout history
kubectl rollout history deployment/arc-marketplace -n arc-platform

# Roll back to previous revision
kubectl rollout undo deployment/arc-marketplace -n arc-platform

# Roll back to specific revision
kubectl rollout undo deployment/arc-marketplace --to-revision=3 -n arc-platform
```

**Note:** Rolling back the API StatefulSet also rolls back the database schema — this may be destructive. Coordinate with the database operations process (Chapter 25) before rolling back `arc-api`.

### Workflow 4 — Restoring the Database from Litestream

If the API pod fails and its PVC data is corrupt or lost:

```bash
# 1. Scale the StatefulSet to 0 to stop writes
kubectl scale statefulset arc-api --replicas=0 -n arc-platform

# 2. Exec into a utility pod or locally, restore from S3
litestream restore \
  -config infra/litestream.yml \
  -o /app/data/arc-core.db

# 3. Verify the restored database
sqlite3 /app/data/arc-core.db "PRAGMA integrity_check;"

# 4. Restart the API
kubectl scale statefulset arc-api --replicas=1 -n arc-platform
```

### Workflow 5 — Scaling the Marketplace (Manual Override)

```bash
# Override HPA for emergency scaling
kubectl patch hpa arc-marketplace-hpa -n arc-platform \
  --type=merge -p '{"spec":{"minReplicas":4}}'

# Or scale directly (HPA will fight back if metrics-server is active)
kubectl scale deployment arc-marketplace --replicas=4 -n arc-platform
```

---

## 6. Configuration

**Production ConfigMap values** (set via production overlay `configMapGenerator`):

| Key | Value | Notes |
|-----|-------|-------|
| `NODE_ENV` | `production` | Enables production mode |
| `LOG_LEVEL` | `info` | Reduces log verbosity vs development |
| `RATE_LIMIT_MAX` | `1000` | API rate limit per window |
| `RATE_LIMIT_WINDOW` | `60000` | Rate limit window (ms) |
| `AI_MONTHLY_BUDGET` | `10.00` | Max USD for AI API calls per month |
| `MINT_DAILY_CAP` | `50` | Max NFT mints per day |
| `LITESTREAM_S3_BUCKET` | `arc-backups` | S3 bucket for Litestream replication |
| `LITESTREAM_S3_PREFIX` | `db/arc-core/production` | Path prefix in bucket |
| `AUDIT_LOG_S3_BUCKET` | `arc-audit-production` | WORM audit log archive |
| `OTEL_ENABLED` | `true` | OpenTelemetry tracing active |
| `OTEL_TRACES_SAMPLER_ARG` | `0.1` | 10% trace sampling |
| `SLA_WATCHDOG_ENABLED` | `true` | Background SLA monitoring |

**Feature flags (production):**
- `BLOCKCHAIN_ENABLED=false` — NFT minting disabled by default
- `STRIPE_ENABLED=false` — Payment processing off until configured
- `ENABLE_REAL_EMBEDDINGS=false` — AI embeddings use mock data

---

## 7. Error Reference

| Error / Symptom | Cause | Resolution |
|----------------|-------|------------|
| API pod stuck in `Pending` | PVC unavailable or node has insufficient resources | Check `kubectl describe pvc -n arc-platform`; verify storage class `ssd` exists in production |
| API pod CrashLoopBackOff after Litestream start | Litestream cannot reach S3 (auth failure or bucket missing) | Check `LITESTREAM_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` in secrets; verify S3 bucket exists |
| Portal pods `ImagePullBackOff` | Production overlay sets `imagePullPolicy: Always` but image registry unreachable | Verify image registry credentials; check `imagePullSecrets` in pod spec |
| HPA not scaling | Metrics server not installed in cluster; no CPU/memory metrics | Install `metrics-server` add-on; verify `kubectl top pods -n arc-platform` works |
| Ingress `503` for one portal | Readiness probe failing on that portal's pods | Check `kubectl describe pod -n arc-platform`; look for OOM kills or startup failures |
| TLS certificate expired | cert-manager not renewing (DNS failure or Let's Encrypt rate limit) | Check `kubectl describe certificate arc-tls -n arc-platform`; verify DNS is correct |
| `kubectl apply` fails with strategy merge error | Anti-affinity patch conflicts with overlay patch for the same field | Check `patchesStrategicMerge` vs `patches` order in kustomization files |

---

## 8. Troubleshooting

**Problem:** `arc-api` pod restarted and database data appears missing.
**Check:** `kubectl logs arc-api-0 -n arc-platform -c api` — look for Litestream restore logs at startup. The entrypoint script runs `litestream restore` before starting Node.js.
**Fix:** If restore failed (S3 credentials missing), the pod starts with a fresh/empty database. Stop the pod, fix credentials, and restore manually (Workflow 4 above).

---

**Problem:** Marketplace is slow during a traffic spike and HPA is not scaling up.
**Check:** `kubectl top pods -n arc-platform` — confirm metrics-server has CPU data. `kubectl describe hpa arc-marketplace-hpa -n arc-platform` — check `ScalingActive` condition.
**Fix:** If metrics-server is not installed, install it. If it is installed but stale, restart it. If HPA is intentionally disabled by a manual `kubectl scale`, the HPA will reconcile back to its target within 1 minute.

---

**Problem:** Network policy is blocking traffic that should be allowed.
**Check:** `kubectl describe networkpolicy -n arc-platform` and compare with the traffic path. Frontend → API traffic must match `app.kubernetes.io/component: frontend` on the source pod.
**Fix:** The most common mistake is adding a new workload that lacks the `app.kubernetes.io/component` label used by the NetworkPolicy selector. Add the label to the pod template and redeploy.

---

**Problem:** Production deployment is stuck waiting for node drain during maintenance.
**Check:** `kubectl get pdb -n arc-platform` — confirm `arc-api-pdb` shows `ALLOWED DISRUPTIONS: 1`. If `0`, the API pod is already unhealthy.
**Fix:** If the API pod is already down (0/1 ready), the PDB allows 1 disruption. If the pod is healthy but the PDB is blocking drain, verify `maxUnavailable: 1` is set (not `minAvailable: 1`) in `pdb.yaml`.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Kustomize** | Kubernetes-native configuration management tool; manages base + overlay variant configuration without templating |
| **StatefulSet** | Kubernetes workload for stateful apps; provides stable pod identity and persistent volume management |
| **Deployment** | Kubernetes workload for stateless apps; supports rolling updates and horizontal scaling |
| **HPA (HorizontalPodAutoscaler)** | Kubernetes controller that scales replica count based on CPU/memory metrics |
| **PDB (PodDisruptionBudget)** | Kubernetes policy that limits voluntary pod disruptions (node drains, upgrades) to maintain availability |
| **Litestream** | Open-source SQLite replication tool; streams WAL changes to S3-compatible storage with ~10s RPO |
| **RPO (Recovery Point Objective)** | The maximum amount of data loss acceptable; ARC's Litestream RPO is ~10 seconds |
| **WAL (Write-Ahead Log)** | SQLite's durability mechanism; Litestream replicates the WAL, not the full database file |
| **NetworkPolicy** | Kubernetes resource that controls which pods can communicate with each other and external endpoints |
| **Anti-affinity** | Kubernetes scheduling preference that spreads pods across different nodes to improve fault tolerance |
| **cert-manager** | Kubernetes add-on that automates TLS certificate provisioning and renewal from Let's Encrypt |
| **ClusterIssuer** | cert-manager resource representing a CA or ACME server; `letsencrypt-prod` is the production issuer |
| **arc-platform** | The Kubernetes namespace containing all ARC workloads |
| **configMapGenerator** | Kustomize feature for generating ConfigMaps with environment-specific key-value pairs |
| **`imagePullPolicy: Always`** | Production image pull setting that ensures the latest tagged image is always pulled |
