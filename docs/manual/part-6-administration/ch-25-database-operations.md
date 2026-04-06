---
chapter: 25
title: "Database Operations"
part: "6 — Administration"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 25 — Database Operations

**Part:** 6 — Administration | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC uses a single SQLite database (`db/arc.sqlite`) in WAL (Write-Ahead Logging) mode, managed by `better-sqlite3`. Migrations are numbered SQL files in `db/migrations/`, tracked in a `schema_migrations` table and applied atomically on API startup by `src/db/migrate.ts`. The migration runner is also called directly via `npm run migrate` for manual operations.

Three backup layers protect the data:

1. **Litestream** — Continuous WAL streaming to S3 every 10 seconds (RPO ~10s). Runs as a wrapper process around the API pod in Kubernetes (see Chapter 24).
2. **Daily S3 snapshots** — `scripts/db-backup-s3.sh` runs via Kubernetes CronJob at 03:00 UTC, uploading a compressed, checksummed full backup. Retention: 30 days.
3. **Local backup script** — `scripts/db-backup.sh` for on-demand copies during maintenance windows.

Production performance is maintained by `DBMaintenanceWorker` (`src/jobs/dbMaintenance.ts`): PRAGMA tuning on startup, hourly WAL checkpoint, daily ANALYZE.

---

## 2. Who Uses It

| Role | Activities |
|------|-----------|
| ARC administrator | Applies migrations, monitors WAL health, triggers manual backups, executes DR restores |
| On-call engineer | Diagnoses schema errors, reviews migration CI gate failures, restores from backup during incidents |
| Developer | Authors new migration files, runs `npm run migrate` locally, reviews destructive-operation approval entries |

Regular operators and portal users do not interact with the database layer directly.

---

## 3. Architecture

```
db/
  arc.sqlite             — Primary SQLite database (WAL mode)
  arc.sqlite-wal         — WAL file (active writes, auto-checkpointed hourly)
  arc.sqlite-shm         — Shared memory index for WAL
  migrations/
    001_init.sql                   — First migration (creates master_assets + audit_events)
    002_core_facts_tables.sql
    ...
    445_seed_admin_people.sql      — Latest migration (342 files total)
    destructive-operations-approvals.json  — Approval registry for DROP/TRUNCATE ops

src/db/
  migrate.ts             — Migration runner: reads db/migrations/, applies pending files,
                           tracks applied versions in schema_migrations table

src/jobs/
  dbMaintenance.ts       — DBMaintenanceWorker: PRAGMA tuning, hourly checkpoint, daily ANALYZE

scripts/
  db-backup.sh           — Local hot backup with checksum + retention cleanup
  db-backup-s3.sh        — Hot backup → gzip → S3 upload + manifest + retention
  db-restore.sh          — Restore from .db or .db.gz backup with safety snapshot
  gate-migration-numbering.mjs         — CI gate: validates NNN_ format, no gaps, no duplicates (blocking)
  gate-migration-safety.mjs            — CI gate: scans for DROP/DELETE/TRUNCATE ops (advisory, exit 0)
  gate-migration-safety-approvals.mjs  — CI gate: validates destructive-operations-approvals.json (blocking)

infra/k8s/base/
  backup-cronjob.yaml    — arc-db-backup CronJob (daily 03:00 UTC) + arc-dr-test CronJob (weekly 04:00 UTC Sun)
```

**Migration tracking:**

The `schema_migrations` table records applied files:

```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,    -- Filename, e.g. "045_developer_portal.sql"
  applied_at TEXT NOT NULL     -- ISO 8601 timestamp
);
```

The runner reads `db/migrations/*.sql`, sorts alphabetically (which is numeric order due to the `NNN_` prefix), skips already-applied versions, and runs each pending migration inside a transaction. If any step throws, the transaction rolls back and the runner halts with a non-zero exit code.

**PRAGMA tuning (applied on startup):**

| PRAGMA | Value | Reason |
|--------|-------|--------|
| `journal_mode` | `WAL` | Better concurrency; readers don't block writers |
| `synchronous` | `NORMAL` | Fsync on checkpoint only, not every commit — safe with WAL, faster |
| `cache_size` | `-65536` (64 MB) | Large page cache reduces disk reads |
| `mmap_size` | `268435456` (256 MB) | Memory-mapped I/O for faster sequential reads |
| `temp_store` | `MEMORY` | Temporary tables and indexes kept in memory |
| `foreign_keys` | `ON` | Enabled after all migrations complete |

---

## 4. Interface Walkthrough

### Migration Runner (`src/db/migrate.ts`)

Invoked automatically on API startup and directly via `npm run migrate`.

**What it does:**
1. Opens `db/arc.sqlite` (or `:memory:` in test, or `DB_PATH` / `DATABASE_PATH` from env)
2. Enables WAL mode and disables FK checks (table rebuilds require FK off during migration)
3. Creates `schema_migrations` if it doesn't exist
4. Reconciles any renamed migration files via the `RENAMED_MIGRATIONS` map
5. For each `.sql` file in `db/migrations/` (sorted): skips if already applied, otherwise runs in a transaction and inserts into `schema_migrations`
6. Re-enables FK enforcement after all migrations complete

**Output:**
```
Running migration: 446_example.sql
✓ Migration applied: 446_example.sql
Applied 1 migration(s)
```

### DBMaintenanceWorker (`src/jobs/dbMaintenance.ts`)

Registered at server startup. Runs background timers — no CLI interface.

**On startup:** Calls `tunePragmas()` immediately (see PRAGMA table above).

**Every 60 minutes:** Calls `PRAGMA wal_checkpoint(PASSIVE)` — checkpoints as many WAL pages as possible without blocking readers. Reports `wal_pages` and `pages_checkpointed` to the structured logger.

**Every 24 hours:** Runs `ANALYZE` — updates SQLite's internal query planner statistics for all tables.

Stats accessible via `worker.getStats()`:
```json
{
  "running": true,
  "checkpoint_interval_ms": 3600000,
  "analyze_interval_ms": 86400000,
  "checkpoints_run": 14,
  "analyzes_run": 1
}
```

### Migration CI Gates

Three scripts in `scripts/` run in CI on every pull request that touches `db/migrations/`:

**`gate-migration-numbering.mjs` (blocking — exits 1 on failure):**
- All files must match `/^(\d{3})_/`
- No two files may share the same 3-digit prefix
- Numbers must be sequential with no gaps starting from the lowest present

**`gate-migration-safety.mjs` (advisory — always exits 0):**
- Scans all `.sql` files for: `DROP TABLE`, `DROP INDEX`, `DROP TRIGGER`, `DROP VIEW`, `DELETE FROM` (without WHERE), `TRUNCATE TABLE`
- Prints a report to stdout for reviewers. Does not block the build.

**`gate-migration-safety-approvals.mjs` (blocking — exits 1 on failure):**
- Reads `db/migrations/destructive-operations-approvals.json`
- Every destructive operation found by the safety scanner must have a matching entry in the approvals registry
- Each approval entry requires: `file`, `label`, `count`, `approved_by`, `approved_on` (YYYY-MM-DD), `rationale`
- Stale entries (no longer present in current scans) also fail the gate

### Backup Scripts

**`scripts/db-backup.sh` — Local hot backup:**
```bash
./scripts/db-backup.sh                    # Timestamped file in ./backups/
./scripts/db-backup.sh /path/to/out.db    # Specific output path
DB_PATH=/data/arc.db ./scripts/db-backup.sh
```
Steps: integrity check → `.backup` hot copy → verify copy → SHA-256 checksum → optional gzip → retention cleanup (keep last 30).

**`scripts/db-backup-s3.sh` — S3 upload:**
```bash
S3_BACKUP_BUCKET=arc-backups ./scripts/db-backup-s3.sh
```
Steps: integrity check → `.backup` → verify → SHA-256 → gzip → `aws s3 cp` upload → `latest.json` manifest → retention cleanup (30-day prefix scan).

**`scripts/db-restore.sh` — Restore from backup:**
```bash
./scripts/db-restore.sh backups/arc-core_20260405_030000.db.gz
./scripts/db-restore.sh backups/arc-core_20260405_030000.db --yes
```
Steps: decompress if `.gz` → verify SHA-256 checksum (if `.sha256` exists) → integrity check → prompt confirmation → safety snapshot of current db → copy to target → verify restored db → enable WAL mode.

---

## 5. Key Workflows

### Workflow 1 — Applying Pending Migrations

Runs automatically on API startup. To run manually:

```bash
npm run migrate
```

To verify what is already applied:
```bash
sqlite3 db/arc.sqlite "SELECT version, applied_at FROM schema_migrations ORDER BY applied_at DESC LIMIT 10;"
```

### Workflow 2 — Adding a New Migration

1. Identify the next migration number:
   ```bash
   ls db/migrations/*.sql | sort | tail -1
   # e.g. 445_seed_admin_people.sql → next is 446
   ```

2. Create the migration file:
   ```bash
   # File: db/migrations/446_your_feature.sql
   ```

3. Write the SQL. If it contains any destructive operations (DROP TABLE, DELETE FROM without WHERE), add an entry to `db/migrations/destructive-operations-approvals.json` before committing.

4. Run the numbering gate locally:
   ```bash
   node scripts/gate-migration-numbering.mjs
   ```

5. Run the safety gate to check for destructive ops:
   ```bash
   node scripts/gate-migration-safety.mjs
   ```

6. If destructive ops were found, run the approvals gate:
   ```bash
   node scripts/gate-migration-safety-approvals.mjs
   ```

7. Apply the migration locally:
   ```bash
   npm run migrate
   ```

### Workflow 3 — Approving a Destructive Migration

When `gate-migration-safety.mjs` reports a destructive operation that needs to ship:

1. Open `db/migrations/destructive-operations-approvals.json`.
2. Add an entry to the `approvals` array:
   ```json
   {
     "file": "446_cleanup_old_tokens.sql",
     "label": "DROP TABLE",
     "count": 1,
     "approved_by": "marshall@arc.io",
     "approved_on": "2026-04-05",
     "rationale": "Removing deprecated token_cache table — replaced by token_store in migration 440"
   }
   ```
3. Run `node scripts/gate-migration-safety-approvals.mjs` to confirm the gate passes.
4. Commit both the migration and the updated approvals file together.

### Workflow 4 — Taking a Manual Backup

On-demand backup before a risky operation:

```bash
# Local backup
./scripts/db-backup.sh

# To a specific path
./scripts/db-backup.sh /tmp/arc-pre-migration.db

# S3 backup (requires AWS credentials in env)
S3_BACKUP_BUCKET=arc-backups ./scripts/db-backup-s3.sh
```

The backup verifies integrity before and after creation. Output includes the SHA-256 checksum and table count.

### Workflow 5 — Restoring the Database

**Stop the API pod first** — the restore script warns and creates a safety snapshot, but the database must not be open for writing during restore.

```bash
# In Kubernetes: scale down API
kubectl scale statefulset arc-api --replicas=0 -n arc-platform

# Restore (prompts for confirmation)
DB_PATH=/app/data/arc-core.db ./scripts/db-restore.sh backups/arc-core_20260405_030000.db.gz

# Scale back up
kubectl scale statefulset arc-api --replicas=1 -n arc-platform
```

The script creates a `.pre-restore.<timestamp>` safety backup before overwriting, so the original database is recoverable if the restore fails.

### Workflow 6 — Restoring from Litestream (WAL Streaming)

For point-in-time recovery from Litestream's S3 replica (RPO ~10s):

```bash
# Download and install litestream binary first
litestream restore \
  -o /app/data/arc-core.db \
  s3://arc-backups/db/arc-core/production

# Apply any pending migrations after restore
npm run migrate
```

See Chapter 28 — Backup & Recovery for the full DR runbook.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `DB_PATH` | Env var | `db/arc.sqlite` | Database file path; `:memory:` in test |
| `DATABASE_PATH` | Env var | (same as above) | Alternate env var name for DB path |
| `BACKUP_DIR` | `db-backup.sh` env | `./backups` | Local backup output directory |
| `BACKUP_RETENTION` | `db-backup.sh` env | `30` | Number of local backups to keep |
| `BACKUP_COMPRESS` | `db-backup.sh` / `db-backup-s3.sh` env | `true` | gzip compress backups |
| `S3_BACKUP_BUCKET` | `db-backup-s3.sh` env | (required) | Target S3 bucket for snapshot uploads |
| `S3_BACKUP_PREFIX` | `db-backup-s3.sh` env | `backups/arc-core` | S3 key prefix |
| `S3_BACKUP_ENDPOINT` | `db-backup-s3.sh` env | (empty) | Custom S3 endpoint for R2/MinIO |
| `S3_BACKUP_REGION` | `db-backup-s3.sh` env | `us-east-1` | AWS region |
| `S3_BACKUP_RETENTION_DAYS` | CronJob env / script | `30` | Days to keep S3 snapshots |
| `checkpointIntervalMs` | `dbMaintenance.ts` config | `3_600_000` (1h) | WAL checkpoint frequency |
| `analyzeIntervalMs` | `dbMaintenance.ts` config | `86_400_000` (24h) | ANALYZE frequency |
| `cacheSizeMB` | `dbMaintenance.ts` config | `64` | SQLite page cache size |

**CronJob schedules:**

| Job | Schedule | Purpose |
|-----|----------|---------|
| `arc-db-backup` | `0 3 * * *` (daily 03:00 UTC) | Full snapshot → S3 |
| `arc-dr-test` | `0 4 * * 0` (Sunday 04:00 UTC) | Restore latest backup to `/tmp`, verify integrity |

Both jobs have `concurrencyPolicy: Forbid`, `activeDeadlineSeconds: 1800` (30 min timeout), and `backoffLimit: 2` / `1` respectively.

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `✗ Migration failed: NNN_file.sql` | SQL error in the migration (constraint, syntax, missing table) | Read the error detail; check the migration SQL; fix the file and re-run `npm run migrate` |
| `GATE FAIL: migration-safety-approvals — missing approval for ...` | A destructive op in a migration file has no approval entry | Add the entry to `destructive-operations-approvals.json` (see Workflow 3) |
| `✗ Migration numbering violations found` | Gap in migration numbers, duplicate prefix, or non-NNN_ filename | Rename the offending file to the next sequential number; never renumber existing applied migrations |
| `Database not found: $DB_PATH` | Backup script can't find the database | Verify `DB_PATH` env var; in K8s confirm the PVC is mounted at `/app/data` |
| `S3_BACKUP_BUCKET is not set` | S3 backup script missing required env var | Set `S3_BACKUP_BUCKET` in the CronJob ConfigMap or when running manually |
| `Backup verification failed: ...` | `PRAGMA integrity_check` failed on the backup copy | The source database may be corrupt; run `integrity_check` on the source and investigate |
| `Checksum mismatch!` | SHA-256 of backup file doesn't match `.sha256` companion file | Backup file is corrupt or modified in transit; do not restore; use an earlier backup |
| `WAL checkpoint failed` | `DBMaintenanceWorker.checkpoint()` threw an exception | Check structured logs for the error message; usually a file system permission issue |

---

## 8. Troubleshooting

**Problem:** API starts but no new migrations are applied after adding a migration file.
**Check:** Run `sqlite3 db/arc.sqlite "SELECT * FROM schema_migrations ORDER BY applied_at DESC LIMIT 5;"`. If the new migration is listed, it was already applied. If not, check that the file ends in `.sql` and has the correct 3-digit prefix.
**Fix:** If the file was accidentally applied with an incorrect name, update the `schema_migrations` row: `UPDATE schema_migrations SET version = 'correct_name.sql' WHERE version = 'wrong_name.sql';`. If the migration was never applied, run `npm run migrate` and watch for errors.

---

**Problem:** Migration gate fails in CI with "Gap in numbering."
**Check:** Someone added a migration with a number that skips a value (e.g., 447 was added but 446 doesn't exist yet).
**Fix:** Renumber the new file to fill the gap. If the PR is not yet merged, rename freely. If the file is already on `main` and has been applied to any environment, use the `RENAMED_MIGRATIONS` map in `src/db/migrate.ts` to register the rename without re-running the migration.

---

**Problem:** WAL file (`arc.sqlite-wal`) is growing very large (hundreds of MB).
**Check:** The checkpoint timer runs hourly. If the API process restarted repeatedly without clean shutdown, the checkpoint may not have run. Check the structured logs for `WAL checkpoint complete` entries.
**Fix:** Run a manual checkpoint:
```bash
sqlite3 db/arc.sqlite "PRAGMA wal_checkpoint(FULL);"
```
A `FULL` checkpoint blocks until all readers disconnect and fully incorporates the WAL into the main database file. Use `PASSIVE` for non-blocking operation.

---

**Problem:** `db-restore.sh` completed but the API still shows old data.
**Check:** The restore script prints "Restart the API server to use the restored database." The Node.js process holds the database connection open.
**Fix:** Restart the API pod: `kubectl rollout restart statefulset arc-api -n arc-platform`

---

**Problem:** CronJob `arc-db-backup` shows as `Failed` in `kubectl get jobs`.
**Check:** `kubectl logs job/arc-db-backup-<id> -n arc-platform`. The most common causes: S3 credentials expired (check `arc-secrets`), database PVC not mounted (check volume mount), sqlite3 binary not in image.
**Fix:** Rotate S3 credentials in `arc-secrets` and re-trigger the job: `kubectl create job --from=cronjob/arc-db-backup arc-db-backup-manual -n arc-platform`.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **WAL mode** | Write-Ahead Logging: SQLite journal mode where writes go to a separate `.sqlite-wal` file before being checkpointed into the main database; enables concurrent reads during writes |
| **Checkpoint** | The operation that copies WAL pages back into the main database file; `PASSIVE` mode is non-blocking, `FULL` waits for all readers |
| **`schema_migrations`** | Tracking table recording which migration files have been applied (`version`, `applied_at`) |
| **Migration** | A numbered `.sql` file in `db/migrations/` that atomically modifies the database schema or seeds data |
| **`NNN_` prefix** | The required 3-digit numeric prefix for migration filenames (e.g., `001_`, `445_`); enforced by `gate-migration-numbering.mjs` |
| **Destructive operation** | SQL statement that removes data or schema: `DROP TABLE`, `DELETE FROM` (no WHERE), `TRUNCATE TABLE`; flagged by `gate-migration-safety.mjs` |
| **`destructive-operations-approvals.json`** | Approval registry in `db/migrations/`; each destructive op requires a signed-off entry before the approvals gate passes |
| **`DBMaintenanceWorker`** | Background job in `src/jobs/dbMaintenance.ts`; tunes PRAGMAs on startup and runs hourly checkpoint + daily ANALYZE |
| **ANALYZE** | SQLite command that updates internal statistics used by the query planner; run daily to keep query performance consistent as data grows |
| **`db-backup.sh`** | Local hot backup script using SQLite's `.backup` command; produces a verified, checksummed, optionally compressed `.db` file |
| **`db-backup-s3.sh`** | S3 snapshot script; extends `db-backup.sh` with upload, manifest, and S3 retention cleanup |
| **`db-restore.sh`** | Restore script that validates the backup's checksum, creates a safety snapshot of the current database, then replaces it |
| **`arc-db-backup` CronJob** | Kubernetes CronJob that runs `db-backup-s3.sh` daily at 03:00 UTC |
| **`arc-dr-test` CronJob** | Kubernetes CronJob that runs `dr-test.sh` weekly on Sunday at 04:00 UTC to verify latest backup is restorable |
| **Litestream** | The WAL streaming replication tool that runs alongside the API pod and continuously ships WAL segments to S3 (RPO ~10s) |
| **Hot backup** | A backup taken while the database is live and being written to; SQLite's `.backup` command handles this safely in WAL mode |
| **Safety snapshot** | A pre-restore copy created by `db-restore.sh` at `$DB_PATH.pre-restore.<timestamp>`; used to roll back if the restore fails |
| **`RENAMED_MIGRATIONS`** | Map in `src/db/migrate.ts` that translates old migration filenames to new names after renumbering, preventing re-application |
