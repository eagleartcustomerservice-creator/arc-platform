---
chapter: 28
title: "Backup & Recovery"
part: "6 — Administration"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 28 — Backup & Recovery

**Part:** 6 — Administration | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC uses a three-layer backup strategy for the SQLite database. Each layer addresses a different recovery scenario:

| Layer | Mechanism | RPO | RTO | Location |
|-------|-----------|-----|-----|---------|
| **Continuous WAL streaming** | Litestream | ~10 seconds | 5–15 min | S3 (`db/arc-core/production/`) |
| **Daily full snapshots** | `db-backup-s3.sh` CronJob | ~25 hours | 10–20 min | S3 (`backups/arc-core/`) |
| **On-demand local backups** | `db-backup.sh` | Point-in-time | Minutes | Local filesystem |

**Litestream** is the primary recovery path. It streams WAL segments to S3 every 10 seconds, giving near-real-time RPO. In a pod failure or storage volume loss, Litestream restores the database from S3 before the API starts.

**Daily S3 snapshots** are a belt-and-suspenders safety net. If Litestream replication is misconfigured or S3 becomes unavailable for an extended period, the daily snapshot provides a known-good base.

**Local backups** are taken manually before migrations or risky operations.

Weekly DR tests (`scripts/dr-test.sh`) run 10 validation checks against the latest S3 snapshot to confirm recoverability.

---

## 2. Who Uses It

| Role | Activities |
|------|-----------|
| ARC administrator | Monitors backup health, triggers manual backups, executes DR runbook for full restores |
| On-call engineer | Responds to `BackupStale` alert, coordinates API downtime for restore operations |
| Developer | Uses local backup before destructive migrations or major schema changes |

---

## 3. Architecture

```
arc-api pod
  └── litestream-entrypoint.sh
        ├── litestream replicate (wraps Node.js)
        │     ├── WAL sync every 10s → S3: db/arc-core/production/
        │     ├── Full snapshot every 24h → S3
        │     └── Retention: 7 days (168h)
        └── node server.js

infra/k8s/base/backup-cronjob.yaml
  ├── arc-db-backup CronJob  (daily 03:00 UTC)
  │     └── db-backup-s3.sh → S3: backups/arc-core/arc-core_TIMESTAMP.db.gz
  │           + latest.json manifest
  │           + 30-day retention cleanup
  └── arc-dr-test CronJob   (weekly Sunday 04:00 UTC)
        └── dr-test.sh → /tmp/arc-dr-test-XXXXXX (never touches production)
              └── 10 validation checks; cleanup on exit

Prometheus alert:
  BackupStale: arc_backup_age_seconds > 90000 (25h)
```

**S3 bucket structure:**

```
{bucket}/
  db/arc-core/production/      — Litestream WAL segments and snapshots
  backups/arc-core/
    arc-core_YYYYMMDD_HHMMSS.db.gz    — Daily compressed snapshot
    arc-core_YYYYMMDD_HHMMSS.db.sha256 — SHA-256 checksum companion
    latest.json                         — Manifest of most recent backup
```

---

## 4. Interface Walkthrough

### Litestream Replication (`infra/litestream.yml`)

Litestream runs as a wrapper process: it starts the API (`node server.js`) and simultaneously replicates the WAL to S3. If the API crashes, Litestream restarts it. If S3 connectivity is lost, WAL segments queue locally until connectivity is restored.

**Configuration:**

| Setting | Value | Description |
|---------|-------|-------------|
| `sync-interval` | `10s` | Frequency of WAL segment uploads |
| `snapshot-interval` | `24h` | Full database snapshot to S3 |
| `retention` | `168h` (7 days) | How long WAL segments are retained in S3 |
| `validation-interval` | `12h` | How often Litestream validates replicated data |

**Required environment variables:**

| Variable | Description |
|---------|-------------|
| `LITESTREAM_REPLICA_URL` | Full S3 URL: `s3://bucket/db/arc-core/production` |
| `AWS_ACCESS_KEY_ID` | S3 access key |
| `AWS_SECRET_ACCESS_KEY` | S3 secret key |
| `LITESTREAM_S3_ENDPOINT` | Custom endpoint for R2/MinIO (optional) |

### Daily S3 Backup (`scripts/db-backup-s3.sh`)

The `arc-db-backup` Kubernetes CronJob runs this script daily at 03:00 UTC. Each run:

1. Runs `PRAGMA integrity_check` on the live database
2. Creates a hot backup using SQLite's `.backup` command (safe in WAL mode with concurrent writes)
3. Verifies the backup passes `PRAGMA integrity_check`
4. Generates a SHA-256 checksum
5. Compresses with gzip
6. Uploads to `s3://{S3_BACKUP_BUCKET}/backups/arc-core/{filename}.db.gz`
7. Uploads a companion `{filename}.db.sha256` checksum file
8. Uploads `latest.json` manifest with filename, s3_key, timestamp, sha256, table count
9. Removes backups older than 30 days (controlled by `S3_BACKUP_RETENTION_DAYS`)

The CronJob has `concurrencyPolicy: Forbid` (won't overlap if previous run stalls), `activeDeadlineSeconds: 1800` (30-min timeout), and `backoffLimit: 2`.

### Weekly DR Test (`scripts/dr-test.sh`)

The `arc-dr-test` CronJob runs every Sunday at 04:00 UTC. It **never touches the production database** — all operations occur in a temporary directory (`/tmp/arc-dr-test-XXXXXX`) that is deleted on exit.

**10 validation checks:**

| # | Check | Passes if |
|---|-------|-----------|
| 1 | Download manifest from S3 | `latest.json` exists and is downloaded |
| 2 | Download backup file from S3 | Backup `.db.gz` downloads successfully |
| 3 | Decompress | gunzip succeeds |
| 4 | SHA-256 checksum | `sha256sum` matches value in manifest |
| 5 | `PRAGMA integrity_check` | Returns `"ok"` |
| 5b | `PRAGMA foreign_key_check` | Returns no violations |
| 6 | Table count | Count ≥ expected (from manifest) |
| 7 | Core tables present | `people`, `master_assets`, `tokens`, `marketplace_orders`, `schema_migrations` all exist |
| 8 | Migration count | `schema_migrations` has ≥ 50 rows |
| 9 | Row count spot-check | `people` table exists (0 rows OK for fresh deployment) |
| 10 | Backup freshness | Backup timestamp within 48 hours of now |

Exit code = number of failed checks. `0` = all passed.

---

## 5. Key Workflows

### Workflow 1 — Recovering from a Pod Failure (Litestream Primary Path)

When the `arc-api` pod is rescheduled to a new node (or the existing node loses its PVC), Litestream automatically restores before starting the API:

1. The new pod starts `litestream-entrypoint.sh`.
2. Litestream detects no existing database at `/app/data/arc-core.db`.
3. Litestream downloads and reconstructs the database from S3 WAL segments (RPO ~10s from last sync).
4. Node.js starts and runs `npm run migrate` (applies any pending migrations).
5. API becomes ready and passes the readiness probe.

No manual intervention is required for this path. Monitor the pod startup time — the Kubernetes startup probe allows up to 120 seconds (`failureThreshold=24` × `periodSeconds=5`).

### Workflow 2 — Point-in-Time Recovery from Litestream

For intentional recovery to a specific point in time (e.g., rolling back after a bad migration):

```bash
# 1. Scale down the API pod (prevent writes during restore)
kubectl scale statefulset arc-api --replicas=0 -n arc-platform

# 2. Find the target timestamp from your incident timeline

# 3. Restore from Litestream to a specific point in time
#    (requires litestream binary; timestamp in RFC3339)
litestream restore \
  -o /tmp/restored.db \
  -timestamp "2026-04-05T10:30:00Z" \
  s3://arc-backups/db/arc-core/production

# 4. Replace the database on the PVC
#    (exec into a maintenance pod or use a one-off Job that mounts the PVC)
kubectl exec -it arc-api-0 -n arc-platform -- \
  /bin/bash -c "cp /tmp/restored.db /app/data/arc-core.db && \
                rm -f /app/data/arc-core.db-wal /app/data/arc-core.db-shm"

# 5. Scale back up
kubectl scale statefulset arc-api --replicas=1 -n arc-platform

# 6. Monitor startup — API will re-run pending migrations
kubectl logs -f statefulset/arc-api -n arc-platform
```

### Workflow 3 — Restore from Daily S3 Snapshot

Use when Litestream data is unavailable or the WAL segment chain is broken:

```bash
# 1. Scale down API
kubectl scale statefulset arc-api --replicas=0 -n arc-platform

# 2. Find the latest backup (or a specific date)
aws s3 ls s3://arc-backups/backups/arc-core/ | sort -r | head -5

# 3. Download the backup
aws s3 cp s3://arc-backups/backups/arc-core/arc-core_20260405_030000.db.gz /tmp/

# 4. Run the restore script (creates safety snapshot, validates, replaces DB)
DB_PATH=/app/data/arc-core.db ./scripts/db-restore.sh /tmp/arc-core_20260405_030000.db.gz

# 5. Scale back up
kubectl scale statefulset arc-api --replicas=1 -n arc-platform
```

`db-restore.sh` will:
- Verify the SHA-256 checksum against the companion `.sha256` file (if present)
- Run `PRAGMA integrity_check` on the backup
- Create a safety snapshot at `$DB_PATH.pre-restore.<timestamp>`
- Delete the old WAL and SHM files (they are invalid for the restored database)
- Copy the backup to the target path
- Re-enable WAL mode via `PRAGMA journal_mode=WAL`

After restore, the API must be restarted to pick up the new database.

### Workflow 4 — On-Demand Pre-Migration Backup

Before running a major migration locally or in staging:

```bash
# Simple timestamped local backup
./scripts/db-backup.sh
# Creates: backups/arc-core_YYYYMMDD_HHMMSS.db.gz + .sha256

# To a specific path (e.g., preserving a named snapshot)
./scripts/db-backup.sh /tmp/arc-pre-migration-446.db

# S3 upload (for production pre-maintenance)
S3_BACKUP_BUCKET=arc-backups ./scripts/db-backup-s3.sh
```

### Workflow 5 — Running a Manual DR Test

To verify recoverability outside the weekly schedule:

```bash
S3_BACKUP_BUCKET=arc-backups \
AWS_ACCESS_KEY_ID=... \
AWS_SECRET_ACCESS_KEY=... \
./scripts/dr-test.sh
```

Expected output on success:
```
[dr-test] DR TEST PASSED: 10/10 checks passed
```

The script cleans up all temporary files on exit. If any check fails, the exit code equals the number of failures and the failed checks are identified in the output.

### Workflow 6 — Responding to a `BackupStale` Alert

The `BackupStale` Prometheus alert fires when `arc_backup_age_seconds > 90000` (25 hours):

1. Check the `arc-db-backup` CronJob status:
   ```bash
   kubectl get cronjobs arc-db-backup -n arc-platform
   kubectl get jobs -n arc-platform | grep arc-db-backup
   kubectl logs job/arc-db-backup-<id> -n arc-platform
   ```
2. Common causes: S3 credentials expired, PVC not mounted, sqlite3 not in image.
3. If the CronJob missed its schedule, trigger a manual run:
   ```bash
   kubectl create job --from=cronjob/arc-db-backup arc-db-backup-manual-$(date +%s) -n arc-platform
   ```
4. If S3 is unreachable, Litestream's continuous replication is still running (different credential path). Prioritize resolving S3 access for both backup layers.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `LITESTREAM_REPLICA_URL` | K8s secret / env | (required) | Full S3 URL for WAL replication |
| `AWS_ACCESS_KEY_ID` | K8s secret (`arc-secrets`) | (required) | S3 access key for both Litestream and backup CronJob |
| `AWS_SECRET_ACCESS_KEY` | K8s secret (`arc-secrets`) | (required) | S3 secret key |
| `LITESTREAM_S3_ENDPOINT` | K8s ConfigMap | (empty) | Custom S3 endpoint (R2/MinIO) |
| `S3_BACKUP_BUCKET` | K8s ConfigMap (`LITESTREAM_S3_BUCKET` key) | (required) | Bucket for daily snapshots |
| `S3_BACKUP_PREFIX` | CronJob env | `backups/arc-core` | S3 key prefix for daily snapshots |
| `S3_BACKUP_RETENTION_DAYS` | CronJob env | `30` | Days to keep S3 snapshots |
| `BACKUP_COMPRESS` | CronJob env | `true` | gzip compress backups before upload |
| Litestream sync interval | `infra/litestream.yml` | `10s` | WAL upload frequency |
| Litestream snapshot interval | `infra/litestream.yml` | `24h` | Full snapshot frequency |
| Litestream retention | `infra/litestream.yml` | `168h` (7 days) | WAL segment retention in S3 |
| Litestream validation interval | `infra/litestream.yml` | `12h` | Replication integrity check frequency |
| DR test backup age threshold | `dr-test.sh` | `48h` | Backup age above which test 10 fails |
| `BackupStale` alert threshold | `infra/prometheus/alert-rules.yml` | `90000s` (25h) | Triggers critical alert |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `BackupStale` alert fires | `arc_backup_age_seconds` > 25h; daily CronJob missed | Check CronJob logs; trigger manual job (see Workflow 6) |
| DR test fails check 4 (checksum mismatch) | Backup file corrupted in transit or at rest | Download again; if consistent, the backup is corrupted — use the previous day's snapshot |
| DR test fails check 5 (integrity) | SQLite database is corrupt | Escalate immediately; restore from Litestream (WAL) which has higher granularity |
| DR test fails check 7 (core tables missing) | Backup was taken from wrong database or before init migration | Verify `DB_PATH` in CronJob configuration; check migration logs |
| DR test fails check 10 (backup age > 48h) | Daily CronJob has not run in 2+ days | Check CronJob `successfulJobsHistoryLimit` logs; trigger manually |
| `litestream restore` returns "no snapshots found" | Litestream bucket is empty or path mismatch | Verify `LITESTREAM_REPLICA_URL`; check S3 bucket contents with `aws s3 ls {url}` |
| `db-restore.sh` fails at checksum | No `.sha256` companion file | Script warns and skips check — this is non-blocking; rely on `PRAGMA integrity_check` |
| API fails to start after restore | WAL mode not enabled on restored database | `db-restore.sh` runs `PRAGMA journal_mode=WAL` automatically; if skipping the script, run it manually |
| `RESTORE FAILED — reverted to original database` | `PRAGMA integrity_check` failed on the restored copy | Safety snapshot was used to revert; investigate the backup file before retrying |

---

## 8. Troubleshooting

**Problem:** Litestream startup restore takes longer than the 120-second startup probe allows, causing the pod to restart in a loop.
**Check:** A large database on a slow S3 connection may exceed the 120-second window (`failureThreshold=24 × periodSeconds=5`). Check pod events: `kubectl describe pod arc-api-0 -n arc-platform`.
**Fix:** Increase `failureThreshold` in `infra/k8s/base/api-deployment.yaml` for the restore scenario. Alternatively, pre-seed the PVC from a local copy before starting the pod: mount the PVC in an init container that copies a local snapshot.

---

**Problem:** The daily backup CronJob succeeds but `BackupStale` still fires.
**Check:** The `arc_backup_age_seconds` Prometheus metric is updated by `BackupMonitor` in `src/services/backupMonitor.ts`. If the metric is not updated after a successful CronJob run, the monitor may not be reading the `latest.json` manifest.
**Fix:** Verify `backupMonitor.ts` is running in the API pod and polling `S3_BACKUP_BUCKET/backups/arc-core/latest.json`. Confirm the CronJob writes the manifest — check that the `aws s3 cp manifest` step appears in the job logs.

---

**Problem:** DR test fails check 8 (< 50 migrations) on a fresh environment.
**Check:** A staging environment that was recently wiped and re-initialized may have fewer migrations if it was seeded with a reduced migration set.
**Fix:** The threshold of 50 is a minimum sanity check. For staging, the actual migration count will be the same as production (342+). If a fresh environment genuinely has fewer, there is a migration application issue — run `npm run migrate` and verify the count.

---

**Problem:** `db-restore.sh` cannot find the `.sha256` companion file.
**Check:** The script checks for `{backup_file%.gz}.sha256`. The checksum file is uploaded separately by `db-backup-s3.sh` — if S3 permissions block reading that key prefix, the download may silently fail.
**Fix:** The script treats missing checksum as a warning, not an error — restoration proceeds. Download the checksum file manually and verify: `sha256sum -c backup.db.sha256`.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Litestream** | Open-source WAL streaming replication tool; wraps the Node.js process and ships WAL segments to S3 in near real time |
| **RPO** | Recovery Point Objective; maximum acceptable data loss. Litestream ~10s, daily snapshot ~25h |
| **RTO** | Recovery Time Objective; maximum acceptable time to restore service. Both paths estimated 5–20 min |
| **WAL** | Write-Ahead Log; SQLite journal file where writes land before being checkpointed into the main database |
| **WAL segment** | A batch of WAL pages shipped by Litestream to S3; the unit of incremental replication |
| **S3 snapshot** | Full compressed database copy uploaded daily by `db-backup-s3.sh`; stored in `backups/arc-core/` |
| **`latest.json`** | S3 manifest updated on each successful backup; contains filename, s3_key, sha256, table count, timestamp |
| **`arc-db-backup` CronJob** | Kubernetes CronJob running daily at 03:00 UTC to produce a full S3 snapshot |
| **`arc-dr-test` CronJob** | Kubernetes CronJob running weekly Sunday at 04:00 UTC to validate the latest S3 snapshot |
| **`dr-test.sh`** | DR validation script; 10 checks against the S3 snapshot in a temp directory; never touches production |
| **Safety snapshot** | Pre-restore copy created by `db-restore.sh` at `$DB_PATH.pre-restore.<timestamp>` |
| **`db-restore.sh`** | Restore script: validates checksum + integrity, creates safety snapshot, replaces database, enables WAL mode |
| **`db-backup-s3.sh`** | S3 backup script: hot backup → verify → checksum → gzip → upload → manifest → retention cleanup |
| **`LITESTREAM_REPLICA_URL`** | Full S3 URL for Litestream WAL replication (`s3://bucket/path`) |
| **`BackupStale`** | Prometheus alert firing when `arc_backup_age_seconds > 90000` (25 hours); severity: critical |
| **`litestream restore`** | CLI command to reconstruct the database from S3 WAL segments; supports point-in-time via `-timestamp` |
