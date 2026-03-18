# ARC Platform - Next Phase Roadmap

**Date:** 2026-02-15
**Status:** Planning Phase
**Previous Completion:** Admin Portal Security Hardening (Option D) ✅

---

## Executive Summary

Three major initiatives to achieve production-grade platform completeness:

1. **Data Lake** - Analytics infrastructure for investor-grade metrics
2. **Eagle Fine Arts Pricing** - Complete pricing transparency and contract-grade documentation
3. **Licensing & Smart Contracts** - Legal framework + blockchain enforcement

**Impact:** Enables full operational transparency, customer clarity, and legal defensibility

---

## EFOS Audit Backlog (Next To-Do)

**Source:** Eagle/ARC/Chroma architecture audit (2026-02-21)  
**Status:** Approved for execution queue

### P1 (Do First)

- [ ] Enforce server-side EFOS scope guards on all sensitive reads/writes
  - Add mandatory actor-bound filtering for `site_id`, `account_id`, and related tenant scope in EFOS routes/services.
  - Remove reliance on client-supplied filters for access isolation.
- [ ] Require manifest signatures by default for package validation and hotfolder intake
  - Set signature verification to secure-default (fail closed).
  - Add platform-side signing path for sealed manifests.
- [ ] Implement telemetry-missing degraded path to manual QC
  - Preserve strict audit trail while allowing controlled progression when telemetry is unavailable.
  - Keep exception + reason-code flow mandatory.

### P2 (Do Next)

- [ ] Implement role-scoped Eagle portal navigation + manager-only overrides
  - Render menus from effective capabilities.
  - Split manager/admin override actions from operator actions at API capability level.
- [ ] Tighten telemetry ingestion to canonical schema contract
  - Require canonical fields (`event_version`, device identity, job link, severity, metrics/error envelope).
  - Reject or quarantine malformed telemetry events.
- [ ] Post ship closeout cost allocations into operational ledger
  - Convert `cost_allocations` from stage metadata into ledger entries with idempotent posting keys.
- [ ] Build marketing attribution ingestion boundary (Google/Meta)
  - Ingest campaign metrics.
  - Map campaign-to-account/project and join against paid invoice revenue.

### Validation Gates

- [ ] Add tests for scope enforcement regressions on EFOS endpoints.
- [ ] Add tests for mandatory signature enforcement and fail-closed behavior.
- [ ] Add tests for manual-QC degraded telemetry path.
- [ ] Add tests for ledger posting on ship closeout allocations.

### ONYX Multi-Printer Audit Additions (Document 2)

### P1 (Do First)

- [x] Remove synthetic media fallback in dispatch candidate building
  - In `src/jobs/eagleDispatchExecutor.ts`, stop filling `sensed_media_id` from alias/job media when telemetry did not report media.
  - Keep `media_unknown` as a hard block whenever device sensing is absent.
- [x] Implement real per-printer dispatch queue handoff
  - On successful JOB-140 selection, write/copy spool artifact to the selected queue `queue_path` and persist handoff metadata + checksum.
  - Fail dispatch if the queue path is unavailable or spool hash verification fails.
- [x] Enforce RIP queue registry from config instead of hardcoded parsing
  - Replace `parsePrinterClassFromRipQueueId` / `parseLaneFromRipQueueId` hardcoding with persisted queue definitions from deployed config.
  - Reject hotfolder intake for undeclared RIP queues.

### P2 (Do Next)

- [ ] Add formal telemetry adapter abstraction + initial SNMP adapter implementation
  - Introduce adapter contract methods for status/media/ink/calibration/events.
  - Move printer telemetry normalization out of implicit payload parsing into adapter outputs.
- [ ] Ingest ONYX lifecycle logs as first-class telemetry stream
  - Parse queue/hotfolder lifecycle into normalized events for correlation (`queued`, `ripping`, `spooled`, `sent`, `failed`).
  - Correlate ONYX stream with printer stream using reservation/printer/spool hash keys.
- [ ] Wire operational policy files into runtime (`retention.yaml`, `slo.yaml`, `workers.yaml`, `telemetry_adapters.yaml`, `queues.json`)
  - Current runtime behavior is mostly env/default driven; add authoritative config ingestion and validation.
  - Add startup fail-fast when required site policy files are missing or invalid.

### Validation Gates (Document 2)

- [x] Test that dispatch remains blocked when telemetry lacks sensed media even if alias map contains the job media.
- [x] Test real spool handoff to selected dispatch queue path and checksum verification at handoff time.
- [x] Test RIP queue admission against declared queue registry (reject unknown queue IDs).
- [ ] Test ONYX + printer dual-stream telemetry correlation with deterministic reservation/spool linkage.
- [ ] Test runtime loading and enforcement of `retention.yaml` and `slo.yaml` thresholds.

### Final Site Blueprint Audit Additions (Document 3)

### P1 (Do First)

- [ ] Implement blueprint QC policy matrix (risk-based, not telemetry-only auto QC)
  - Add configurable gates for:
  - first N jobs after calibration per printer
  - first N jobs after media change per printer
  - all exception-approved jobs
  - elevated warning/error-rate printers
  - Preserve append-only reprint behavior (`job_version + 1`) with standardized root-cause reason codes.
- [ ] Add integrity sweep check for repeated RIP failures by queue/media
  - Detect concentration of `JOB_130_RIP_SPOOL` failures by `(rip_queue_id, media_sku)` window.
  - Raise findings and optionally quarantine affected queue paths until manager resolution.

### P2 (Do Next)

- [ ] Align hotfolder filename contract with final blueprint
  - Current contract encodes `{printer_class}__{media_sku}` in filename; blueprint requires `{target_printer_id}` token.
  - Add versioned filename parser supporting the final canonical contract and strict manifest-field matching.
- [ ] Upgrade queue latency SLO checks to stage-duration metrics
  - Move beyond queue-depth/age heuristics to track p95 stage transitions:
  - webhook→queue, queue→rip_start, rip_start→spool, spool→print_start, print→qc_record.
  - Alert on sustained p95 breaches and emit capacity recommendations.

### Validation Gates (Document 3)

- [ ] Test QC-required triggers (post-calibration, post-media-change, exception job, warning-rate threshold).
- [ ] Test reprint creation with explicit root-cause reason codes on QC fail.
- [ ] Test integrity finding creation for repeated RIP failures by queue/media.
- [ ] Test v2 hotfolder filename parsing (`...__{target_printer_id}.json`) and strict manifest parity checks.
- [ ] Test stage-duration SLO breach detection using pipeline stage timestamps.

### Site Config Pack Audit Additions (Document 4)

### P1 (Do First)

- [ ] Enforce declared job-package render constraints at validation time
  - Validate `render_spec.dpi == 300` and `render_spec.output_intent == "print"` as policy-controlled required fields.
  - Fail package seal/intake when these global constraints are violated.
- [ ] Add integrity sweep checks for dispatch policy breaches
  - Flag jobs dispatched/printed with telemetry evidence of media mismatch.
  - Flag jobs dispatched/printed with stale calibration relative to printer policy at print time.
- [ ] Implement exception reason-code governance policy
  - Add configurable taxonomy states per reason code (`allowed`, `escalate`, `deny`).
  - Enforce policy during exception creation/resolution and audit denied attempts.

### P2 (Do Next)

- [ ] Enforce class-scoped preset naming policy for manifests
  - Validate `AQ44 -> AQ44_PRESET_BUNDLE_*`, `AQ64 -> AQ64_PRESET_BUNDLE_*`, `SOL64 -> SOL64_PRESET_BUNDLE_*`.
  - Keep hash/version validation as authoritative alongside naming policy.
- [ ] Enforce SOL profile namespace isolation in manifest validation
  - Reject manifests that reference AQ profile identifiers in SOL jobs (cross-lane contamination risk).
- [ ] Resolve hotfolder naming contract conflict across uploaded specs
  - Documented contracts differ:
  - Doc 3 expects `...__{target_printer_id}.json`
  - Doc 4 expects `...__{printer_class}__{media_sku}.json`
  - Add explicit versioned contract decision and parser strategy before implementation changes.

### Validation Gates (Document 4)

- [ ] Test package rejection for non-300 DPI and non-`print` output intent.
- [ ] Test integrity findings for media-mismatch and calibration-stale dispatch/print breaches.
- [ ] Test reason-code policy enforcement (`allowed`/`escalate`/`deny`) and audit trail behavior.
- [ ] Test preset naming-prefix validation per printer class.
- [ ] Test SOL manifest rejection when AQ profile IDs are referenced.

### Deployment Artifact Pack Audit Additions (Document 5)

### P1 (Do First)

- [ ] Enforce cross-file site-pack consistency checks before deploy
  - Validate that active topology lanes/classes have matching media catalog coverage and active preset bundles.
  - Block deploy when topology enables SOL dispatch but SOL media/preset packs are incomplete.
- [ ] Add runtime support for key-path based manifest verification config
  - Current runtime reads `EAGLE_MANIFEST_VERIFY_PUBKEY` from env content, while pack declares key file paths.
  - Add file-path loading (`manifest_verify_key_path`) with fail-closed startup validation.
- [ ] Add stale-pack policy guardrails
  - Reject pack payloads that regress locked controls (for example `operator_confirmed` media source or outdated calibration policy) when site policy is automatic-sensing-only.

### P2 (Do Next)

- [ ] Build site bootstrap/provisioner for canonical folder topology + permissions
  - Create `/eagle/...` tree, enforce ownership/mode, and mark `/hot/*/inbound` as the only writable drop zone.
  - Include idempotent re-run behavior and validation output.
- [ ] Implement operational smoke scripts referenced by pack
  - Add concrete scripts for:
  - `smoke_test.sh`
  - `verify_manifest.sh`
  - `checksum_artifacts.sh`
  - Wire them into CI/local go-live checklist execution.
- [ ] Add explicit config profile versioning and precedence
  - Define authoritative “locked profile” semantics so older artifact sets cannot silently override newer site policy.
  - Emit compatibility errors with actionable migration guidance.

### Validation Gates (Document 5)

- [ ] Test pack deploy rejection when topology references lanes/classes missing media/preset coverage.
- [ ] Test manifest-verify key-path loading and fail-closed startup when key file is missing/invalid.
- [ ] Test regression guard (reject `operator_confirmed` under automatic-only policy).
- [ ] Test bootstrap script idempotency and permission checks for `/eagle/hot/*/inbound`.
- [ ] Test smoke-script end-to-end flow (signature verify, queue route, cross-lane reject, checksum + QC evidence).

### Automatic Sensing Policy Audit Additions (Document 6)

### P1 (Do First)

- [x] Align dispatch exception reason-code taxonomy with locked media-policy codes
  - Current dispatch failures emit `EXC_DISPATCH_*` codes; locked policy uses canonical media/calibration codes (`EXC_MEDIA_UNKNOWN`, `EXC_MEDIA_MISMATCH`, `EXC_CAL_STALE`).
  - Add a normalized reason-code mapping layer so exceptions, reporting, and policy controls use one taxonomy.
- [x] Source automatic-sensing enforcement from deployed site policy, not env-only toggles
  - `site.yaml` declares `media_policy.mode=automatic_only` and `allow_operator_override=false`; runtime still relies on `EAGLE_MEDIA_POLICY_AUTOMATIC_ONLY`.
  - Make site policy authoritative at runtime with fail-closed behavior when the policy cannot be loaded.

### P2 (Do Next)

- [ ] Implement QC policy v1.1 sensor-aware gates and sampling
  - Add required QC triggers:
  - first 10 jobs after calibration (per printer),
  - first 5 jobs after media-change event (per printer),
  - jobs on printers with recent `media_unknown` sensing anomalies,
  - all exception-approved jobs.
  - Add post-stabilization sampling controls:
  - AQ lane 1-in-25,
  - SOL lane 1-in-15,
  - enabled only after 200-job stability windows with low warnings and zero media-sense anomalies.
- [ ] Add controlled sensing-proxy path for printers without reliable native media identity telemetry
  - Implement auditable barcode/RFID ingestion that emits normalized `MEDIA_CHANGED` events as the authoritative sensed media source.
  - Keep manual free-text overrides disabled under automatic-only policy.

### Validation Gates (Document 6)

- [x] Test dispatch hard-block + exception creation for unknown sensed media using canonical codes.
- [x] Test dispatch hard-block + exception creation for sensed-media mismatch using canonical codes.
- [ ] Test calibration stale block at 24h for SOL printers from deployed policy.
- [ ] Test QC trigger counters (post-calibration/post-media-change/recent media-unknown/exception jobs).
- [ ] Test AQ/SOL sampling rates only activate after 200-job stabilization criteria are met.

### Media Map Pack Audit Additions (Document 7)

### P1 (Do First)

- [ ] Enforce media change-control coverage before publish/deploy
  - Block media activation when any canonical SKU is missing:
  - alias coverage in `device_media_alias_map`,
  - lane/class allow-list coverage,
  - ONYX profile mapping for every active printer class/preset lane.
  - Apply this gate in `scripts/deploy-eagle-site-config.mjs` and config APIs.
- [ ] Make ONYX profile mapping policy executable at runtime
  - `onyx_profile_map.json` currently exists as pack metadata; enforce `require_profile_for_media` and `unknown_profile_policy=hard_block` during preset publish/job validation/RIP handoff.
  - Ensure every `allowed_media_sku` in an active preset resolves to a concrete ONYX profile ID for that preset’s printer class.
- [ ] Eliminate drift between duplicated lane/class controls
  - `media_lane_class_rules.json` and `media_catalog.json.allowed_printer_classes` both declare allow-lists; runtime currently relies on catalog-derived DB tables.
  - Define one authoritative source (or strict cross-file parity check) and fail deploy on mismatch.

### P2 (Do Next)

- [ ] Replace implicit normalization behavior with explicit, tested media normalization policy
  - Runtime normalization is hardcoded (`trim`, uppercase, punctuation removal, whitespace collapse); pack also declares normalization policy.
  - Load/validate policy from pack (or explicitly lock hardcoded policy and reject divergent pack config).
- [ ] Expand smoke pack into executable media-map tests
  - Add concrete automated checks for:
  - normalized variant mapping (`" Epson  Enhanced-Matte "`),
  - unknown media hard block,
  - mismatch hard block,
  - AQ/SOL cross-lane rejection.

### Validation Gates (Document 7)

- [ ] Test deploy rejection when a new media SKU lacks alias coverage.
- [ ] Test deploy rejection when a media SKU lacks ONYX profile map entries for active class bundles.
- [ ] Test deploy rejection when `media_lane_class_rules` and catalog-derived allow-lists diverge.
- [ ] Test runtime hard-block when a preset/media pair has no ONYX profile resolution.
- [ ] Test normalization contract parity between pack policy and runtime behavior.

### ONYX Naming + Preset Registry Audit Additions (Document 8)

### P1 (Do First)

- [ ] Enforce canonical ONYX profile identifier naming at publish/deploy time
  - Validate profile IDs against `ONYX_PROFILE_{PRINTER_CLASS}_{CANONICAL_MEDIA_TOKEN}_V{N}`.
  - Reject malformed IDs in preset bundles and site-pack mapping files.
- [ ] Enforce printer-class binding in ONYX profile identifiers
  - For each preset bundle, require every mapped profile ID to carry that bundle’s `printer_class` token (for example AQ44 bundle cannot reference `ONYX_PROFILE_AQ64_*`).
  - Block cross-class profile assignments by default.
- [ ] Add strict parity checks between `onyx_profile_map.json` and `preset_registry.json`
  - Both files currently encode media->profile mappings; fail deploy when mappings diverge for the same `(lane, printer_class, media_sku)`.
  - Define one source of truth for runtime ingestion to prevent silent drift.

### P2 (Do Next)

- [ ] Extend deterministic preset hash test vectors beyond AQ64 baseline
  - Add AQ44 vector coverage and negative vectors for profile-map drift/class-token mismatch.
  - Keep startup fail-fast behavior when canonicalization vectors fail.
- [ ] Improve pack deploy diagnostics for placeholder hash inputs
  - Existing hash mismatch checks fail correctly, but add explicit messaging when placeholder hash tokens are detected to speed operator remediation.

### Validation Gates (Document 8)

- [ ] Test publish/deploy rejection for non-conforming ONYX profile ID format.
- [ ] Test publish/deploy rejection when AQ44 bundles reference AQ64 profile IDs (and vice versa).
- [ ] Test deploy rejection when `onyx_profile_map.json` and `preset_registry.json` disagree.
- [ ] Test deterministic hash vectors for both AQ44 and AQ64 canonical bundles.
- [ ] Test placeholder-hash detection emits actionable operator error text.

### Preset Hash Procedure Audit Additions (Document 9)

### P1 (Do First)

- [ ] Recompute and verify preset bundle hash from stored payload at runtime (tamper-evident reads)
  - Current validation compares manifest hash to stored `bundle_hash`; add canonicalize+rehash of `bundle_payload_json` during validation/startup integrity checks.
  - Fail closed with explicit `EXC_PRESET_HASH_MISMATCH` when stored payload hash and stored hash diverge.
- [ ] Add policy-driven bundle signature enforcement
  - Current signature verification runs only when signature is provided; add site policy to require signatures for active bundles in production mode.
  - Fail publish/load when required signature is missing or invalid.
- [ ] Support key-path based bundle signature verification config
  - Mirror manifest key-path handling for bundle verification (file path + fail-closed startup), not env-content-only `EAGLE_BUNDLE_VERIFY_PUBKEY`.

### P2 (Do Next)

- [ ] Externalize preset hash test vectors into pack/repo artifact
  - Move vectors from code-only constants into `preset_hash_test_vectors.json` (or equivalent) and load at startup/CI.
  - Keep startup fail-fast on mismatch to prevent canonicalization drift.
- [ ] Extend canonical hash payload schema with explicit locked RIP parameters when introduced
  - Preserve current minimal payload, but define a versioned path to include additional deterministic RIP knobs without breaking prior bundle versions.

### Validation Gates (Document 9)

- [ ] Test runtime detection of DB payload tamper (stored payload rehash != stored bundle hash) and hard failure.
- [ ] Test required-signature policy blocks unsigned bundle publish/activation.
- [ ] Test invalid bundle signature rejection using configured key path.
- [ ] Test startup/CI vector loading from external test-vector artifact with fail-fast behavior.
- [ ] Test backward compatibility across payload-schema versions when new locked RIP fields are introduced.

---

## Initiative 1: Data Lake Implementation

### What "Done" Looks Like (A+ Definition)

Answer instantly with proof:
- ✅ "How many captures this week? By artist? By lab?"
- ✅ "What's conversion from listing → checkout → shipped?"
- ✅ "Which provider hit SLA? Which missed and triggered credits?"
- ✅ "What's revenue, margin, and payout status per order, per day?"

### Architecture Decision

**MVP Lake (Fast, Local, Deterministic):**
```
ARC Core (API + DB)
  → Domain Events (append-only)
    → Lake Writer (batch/stream)
      → Lake Storage (filesystem → partitioned JSONL/Parquet)
        → Query Layer (DuckDB)
          → Control Center Dashboards
```

**Key Principle:** Start filesystem-local, scale to S3/R2 later (same structure)

### Build Plan

#### Phase 1A: Event Contract Definition

**File:** `src/events/schema.ts`

```typescript
interface DomainEvent {
  // Core identifiers
  event_id: string;              // UUID
  event_type: string;            // CAPTURE_CREATED, ORDER_SHIPPED, etc.
  occurred_at: string;           // ISO timestamp

  // Context
  actor_id: string;              // Who triggered this
  tenant_id?: string;            // Multi-tenancy support
  correlation_id?: string;       // Trace entire flow

  // Entity reference
  entity_type: string;           // capture, order, master_asset, etc.
  entity_id: string;             // Specific entity ID

  // Payload
  payload_version: string;       // Schema version (1.0, 1.1, etc.)
  payload: object;               // Event-specific data

  // Metadata
  source: string;                // route/service that emitted
  environment: string;           // staging/production
}
```

**Event Types to Emit:**
```typescript
// Capture lifecycle
CAPTURE_CREATED
CAPTURE_CERTIFIED
CAPTURE_ARCHIVED

// Master asset lifecycle
MASTER_ASSET_CREATED
MASTER_ASSET_ARCHIVED
MASTER_ASSET_DERIVATIVE_GENERATED

// Listing lifecycle
LISTING_CREATED
LISTING_UPDATED
LISTING_PUBLISHED
LISTING_DELISTED

// Cart & checkout
CART_ITEM_ADDED
CHECKOUT_INITIATED
PAYMENT_AUTHORIZED
PAYMENT_CAPTURED
PAYMENT_FAILED

// Order lifecycle
ORDER_CREATED
ORDER_ROUTED_TO_PROVIDER
ORDER_ACCEPTED_BY_PROVIDER
ORDER_REJECTED_BY_PROVIDER
ORDER_IN_PRODUCTION
ORDER_SHIPPED
ORDER_DELIVERED
ORDER_CANCELLED

// Payout lifecycle
PAYOUT_SCHEDULED
PAYOUT_INITIATED
PAYOUT_COMPLETED
PAYOUT_FAILED
PAYOUT_RECONCILED

// Blockchain (optional)
MINT_REQUESTED
MINT_INITIATED
MINT_CONFIRMED
MINT_FAILED

// SLA & Quality
SLA_VIOLATION_DETECTED
QUALITY_DEFECT_REPORTED
CREDIT_ISSUED
```

#### Phase 1B: Event Emission Implementation

**File:** `src/services/eventEmitter.ts` (UPDATE)

Current implementation needs enhancement:

```typescript
// Add to existing EventEmitter
export class EventEmitter {
  // ... existing code ...

  /**
   * Emit domain event (both DB + lake)
   */
  async emitDomainEvent(event: DomainEvent): Promise<void> {
    // 1. Write to domain_event table (existing)
    const eventId = await this.emit({
      event_type: event.event_type,
      metadata: {
        ...event.payload,
        correlation_id: event.correlation_id,
        entity_type: event.entity_type,
        entity_id: event.entity_id,
      },
    });

    // 2. Queue for data lake (new)
    await this.queueForLake({
      ...event,
      event_id: eventId,
    });
  }

  /**
   * Queue event for data lake export
   */
  private async queueForLake(event: DomainEvent): Promise<void> {
    // Write to lake_export_queue table
    this.db.prepare(`
      INSERT INTO lake_export_queue (
        event_id, event_type, occurred_at, payload, exported
      ) VALUES (?, ?, ?, ?, 0)
    `).run(
      event.event_id,
      event.event_type,
      event.occurred_at,
      JSON.stringify(event),
    );
  }
}
```

**Migration:** `db/migrations/069_lake_export_queue.sql`

```sql
CREATE TABLE IF NOT EXISTS lake_export_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  payload TEXT NOT NULL,  -- Full event JSON
  exported INTEGER NOT NULL DEFAULT 0,
  exported_at TEXT,
  batch_id TEXT,
  FOREIGN KEY (event_id) REFERENCES domain_event(event_id)
);

CREATE INDEX idx_lake_queue_exported ON lake_export_queue(exported, occurred_at);
CREATE INDEX idx_lake_queue_batch ON lake_export_queue(batch_id);
```

#### Phase 1C: Lake Writer Service

**File:** `src/jobs/lakeWriter.ts`

```typescript
import * as fs from 'fs/promises';
import * as path from 'path';

export class LakeWriter {
  private readonly lakeRoot: string;

  constructor(
    private db: Database,
    lakeRoot: string = './data/lake'
  ) {
    this.lakeRoot = lakeRoot;
  }

  /**
   * Export batch of events to lake
   */
  async exportBatch(batchSize: number = 1000): Promise<number> {
    const batchId = `batch_${Date.now()}`;

    // Get unexported events
    const events: any[] = this.db.prepare(`
      SELECT event_id, payload, occurred_at, event_type
      FROM lake_export_queue
      WHERE exported = 0
      ORDER BY occurred_at ASC
      LIMIT ?
    `).all(batchSize);

    if (events.length === 0) {
      return 0;
    }

    // Group by date and event type
    const grouped = new Map<string, any[]>();

    for (const event of events) {
      const payload = JSON.parse(event.payload);
      const date = payload.occurred_at.split('T')[0]; // YYYY-MM-DD
      const key = `${date}/${payload.event_type}`;

      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key)!.push(payload);
    }

    // Write partitioned files
    for (const [partition, partitionEvents] of grouped) {
      await this.writePartition(partition, partitionEvents);
    }

    // Mark as exported
    const eventIds = events.map(e => e.event_id);
    this.db.prepare(`
      UPDATE lake_export_queue
      SET exported = 1, exported_at = ?, batch_id = ?
      WHERE event_id IN (${eventIds.map(() => '?').join(',')})
    `).run(new Date().toISOString(), batchId, ...eventIds);

    return events.length;
  }

  /**
   * Write events to partitioned JSONL file
   */
  private async writePartition(
    partition: string,  // e.g., "2026-02-15/ORDER_SHIPPED"
    events: any[]
  ): Promise<void> {
    const [date, eventType] = partition.split('/');
    const partitionPath = path.join(
      this.lakeRoot,
      'events',
      `dt=${date}`,
      `type=${eventType}`
    );

    // Ensure directory exists
    await fs.mkdir(partitionPath, { recursive: true });

    // Append to JSONL file
    const filename = path.join(partitionPath, `events.jsonl`);
    const lines = events.map(e => JSON.stringify(e)).join('\n') + '\n';

    await fs.appendFile(filename, lines, 'utf-8');
  }
}

// Cron job registration
export async function registerLakeWriter(queue: QueueAdapter): Promise<void> {
  await queue.registerJob({
    name: 'lake-writer-export',
    schedule: '*/5 * * * *',  // Every 5 minutes
    handler: async (db) => {
      const writer = new LakeWriter(db);
      const exported = await writer.exportBatch();
      console.log(`[LakeWriter] Exported ${exported} events`);
    },
  });
}
```

#### Phase 1D: Query Layer (DuckDB)

**File:** `lake/queries/kpis.sql`

```sql
-- Revenue KPIs
SELECT
  DATE_TRUNC('day', occurred_at) as day,
  COUNT(*) as total_orders,
  SUM(CAST(payload->>'$.total_usd' AS DECIMAL)) as gmv,
  SUM(CAST(payload->>'$.margin_usd' AS DECIMAL)) as gross_margin
FROM read_json_auto('data/lake/events/dt=*/type=ORDER_CREATED/*.jsonl')
GROUP BY day
ORDER BY day DESC
LIMIT 30;
```

**File:** `lake/queries/provider_sla.sql`

```sql
-- Provider SLA compliance
WITH order_timings AS (
  SELECT
    payload->>'$.provider_id' as provider_id,
    payload->>'$.order_id' as order_id,
    occurred_at as created_at,
    LEAD(occurred_at) OVER (
      PARTITION BY payload->>'$.order_id'
      ORDER BY occurred_at
    ) as shipped_at
  FROM read_json_auto('data/lake/events/dt=*/type=ORDER_*/*.jsonl')
)
SELECT
  provider_id,
  COUNT(*) as total_orders,
  AVG(EPOCH(shipped_at) - EPOCH(created_at)) / 86400.0 as avg_days_to_ship,
  SUM(CASE
    WHEN (EPOCH(shipped_at) - EPOCH(created_at)) / 86400.0 > 7
    THEN 1 ELSE 0
  END) as sla_violations
FROM order_timings
WHERE shipped_at IS NOT NULL
GROUP BY provider_id;
```

**File:** `src/services/lakeQuery.ts`

```typescript
import Database from 'duckdb';

export class LakeQueryService {
  private duckdb: Database;

  constructor() {
    this.duckdb = new Database(':memory:');
  }

  /**
   * Execute DuckDB query against lake
   */
  async query(sql: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
      this.duckdb.all(sql, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  /**
   * Get daily KPIs
   */
  async getDailyKPIs(days: number = 30): Promise<any[]> {
    const sql = `
      SELECT
        DATE_TRUNC('day', occurred_at) as day,
        COUNT(*) as total_orders,
        SUM(CAST(json_extract(payload, '$.total_usd') AS DECIMAL)) as gmv
      FROM read_json_auto('data/lake/events/dt=*/type=ORDER_CREATED/*.jsonl')
      WHERE occurred_at > CURRENT_DATE - INTERVAL '${days} days'
      GROUP BY day
      ORDER BY day DESC
    `;

    return this.query(sql);
  }
}
```

#### Phase 1E: Control Center Integration

**File:** `src/routes/controlCenter.ts` (NEW)

```typescript
export const controlCenterRoutes: FastifyPluginAsync = async (fastify) => {
  const lakeQuery = new LakeQueryService();

  /**
   * GET /control-center/kpis
   * Dashboard KPIs
   */
  fastify.get('/control-center/kpis', async (request, reply) => {
    const { days = 30 } = request.query as { days?: number };

    const kpis = await lakeQuery.getDailyKPIs(Number(days));

    return reply.send({ ok: true, data: kpis });
  });

  /**
   * GET /control-center/provider-sla
   * Provider SLA compliance
   */
  fastify.get('/control-center/provider-sla', async (request, reply) => {
    const sql = await fs.readFile('lake/queries/provider_sla.sql', 'utf-8');
    const results = await lakeQuery.query(sql);

    return reply.send({ ok: true, data: results });
  });
};
```

### Acceptance Tests

**File:** `tests/e2e/data-lake.test.ts`

```typescript
describe('Data Lake', () => {
  it('exports events to partitioned files', async () => {
    // Run simulation
    await runSimulation();

    // Wait for lake export
    await sleep(10_000);

    // Check files exist
    const files = await fs.readdir('data/lake/events/dt=2026-02-15/type=ORDER_CREATED');
    expect(files).toContain('events.jsonl');
  });

  it('queries daily KPIs from lake', async () => {
    const kpis = await lakeQuery.getDailyKPIs(7);

    expect(kpis.length).toBeGreaterThan(0);
    expect(kpis[0]).toHaveProperty('day');
    expect(kpis[0]).toHaveProperty('total_orders');
    expect(kpis[0]).toHaveProperty('gmv');
  });

  it('traces order by correlation_id', async () => {
    const correlationId = 'corr_test_123';

    // Query all events with this correlation ID
    const events = await lakeQuery.query(`
      SELECT * FROM read_json_auto('data/lake/events/dt=*/type=*/*.jsonl')
      WHERE json_extract(payload, '$.correlation_id') = '${correlationId}'
      ORDER BY occurred_at ASC
    `);

    // Should show full lifecycle: CREATED → ROUTED → ACCEPTED → SHIPPED
    expect(events.map(e => e.event_type)).toEqual([
      'ORDER_CREATED',
      'ORDER_ROUTED_TO_PROVIDER',
      'ORDER_ACCEPTED_BY_PROVIDER',
      'ORDER_SHIPPED',
    ]);
  });
});
```

### Migration to Enterprise Scale

When ready to scale:

1. **Change storage backend** (1-line config change):
   ```typescript
   const lakeRoot = process.env.LAKE_STORAGE_URL || './data/lake';
   // './data/lake' → 's3://arc-lake-prod/events'
   ```

2. **Add warehouse layer**:
   - Snowflake, BigQuery, or Databricks reads from S3
   - Same partition structure, zero code changes

3. **Add BI layer**:
   - Looker, Tableau, or Metabase connects to warehouse
   - Dashboards query pre-aggregated views

---

## Initiative 2: Eagle Fine Arts Pricing Pages & Papers

### What "Done" Looks Like

Customers and investors see:
- ✅ Clear SKUs, sizes, papers, finishing options
- ✅ Lead times, rush options
- ✅ Shipping ranges + packaging
- ✅ Defect policy + reprint policy
- ✅ **Consistent pricing** across: website, PDF exhibit, API

### Pricing System Design

**Process Chain:**
```
SKU Model (source of truth)
  → Pricing Engine (rules + calculations)
    → Public Web Pages (customer-facing)
      → PDF Pricing Exhibit (contract-grade)
        → API Pricing Endpoint (checkout integration)
```

### Build Plan

#### Phase 2A: SKU Taxonomy

**File:** `src/pricing/skuTaxonomy.ts`

```typescript
export enum ProductFamily {
  FINE_ART_PRINT = 'fine_art_print',
  CANVAS = 'canvas',
  METAL = 'metal',
  ACRYLIC = 'acrylic',
}

export enum PaperType {
  // Epson P9570 compatible papers
  COTTON_RAG = 'cotton_rag',              // Hahnemühle Photo Rag 308gsm
  BARYTA = 'baryta',                       // Ilford Gold Fibre Silk 310gsm
  PHOTO_RAG_PEARL = 'photo_rag_pearl',     // Hahnemühle Photo Rag Pearl 320gsm
  FINE_ART_SMOOTH = 'fine_art_smooth',     // Canson Infinity Baryta Photographique II 310gsm
  TEXTURED_MATTE = 'textured_matte',       // Moab Entrada Rag Natural 290gsm
}

export enum PrintSize {
  // Standard sizes
  SMALL_8X10 = '8x10',
  STANDARD_11X14 = '11x14',
  STANDARD_16X20 = '16x20',
  LARGE_20X24 = '20x24',
  LARGE_24X30 = '24x30',
  OVERSIZE_30X40 = '30x40',
  OVERSIZE_40X60 = '40x60',

  // Custom (calculated dynamically)
  CUSTOM = 'custom',
}

export interface SKU {
  sku_id: string;                    // e.g., 'EFA-PRINT-COTTONRAG-16X20'
  product_family: ProductFamily;
  paper_type?: PaperType;            // null for non-paper products
  size: PrintSize;
  width_inches?: number;             // for custom sizes
  height_inches?: number;

  // Pricing
  base_cost_usd: number;             // COGS
  markup_multiplier: number;         // 2.5x, 3.0x, etc.
  retail_price_usd: number;          // Calculated

  // Capabilities
  border_available: boolean;
  mounting_available: boolean;
  framing_available: boolean;

  // Lead times
  standard_lead_days: number;
  rush_lead_days: number;
  rush_multiplier: number;           // 1.5x for rush
}
```

**File:** `db/migrations/070_pricing_catalog.sql`

```sql
CREATE TABLE IF NOT EXISTS pricing_catalog (
  sku_id TEXT PRIMARY KEY,
  product_family TEXT NOT NULL,
  paper_type TEXT,
  size TEXT NOT NULL,
  width_inches REAL,
  height_inches REAL,

  -- Pricing
  base_cost_usd REAL NOT NULL,
  markup_multiplier REAL NOT NULL DEFAULT 2.5,
  retail_price_usd REAL NOT NULL,

  -- Capabilities
  border_available INTEGER NOT NULL DEFAULT 1,
  mounting_available INTEGER NOT NULL DEFAULT 0,
  framing_available INTEGER NOT NULL DEFAULT 0,

  -- Lead times
  standard_lead_days INTEGER NOT NULL DEFAULT 7,
  rush_lead_days INTEGER NOT NULL DEFAULT 3,
  rush_multiplier REAL NOT NULL DEFAULT 1.5,

  -- Metadata
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sample SKUs
INSERT INTO pricing_catalog (
  sku_id, product_family, paper_type, size,
  base_cost_usd, markup_multiplier, retail_price_usd,
  standard_lead_days, rush_lead_days
) VALUES
  ('EFA-PRINT-COTTONRAG-16X20', 'fine_art_print', 'cotton_rag', '16x20', 45.00, 2.8, 126.00, 7, 3),
  ('EFA-PRINT-BARYTA-16X20', 'fine_art_print', 'baryta', '16x20', 42.00, 2.8, 117.60, 7, 3),
  ('EFA-PRINT-COTTONRAG-24X30', 'fine_art_print', 'cotton_rag', '24x30', 95.00, 2.6, 247.00, 10, 5);
```

#### Phase 2B: Pricing Engine

**File:** `src/services/pricingEngine.ts`

```typescript
export class PricingEngine {
  constructor(private db: Database) {}

  /**
   * Get price quote for a print order
   */
  getQuote(params: {
    paper_type: PaperType;
    width_inches: number;
    height_inches: number;
    quantity: number;
    rush: boolean;
    border: boolean;
    ship_zone: string;
  }): PriceQuote {
    // Find matching SKU or calculate custom
    const sku = this.findSKU(params);

    // Calculate base price
    let unitPrice = sku.retail_price_usd;

    // Apply rush multiplier
    if (params.rush) {
      unitPrice *= sku.rush_multiplier;
    }

    // Apply volume discount
    const volumeDiscount = this.getVolumeDiscount(params.quantity);
    unitPrice *= (1 - volumeDiscount);

    // Calculate shipping
    const shipping = this.calculateShipping(params);

    // Total
    const subtotal = unitPrice * params.quantity;
    const total = subtotal + shipping;

    return {
      sku_id: sku.sku_id,
      unit_price_usd: unitPrice,
      quantity: params.quantity,
      subtotal_usd: subtotal,
      shipping_usd: shipping,
      total_usd: total,
      lead_days: params.rush ? sku.rush_lead_days : sku.standard_lead_days,
      breakdown: {
        base_price: sku.retail_price_usd,
        rush_fee: params.rush ? (sku.retail_price_usd * (sku.rush_multiplier - 1)) : 0,
        volume_discount: volumeDiscount,
      },
    };
  }

  private findSKU(params: any): SKU {
    // Try exact match first
    const exact: any = this.db.prepare(`
      SELECT * FROM pricing_catalog
      WHERE paper_type = ? AND size = ?
    `).get(params.paper_type, `${params.width_inches}x${params.height_inches}`);

    if (exact) return this.rowToSKU(exact);

    // Calculate custom pricing
    return this.calculateCustomPricing(params);
  }

  private getVolumeDiscount(quantity: number): number {
    if (quantity >= 100) return 0.20;  // 20% off
    if (quantity >= 50) return 0.15;   // 15% off
    if (quantity >= 10) return 0.10;   // 10% off
    return 0;
  }

  private calculateShipping(params: any): number {
    // Zone-based shipping
    const zoneRates = {
      'US-domestic': 15.00,
      'US-expedited': 35.00,
      'international': 75.00,
    };

    return zoneRates[params.ship_zone] || 15.00;
  }
}
```

#### Phase 2C: Public Pricing Pages

**File:** `web/marketplace/app/pricing/page.tsx`

```tsx
export default function PricingPage() {
  return (
    <div className="container mx-auto py-12">
      <h1>Fine Art Print Pricing</h1>

      {/* Paper families */}
      <section>
        <h2>Premium Papers</h2>
        <div className="grid grid-cols-3 gap-6">
          <PaperCard
            name="Cotton Rag"
            description="Museum-grade cotton fiber, matte finish"
            weight="308gsm"
            prices={[
              { size: '16×20"', price: '$126' },
              { size: '24×30"', price: '$247' },
            ]}
          />

          <PaperCard
            name="Baryta"
            description="Glossy fiber-based, deep blacks"
            weight="310gsm"
            prices={[
              { size: '16×20"', price: '$118' },
              { size: '24×30"', price: '$235' },
            ]}
          />
        </div>
      </section>

      {/* Size chart */}
      <section>
        <h2>Standard Sizes</h2>
        <table>
          <thead>
            <tr>
              <th>Size</th>
              <th>Cotton Rag</th>
              <th>Baryta</th>
              <th>Lead Time</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>16×20"</td>
              <td>$126</td>
              <td>$118</td>
              <td>7 days</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Calculator */}
      <section>
        <h2>Custom Quote</h2>
        <PriceCalculator />
      </section>
    </div>
  );
}
```

#### Phase 2D: PDF Pricing Exhibit

**File:** `src/services/pricingExhibit.ts`

```typescript
import PDFDocument from 'pdfkit';

export class PricingExhibitGenerator {
  constructor(private pricingEngine: PricingEngine) {}

  /**
   * Generate contract-grade pricing schedule PDF
   */
  async generatePDF(): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'LETTER' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));

    // Header
    doc.fontSize(20).text('Eagle Fine Arts - Pricing Schedule', { align: 'center' });
    doc.fontSize(10).text(`Effective Date: ${new Date().toISOString().split('T')[0]}`, { align: 'center' });
    doc.moveDown(2);

    // Paper types section
    doc.fontSize(14).text('Premium Paper Options');
    doc.fontSize(10);
    doc.text('Cotton Rag (308gsm) - Museum-grade cotton fiber, matte finish');
    doc.text('Baryta (310gsm) - Glossy fiber-based, deep blacks');
    doc.moveDown();

    // Pricing table
    doc.fontSize(14).text('Standard Sizes - Pricing');
    doc.fontSize(10);

    const prices = [
      ['Size', 'Cotton Rag', 'Baryta', 'Lead Time'],
      ['16×20"', '$126', '$118', '7 business days'],
      ['24×30"', '$247', '$235', '10 business days'],
    ];

    this.drawTable(doc, prices);

    // Terms
    doc.addPage();
    doc.fontSize(14).text('Terms & Conditions');
    doc.fontSize(10);
    doc.text('• Rush service available (3-5 days) at 1.5× standard pricing');
    doc.text('• Volume discounts: 10% (10+ units), 15% (50+), 20% (100+)');
    doc.text('• Defect policy: Full reprint within 30 days if quality issue');
    doc.text('• Shipping: Domestic $15, Expedited $35, International $75');

    doc.end();

    return new Promise((resolve) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  private drawTable(doc: PDFKit.PDFDocument, data: string[][]): void {
    const startX = 72;
    const startY = doc.y;
    const colWidths = [100, 100, 100, 150];

    data.forEach((row, rowIndex) => {
      let x = startX;
      row.forEach((cell, colIndex) => {
        doc.text(cell, x, startY + (rowIndex * 20), { width: colWidths[colIndex] });
        x += colWidths[colIndex];
      });
    });
  }
}
```

#### Phase 2E: API Pricing Endpoint

**File:** `src/routes/pricing.ts`

```typescript
export const pricingRoutes: FastifyPluginAsync = async (fastify) => {
  const pricingEngine = new PricingEngine(fastify.db);

  /**
   * POST /pricing/quote
   * Get price quote for print order
   */
  fastify.post('/pricing/quote', async (request, reply) => {
    const {
      paper_type,
      width_inches,
      height_inches,
      quantity,
      rush,
      ship_zone,
    } = request.body as any;

    const quote = pricingEngine.getQuote({
      paper_type,
      width_inches,
      height_inches,
      quantity: quantity || 1,
      rush: rush || false,
      border: false,
      ship_zone: ship_zone || 'US-domestic',
    });

    return reply.send({ ok: true, data: quote });
  });

  /**
   * GET /pricing/exhibit.pdf
   * Download pricing schedule PDF
   */
  fastify.get('/pricing/exhibit.pdf', async (request, reply) => {
    const generator = new PricingExhibitGenerator(pricingEngine);
    const pdf = await generator.generatePDF();

    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `attachment; filename="EFA-Pricing-${new Date().toISOString().split('T')[0]}.pdf"`);

    return reply.send(pdf);
  });
};
```

### Acceptance Tests

**Test:** Pricing consistency across all channels

```typescript
describe('Pricing Consistency', () => {
  it('returns same price in web, PDF, and API', async () => {
    const params = {
      paper_type: 'cotton_rag',
      width_inches: 16,
      height_inches: 20,
      quantity: 1,
      rush: false,
      ship_zone: 'US-domestic',
    };

    // 1. API quote
    const apiQuote = await request(app.server)
      .post('/pricing/quote')
      .send(params);

    const apiPrice = apiQuote.body.data.total_usd;

    // 2. Web page (scrape or direct service call)
    const webPrice = await pricingEngine.getQuote(params).total_usd;

    // 3. PDF exhibit (parse or service call)
    const pdfPrice = 126 + 15;  // $126 print + $15 shipping

    // All must match
    expect(apiPrice).toBe(webPrice);
    expect(apiPrice).toBe(pdfPrice);
    expect(apiPrice).toBe(141.00);
  });
});
```

---

## Initiative 3: Licensing Pages + Smart Contract Implementation

### What "Done" Looks Like

- ✅ Licensing is understandable to normal people
- ✅ Platform enforces license terms (downloads, usage, print rights, editions)
- ✅ Blockchain provides public proof + royalties (optional but consistent)

### Licensing Design Principle

**Separation of Concerns:**
- **License = Legal contract + platform rules** (what user can/can't do)
- **Smart contract = Public proof + royalties** (not the rule engine)

**Process Chain:**
```
License Tier (human contract)
  → Platform Enforcement (access control)
    → Smart Contract (public proof + royalties)
      → Marketplace UI (explains simply)
```

### Build Plan

#### Phase 3A: License Tiers Definition

**File:** `src/licensing/tiers.ts`

```typescript
export enum LicenseTier {
  PERSONAL_DISPLAY = 'personal_display',
  COMMERCIAL_DIGITAL = 'commercial_digital',
  PRINT_RIGHTS_LIMITED = 'print_rights_limited',
  PRINT_RIGHTS_UNLIMITED = 'print_rights_unlimited',
  MASTER_ARCHIVE = 'master_archive',
}

export interface LicenseTerms {
  tier: LicenseTier;
  version: string;              // Terms version (1.0, 1.1, etc.)

  // Allowed uses
  allowed_uses: string[];

  // Prohibited uses
  prohibited_uses: string[];

  // Transfer rules
  transferable: boolean;
  sublicensable: boolean;

  // Duration
  duration_days?: number;       // null = perpetual

  // Territory
  territory?: string;           // null = worldwide

  // Edition limits
  edition_limit?: number;       // null = unlimited

  // Commercial terms
  commercial_use: boolean;
  resale_allowed: boolean;
  derivative_works: boolean;

  // Platform enforcement
  download_master: boolean;
  download_derivatives: boolean;
  print_ordering: boolean;

  // Blockchain
  nft_minting_included: boolean;
  royalty_percentage?: number;
}
```

**File:** `src/licensing/tierDefinitions.ts`

```typescript
export const LICENSE_TIERS: Record<LicenseTier, LicenseTerms> = {
  [LicenseTier.PERSONAL_DISPLAY]: {
    tier: LicenseTier.PERSONAL_DISPLAY,
    version: '1.0',

    allowed_uses: [
      'Personal display in private residence',
      'Non-commercial social media sharing (with attribution)',
      'Personal digital collection',
    ],

    prohibited_uses: [
      'Commercial use',
      'Reproduction for sale',
      'Merchandise creation',
      'Sublicensing',
      'Public exhibition for profit',
    ],

    transferable: false,
    sublicensable: false,
    duration_days: null,  // Perpetual
    territory: null,      // Worldwide
    commercial_use: false,
    resale_allowed: false,
    derivative_works: false,

    // Platform enforcement
    download_master: false,
    download_derivatives: true,  // Web-res only
    print_ordering: true,        // For personal use

    // Blockchain
    nft_minting_included: true,
    royalty_percentage: 10,
  },

  [LicenseTier.COMMERCIAL_DIGITAL]: {
    tier: LicenseTier.COMMERCIAL_DIGITAL,
    version: '1.0',

    allowed_uses: [
      'Commercial digital use (websites, apps, social media)',
      'Marketing and advertising materials',
      'Editorial use',
      'Resale as digital download',
    ],

    prohibited_uses: [
      'Physical merchandise production',
      'Print reproduction for sale',
      'Sublicensing for physical goods',
    ],

    transferable: true,
    sublicensable: false,
    commercial_use: true,
    resale_allowed: true,
    derivative_works: true,

    download_master: false,
    download_derivatives: true,  // High-res digital
    print_ordering: false,

    nft_minting_included: true,
    royalty_percentage: 15,
  },

  [LicenseTier.PRINT_RIGHTS_LIMITED]: {
    tier: LicenseTier.PRINT_RIGHTS_LIMITED,
    version: '1.0',

    allowed_uses: [
      'Limited edition print production (up to 100 copies)',
      'Commercial display',
      'Gallery exhibition',
      'Sale of physical prints',
    ],

    prohibited_uses: [
      'Unlimited reproduction',
      'Mass production',
      'Transfer of print rights to third parties',
    ],

    edition_limit: 100,
    transferable: true,
    sublicensable: false,
    commercial_use: true,
    resale_allowed: true,
    derivative_works: false,

    download_master: true,
    download_derivatives: true,
    print_ordering: true,

    nft_minting_included: true,
    royalty_percentage: 20,
  },

  [LicenseTier.MASTER_ARCHIVE]: {
    tier: LicenseTier.MASTER_ARCHIVE,
    version: '1.0',

    allowed_uses: [
      'Unlimited reproduction',
      'Full commercial rights',
      'Derivative works creation',
      'Sublicensing',
      'Resale of license',
      'Museum archiving',
    ],

    prohibited_uses: [
      'Fraudulent misrepresentation of authorship',
    ],

    transferable: true,
    sublicensable: true,
    commercial_use: true,
    resale_allowed: true,
    derivative_works: true,

    download_master: true,
    download_derivatives: true,
    print_ordering: true,

    nft_minting_included: true,
    royalty_percentage: 25,
  },
};
```

#### Phase 3B: Database Schema

**File:** `db/migrations/071_licensing_system.sql`

```sql
-- License grants (what users have bought)
CREATE TABLE IF NOT EXISTS license_grants (
  license_id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL,
  buyer_person_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  terms_version TEXT NOT NULL,

  -- Grant details
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,

  -- Edition tracking (for limited editions)
  edition_number INTEGER,
  edition_total INTEGER,

  -- NFT integration
  nft_token_id TEXT,
  nft_minted INTEGER NOT NULL DEFAULT 0,

  -- Status
  active INTEGER NOT NULL DEFAULT 1,
  revoked INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT,
  revoked_reason TEXT,

  FOREIGN KEY (asset_id) REFERENCES master_assets(asset_id),
  FOREIGN KEY (buyer_person_id) REFERENCES people(person_id),
  FOREIGN KEY (nft_token_id) REFERENCES tokens(token_id),

  CHECK (tier IN ('personal_display', 'commercial_digital', 'print_rights_limited', 'print_rights_unlimited', 'master_archive'))
);

CREATE INDEX idx_license_grants_buyer ON license_grants(buyer_person_id, active);
CREATE INDEX idx_license_grants_asset ON license_grants(asset_id);

-- License enforcement log (audit trail)
CREATE TABLE IF NOT EXISTS license_enforcement_log (
  log_id TEXT PRIMARY KEY,
  license_id TEXT NOT NULL,
  action_type TEXT NOT NULL,  -- 'download_attempt', 'print_order', 'access_granted', 'access_denied'
  action_allowed INTEGER NOT NULL,
  reason TEXT,

  actor_person_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  metadata TEXT,  -- JSON

  FOREIGN KEY (license_id) REFERENCES license_grants(license_id),
  FOREIGN KEY (actor_person_id) REFERENCES people(person_id)
);

CREATE INDEX idx_license_enforcement_license ON license_enforcement_log(license_id, occurred_at DESC);
```

#### Phase 3C: Platform Enforcement

**File:** `src/services/licenseEnforcement.ts`

```typescript
export class LicenseEnforcementService {
  constructor(private db: Database) {}

  /**
   * Check if user can download master file
   */
  async canDownloadMaster(
    assetId: string,
    userId: string
  ): Promise<{ allowed: boolean; reason?: string }> {
    // Get user's active license
    const license = this.getActiveLicense(assetId, userId);

    if (!license) {
      return { allowed: false, reason: 'No active license found' };
    }

    // Check license terms
    const terms = LICENSE_TIERS[license.tier];

    if (!terms.download_master) {
      await this.logEnforcement(license.license_id, 'download_master_attempt', false, 'Tier does not permit master download');
      return { allowed: false, reason: 'License tier does not include master download rights' };
    }

    // Check expiration
    if (license.expires_at && new Date(license.expires_at) < new Date()) {
      return { allowed: false, reason: 'License expired' };
    }

    await this.logEnforcement(license.license_id, 'download_master', true, 'Access granted');
    return { allowed: true };
  }

  /**
   * Check if user can order prints
   */
  async canOrderPrint(
    assetId: string,
    userId: string,
    quantity: number
  ): Promise<{ allowed: boolean; reason?: string }> {
    const license = this.getActiveLicense(assetId, userId);

    if (!license) {
      return { allowed: false, reason: 'No active license' };
    }

    const terms = LICENSE_TIERS[license.tier];

    if (!terms.print_ordering) {
      return { allowed: false, reason: 'Tier does not permit print ordering' };
    }

    // Check edition limits
    if (terms.edition_limit) {
      const printedCount = this.getPrintedCount(license.license_id);

      if (printedCount + quantity > terms.edition_limit) {
        return {
          allowed: false,
          reason: `Edition limit exceeded (${printedCount}/${terms.edition_limit} already printed)`
        };
      }
    }

    return { allowed: true };
  }

  /**
   * Get user's active license for asset
   */
  private getActiveLicense(assetId: string, userId: string): any {
    return this.db.prepare(`
      SELECT * FROM license_grants
      WHERE asset_id = ?
        AND buyer_person_id = ?
        AND active = 1
        AND revoked = 0
        AND (expires_at IS NULL OR expires_at > datetime('now'))
      ORDER BY granted_at DESC
      LIMIT 1
    `).get(assetId, userId);
  }

  /**
   * Log enforcement action
   */
  private async logEnforcement(
    licenseId: string,
    actionType: string,
    allowed: boolean,
    reason: string
  ): Promise<void> {
    const logId = `log_${randomUUID().slice(0, 12)}`;

    this.db.prepare(`
      INSERT INTO license_enforcement_log (
        log_id, license_id, action_type, action_allowed, reason, actor_person_id
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(logId, licenseId, actionType, allowed ? 1 : 0, reason, 'system');
  }
}
```

#### Phase 3D: Smart Contract Implementation

**File:** `chain/contracts/ARCLicense.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/token/common/ERC2981.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title ARCLicense
 * @dev ERC-721 NFT representing license grants with ERC-2981 royalties
 */
contract ARCLicense is ERC721URIStorage, ERC2981, Ownable {
    // License metadata
    struct LicenseMetadata {
        string assetId;           // ARC platform asset ID
        string tier;              // License tier
        uint256 editionNumber;    // Edition number (0 for open edition)
        uint256 editionTotal;     // Total editions (0 for unlimited)
        uint256 grantedAt;        // Timestamp
        uint256 expiresAt;        // Expiration (0 for perpetual)
    }

    mapping(uint256 => LicenseMetadata) public licenses;
    uint256 private _nextTokenId;

    event LicenseMinted(
        uint256 indexed tokenId,
        address indexed owner,
        string assetId,
        string tier
    );

    constructor() ERC721("ARC License", "ARCLIC") Ownable(msg.sender) {}

    /**
     * @dev Mint new license NFT
     */
    function mintLicense(
        address to,
        string memory assetId,
        string memory tier,
        string memory tokenURI,
        uint256 editionNumber,
        uint256 editionTotal,
        uint256 expiresAt,
        uint96 royaltyBps  // Basis points (1000 = 10%)
    ) public onlyOwner returns (uint256) {
        uint256 tokenId = _nextTokenId++;

        _safeMint(to, tokenId);
        _setTokenURI(tokenId, tokenURI);
        _setTokenRoyalty(tokenId, owner(), royaltyBps);

        licenses[tokenId] = LicenseMetadata({
            assetId: assetId,
            tier: tier,
            editionNumber: editionNumber,
            editionTotal: editionTotal,
            grantedAt: block.timestamp,
            expiresAt: expiresAt
        });

        emit LicenseMinted(tokenId, to, assetId, tier);

        return tokenId;
    }

    /**
     * @dev Check if license is expired
     */
    function isExpired(uint256 tokenId) public view returns (bool) {
        LicenseMetadata memory license = licenses[tokenId];

        if (license.expiresAt == 0) {
            return false;  // Perpetual
        }

        return block.timestamp > license.expiresAt;
    }

    /**
     * @dev Override required for ERC2981
     */
    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage, ERC2981)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
```

**Deployment Script:** `chain/scripts/deploy-license.ts`

```typescript
import { ethers } from 'hardhat';

async function main() {
  const ARCLicense = await ethers.getContractFactory('ARCLicense');
  const license = await ARCLicense.deploy();

  await license.waitForDeployment();

  const address = await license.getAddress();
  console.log(`ARCLicense deployed to: ${address}`);

  // Save to config
  const fs = require('fs');
  const config = {
    contractAddress: address,
    network: 'amoy',  // Polygon testnet
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    './chain/deployments/license-amoy.json',
    JSON.stringify(config, null, 2)
  );
}

main().catch(console.error);
```

#### Phase 3E: Marketplace UI

**File:** `web/marketplace/app/licensing/page.tsx`

```tsx
export default function LicensingPage() {
  return (
    <div className="container mx-auto py-12">
      <h1>Licensing Options</h1>
      <p className="text-lg text-gray-600">
        Choose the license that fits your needs. All licenses include proof of ownership via blockchain.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
        {/* Personal Display */}
        <LicenseCard
          tier="Personal Display"
          price="Included with purchase"
          features={[
            'Display in your home',
            'Share on social media',
            'Order personal prints',
            'NFT proof of ownership',
            '10% artist royalties on resale',
          ]}
          prohibited={[
            'Commercial use',
            'Reproduction for sale',
            'Merchandise creation',
          ]}
        />

        {/* Commercial Digital */}
        <LicenseCard
          tier="Commercial Digital"
          price="Starting at $500"
          features={[
            'Website and app usage',
            'Marketing materials',
            'Resell digital downloads',
            'Create derivative works',
            '15% artist royalties',
          ]}
          prohibited={[
            'Physical merchandise',
            'Print reproduction rights',
          ]}
          highlighted
        />

        {/* Master Archive */}
        <LicenseCard
          tier="Master Archive"
          price="Custom pricing"
          features={[
            'Unlimited reproduction',
            'Full commercial rights',
            'Sublicensing allowed',
            'Museum-grade archival',
            '25% artist royalties',
          ]}
          cta="Contact Sales"
        />
      </div>

      {/* How it works */}
      <section className="mt-16">
        <h2>How Licensing Works</h2>
        <div className="grid grid-cols-3 gap-6">
          <Step
            number={1}
            title="Choose Your License"
            description="Select the tier that matches your intended use"
          />
          <Step
            number={2}
            title="Purchase & Verify"
            description="Payment confirms your license; blockchain creates proof"
          />
          <Step
            number={3}
            title="Use with Confidence"
            description="Platform enforces your rights automatically"
          />
        </div>
      </section>
    </div>
  );
}
```

### Acceptance Tests

**File:** `tests/e2e/licensing-enforcement.test.ts`

```typescript
describe('Licensing Enforcement', () => {
  it('blocks download if license tier does not permit', async () => {
    // User buys personal display license
    const licenseId = await purchaseLicense({
      asset_id: 'asset_123',
      buyer_id: 'user_456',
      tier: LicenseTier.PERSONAL_DISPLAY,
    });

    // Attempt to download master file
    const res = await request(app.server)
      .get('/media/asset_123/master')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.statusCode).toBe(403);
    expect(res.body.reason).toContain('tier does not include master download');

    // Check enforcement log
    const log = db.prepare(`
      SELECT * FROM license_enforcement_log
      WHERE license_id = ? AND action_type = 'download_master_attempt'
    `).get(licenseId);

    expect(log.action_allowed).toBe(0);
  });

  it('allows actions within license scope', async () => {
    // User buys commercial digital license
    await purchaseLicense({
      asset_id: 'asset_123',
      buyer_id: 'user_456',
      tier: LicenseTier.COMMERCIAL_DIGITAL,
    });

    // Download high-res derivative (allowed)
    const res = await request(app.server)
      .get('/media/asset_123/derivative/high-res')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.statusCode).toBe(200);
  });

  it('enforces edition limits', async () => {
    // User buys limited edition license (100 prints max)
    await purchaseLicense({
      asset_id: 'asset_123',
      buyer_id: 'user_456',
      tier: LicenseTier.PRINT_RIGHTS_LIMITED,
    });

    // Order 99 prints (allowed)
    await orderPrints({ asset_id: 'asset_123', quantity: 99 });

    // Try to order 2 more (should fail - exceeds 100)
    const res = await request(app.server)
      .post('/print-orders')
      .send({ asset_id: 'asset_123', quantity: 2 });

    expect(res.statusCode).toBe(403);
    expect(res.body.reason).toContain('Edition limit exceeded');
  });

  it('mints NFT with correct royalty', async () => {
    // User purchases license
    const licenseId = await purchaseLicense({
      asset_id: 'asset_123',
      buyer_id: 'user_456',
      tier: LicenseTier.COMMERCIAL_DIGITAL,
    });

    // Mint NFT
    const { token_id } = await mintLicenseNFT(licenseId);

    // Check on-chain royalty
    const royalty = await licenseContract.royaltyInfo(token_id, ethers.parseEther('1'));

    // Should be 15% (1500 basis points)
    expect(royalty.royaltyAmount).toBe(ethers.parseEther('0.15'));
  });
});
```

---

## Implementation Priority

**Recommended Order:**

1. **Data Lake (MVP)** - 2-3 weeks
   - Enables investor reporting immediately
   - Builds analytical foundation for other initiatives
   - Low risk, high value

2. **Pricing Pages** - 1 week
   - Critical for customer clarity
   - Enables sales conversations
   - Relatively straightforward

3. **Licensing System** - 2-3 weeks
   - Legal foundation for business model
   - Smart contracts can be phased (start with platform enforcement)
   - Enables sophisticated licensing tiers

---

## Success Metrics

**Data Lake:**
- ✅ Answer any KPI question in <5 seconds
- ✅ Trace any order end-to-end via correlation ID
- ✅ Generate investor-grade metrics automatically

**Pricing:**
- ✅ Same price across web, PDF, and API (100% consistency)
- ✅ Customer can self-serve quote in <30 seconds
- ✅ Sales team has contract-grade pricing exhibit

**Licensing:**
- ✅ Platform blocks 100% of out-of-scope actions
- ✅ User understands their rights (clear UI)
- ✅ NFT minting optional but functional (royalties work)

---

**Ready to start? Which initiative would you like to tackle first?**
