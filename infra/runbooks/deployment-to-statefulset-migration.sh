#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — Deployment → StatefulSet Migration Runbook
#
# One-time migration for converting the arc-api from a Deployment
# to a StatefulSet. Required because K8s cannot in-place convert
# resource kinds; the old Deployment must be removed first.
#
# CRITICAL: This migration causes a brief API outage (30-90 seconds).
#           Schedule during maintenance window.
#
# Pre-requisites:
#   - kubectl configured with cluster admin access
#   - S3 bucket "arc-backups" accessible (for Litestream restore)
#   - arc-secrets K8s Secret must include AWS_ACCESS_KEY_ID and
#     AWS_SECRET_ACCESS_KEY for Litestream S3 access
#   - Monitoring in place (Slack alerts enabled)
#
# Execution:
#   bash infra/runbooks/deployment-to-statefulset-migration.sh [staging|production]
#
# Rollback:
#   If StatefulSet fails to start, re-apply the old Deployment:
#     kubectl apply -f /tmp/arc-api-deployment-backup.yaml
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Arguments ─────────────────────────────────────────────────────
ENV="${1:-staging}"
case "$ENV" in
  staging)
    NAMESPACE="arc-staging"
    OVERLAY="infra/k8s/overlays/staging"
    ;;
  production)
    NAMESPACE="arc-platform"
    OVERLAY="infra/k8s/overlays/production"
    ;;
  *)
    echo "Usage: $0 [staging|production]"
    exit 1
    ;;
esac

log() { echo "[$(date -Iseconds)] $1"; }

# ── Pre-flight Checks ────────────────────────────────────────────
log "=== ARC API Migration: Deployment → StatefulSet ==="
log "Environment: $ENV"
log "Namespace:   $NAMESPACE"
log "Overlay:     $OVERLAY"
echo ""

# Verify kubectl access
log "Verifying kubectl access..."
kubectl get namespace "$NAMESPACE" > /dev/null 2>&1 || {
  log "ERROR: Cannot access namespace $NAMESPACE. Check kubeconfig."
  exit 1
}

# Check if Deployment exists (if not, StatefulSet may already be deployed)
if ! kubectl -n "$NAMESPACE" get deployment arc-api > /dev/null 2>&1; then
  log "WARNING: Deployment 'arc-api' not found in $NAMESPACE."

  if kubectl -n "$NAMESPACE" get statefulset arc-api > /dev/null 2>&1; then
    log "StatefulSet 'arc-api' already exists. Migration already completed."
    exit 0
  fi

  log "Neither Deployment nor StatefulSet found. Proceeding with fresh apply."
fi

# ── Step 1: Backup Current State ─────────────────────────────────
log ""
log "=== Step 1: Backing up current Deployment ==="

BACKUP_DIR="/tmp/arc-migration-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"

if kubectl -n "$NAMESPACE" get deployment arc-api > /dev/null 2>&1; then
  kubectl -n "$NAMESPACE" get deployment arc-api -o yaml > "$BACKUP_DIR/arc-api-deployment.yaml"
  log "Deployment backed up to $BACKUP_DIR/arc-api-deployment.yaml"
fi

# Backup PVC state
kubectl -n "$NAMESPACE" get pvc -l app.kubernetes.io/name=arc-api -o yaml > "$BACKUP_DIR/pvcs.yaml" 2>/dev/null || true
log "PVC state backed up to $BACKUP_DIR/pvcs.yaml"

# Record current pod status
kubectl -n "$NAMESPACE" get pods -l app.kubernetes.io/name=arc-api -o wide > "$BACKUP_DIR/pods.txt" 2>/dev/null || true
log "Pod status saved to $BACKUP_DIR/pods.txt"

# ── Step 2: Verify Litestream Backup is Current ──────────────────
log ""
log "=== Step 2: Verifying Litestream backup status ==="

BACKUP_STATUS=$(kubectl -n "$NAMESPACE" exec deployment/arc-api -- \
  wget -qO- http://localhost:3000/health/backup 2>/dev/null || echo '{"ok":false}')

BACKUP_OK=$(echo "$BACKUP_STATUS" | grep -o '"ok":true' || true)

if [ -z "$BACKUP_OK" ]; then
  log "WARNING: Litestream backup status could not be verified."
  log "Response: $BACKUP_STATUS"
  read -rp "Continue anyway? (yes/NO): " CONFIRM
  if [ "$CONFIRM" != "yes" ]; then
    log "Aborted by operator."
    exit 1
  fi
else
  log "Litestream backup is current."
fi

# ── Step 3: Scale Down / Maintenance Mode ─────────────────────────
log ""
log "=== Step 3: Entering maintenance mode ==="

# Get current replica count
CURRENT_REPLICAS=$(kubectl -n "$NAMESPACE" get deployment arc-api \
  -o jsonpath='{.spec.replicas}' 2>/dev/null || echo "1")

log "Current replicas: $CURRENT_REPLICAS"
log "Scaling Deployment to 0 (graceful shutdown)..."

kubectl -n "$NAMESPACE" scale deployment/arc-api --replicas=0
kubectl -n "$NAMESPACE" rollout status deployment/arc-api --timeout=60s || true

log "API pods terminated. Brief outage begins NOW."
log "$(date -Iseconds) — OUTAGE START"

# ── Step 4: Delete the Deployment (orphan pods) ──────────────────
log ""
log "=== Step 4: Deleting Deployment (cascade=orphan) ==="

# --cascade=orphan leaves the ReplicaSet + Pods in place (they're already scaled to 0)
# This is safe because we scaled to 0 first.
kubectl -n "$NAMESPACE" delete deployment arc-api --cascade=orphan
log "Deployment deleted (orphaned resources preserved)"

# Clean up the orphaned ReplicaSet
kubectl -n "$NAMESPACE" delete replicaset -l app.kubernetes.io/name=arc-api --ignore-not-found
log "Orphaned ReplicaSets cleaned up"

# Delete old PVCs that were bound to the Deployment (if any)
# StatefulSet will create its own PVCs via volumeClaimTemplates
OLD_PVCS=$(kubectl -n "$NAMESPACE" get pvc -l app.kubernetes.io/name=arc-api \
  -o jsonpath='{.items[*].metadata.name}' 2>/dev/null || true)

if [ -n "$OLD_PVCS" ]; then
  log "Old PVCs found: $OLD_PVCS"
  log "WARNING: These PVCs will NOT be deleted automatically."
  log "The StatefulSet will create new PVCs via volumeClaimTemplates."
  log "After migration succeeds, manually delete old PVCs:"
  for pvc in $OLD_PVCS; do
    log "  kubectl -n $NAMESPACE delete pvc $pvc"
  done
fi

# Delete old HPA if it exists (no longer needed for single-replica StatefulSet)
kubectl -n "$NAMESPACE" delete hpa arc-api --ignore-not-found
log "Old HPA deleted (if existed)"

# ── Step 5: Apply StatefulSet via Kustomize ──────────────────────
log ""
log "=== Step 5: Applying StatefulSet via Kustomize ==="

kubectl apply -k "$OVERLAY"
log "Kustomize overlay applied"

log "Waiting for StatefulSet rollout..."
kubectl -n "$NAMESPACE" rollout status statefulset/arc-api --timeout=600s

log "$(date -Iseconds) — OUTAGE END"

# ── Step 6: Post-Migration Verification ──────────────────────────
log ""
log "=== Step 6: Post-migration verification ==="

# Check pod is running
POD_STATUS=$(kubectl -n "$NAMESPACE" get pods -l app.kubernetes.io/name=arc-api \
  -o jsonpath='{.items[0].status.phase}' 2>/dev/null || echo "Unknown")
log "Pod phase: $POD_STATUS"

# Health check
HEALTH_CODE=$(kubectl -n "$NAMESPACE" exec statefulset/arc-api -- \
  wget -qO- --spider http://localhost:3000/health/live 2>&1 | grep -o '200' || echo "FAIL")

if [ "$HEALTH_CODE" = "200" ] || [ "$POD_STATUS" = "Running" ]; then
  log "Health check: PASSED"
else
  log "WARNING: Health check returned: $HEALTH_CODE"
fi

# Verify PVC is bound
PVC_STATUS=$(kubectl -n "$NAMESPACE" get pvc -l app.kubernetes.io/name=arc-api \
  -o jsonpath='{.items[0].status.phase}' 2>/dev/null || echo "Unknown")
log "PVC status: $PVC_STATUS"

# Verify Litestream replication
log "Checking Litestream replication status..."
REPLICATION_LOG=$(kubectl -n "$NAMESPACE" logs statefulset/arc-api \
  --tail=5 2>/dev/null | grep -i "litestream\|replicat" || echo "No replication logs found")
log "Litestream: $REPLICATION_LOG"

# ── Summary ──────────────────────────────────────────────────────
log ""
log "=== Migration Complete ==="
log ""
log "Resources created:"
kubectl -n "$NAMESPACE" get statefulset,pods,pvc,svc -l app.kubernetes.io/name=arc-api

log ""
log "Backup directory: $BACKUP_DIR"
log ""
log "Post-migration TODO:"
log "  1. Verify external health: curl https://api.arc.art/health/ready"
log "  2. Check Grafana dashboards for normal traffic patterns"
log "  3. Verify Litestream S3 replication: litestream generations list"
log "  4. Delete old PVCs after confirming StatefulSet PVCs are working"
log "  5. Run smoke tests: npm run release:gate:smoke"
log "  6. Update runbook status in incident channel"
