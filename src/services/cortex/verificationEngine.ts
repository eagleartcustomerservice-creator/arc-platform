/**
 * Cortex Verification Engine — Layer 4 post-execution integrity validation.
 *
 * Every workflow step produces output. The Verification Engine ensures those
 * outputs are correct, complete, and consistent before the workflow is marked
 * as succeeded. Without this layer, corrupted files, incomplete certificates,
 * and broken licensing records could slip through.
 *
 * Process chain:
 *   Execution Result
 *         ↓
 *   Verification Engine
 *         ↓
 *   Per-Tool Verification Strategies
 *         ↓
 *   Integrity Validation
 *         ↓
 *   Verification Report
 *
 * Design:
 *   - Each tool_id can declare `verifications: string[]` in its ToolSpec
 *   - The engine maps verification names to strategy functions
 *   - Strategies receive the step output and return pass/fail + details
 *   - All verification results are collected into a VerificationReport
 *   - A failed verification blocks workflow completion
 *
 * Built-in strategies:
 *   - output_hash_present     — output contains a hash field
 *   - sha256_format           — hash is valid hex-encoded SHA-256
 *   - sha512_format           — hash is valid hex-encoded SHA-512
 *   - certificate_id_present  — output contains certificate_id
 *   - bundle_integrity        — bundle hash and bundle_id present
 *   - delivery_manifest       — delivery package has manifest hash
 *   - contract_object_key     — contract has storage key
 *   - anchor_ref_present      — provenance anchor has chain reference
 *   - color_profile_valid     — color profile metadata present and recognized
 *   - file_size_nonzero       — output indicates non-zero file size
 *   - metadata_complete       — required metadata fields present
 *   - rights_proof            — licensing/rights proof attached
 *   - storage_key_present     — output references storage location
 *   - idempotency_check       — duplicate invocation detection
 */

import type { Database } from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import type { ToolSpec, ToolInvocationResult, WorkflowSpec, WorkflowStep } from './types.js';
import type { ToolRegistry } from './toolRegistry.js';

// ── Types ──

export type VerificationStatus = 'pass' | 'fail' | 'skip' | 'warn';

export interface VerificationResult {
  verification_id: string;
  strategy: string;
  status: VerificationStatus;
  message: string;
  details: Record<string, unknown>;
}

export interface StepVerificationReport {
  step_id: string;
  tool_id: string;
  overall: VerificationStatus;
  results: VerificationResult[];
  duration_ms: number;
}

export interface WorkflowVerificationReport {
  verification_report_id: string;
  workflow_id: string;
  trace_id: string;
  overall: VerificationStatus;
  steps: StepVerificationReport[];
  total_checks: number;
  passed: number;
  failed: number;
  warnings: number;
  skipped: number;
  report_sha256: string;
  generated_at: string;
}

/**
 * A verification strategy function.
 * Receives tool output + context, returns a result.
 */
export type VerificationStrategy = (ctx: VerificationContext) => VerificationResult;

export interface VerificationContext {
  tool_id: string;
  step_id: string;
  output: Record<string, unknown>;
  payload: Record<string, unknown>;
  tool_spec?: ToolSpec;
  workflow_context?: Record<string, unknown>;
}

// ── DDL ──

const VERIFICATION_REPORT_DDL = `
  CREATE TABLE IF NOT EXISTS cortex_verification_reports (
    report_id TEXT PRIMARY KEY,
    trace_id TEXT NOT NULL,
    workflow_id TEXT NOT NULL,
    overall TEXT NOT NULL CHECK (overall IN ('pass','fail','skip','warn')),
    total_checks INTEGER NOT NULL DEFAULT 0,
    passed INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    warnings INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    steps_json TEXT NOT NULL DEFAULT '[]',
    report_sha256 TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_jvr_trace
    ON cortex_verification_reports (trace_id);
  CREATE INDEX IF NOT EXISTS idx_jvr_workflow
    ON cortex_verification_reports (workflow_id, created_at);
`;

// ── Built-in Verification Strategies ──

function makeResult(
  strategy: string,
  status: VerificationStatus,
  message: string,
  details: Record<string, unknown> = {},
): VerificationResult {
  return {
    verification_id: `vrf_${randomUUID().slice(0, 12)}`,
    strategy,
    status,
    message,
    details,
  };
}

const BUILTIN_STRATEGIES: Record<string, VerificationStrategy> = {
  /**
   * Verify that the output contains at least one hash field.
   */
  output_hash_present(ctx) {
    const hashFields = ['sha256', 'sha512', 'bundle_sha256', 'new_output_hash',
      'output_hash_sha256', 'delivery_manifest_hash', 'manifest_hash', 'fingerprint_hash'];
    const found = hashFields.filter((f) => ctx.output[f] != null);
    if (found.length > 0) {
      return makeResult('output_hash_present', 'pass',
        `Hash field(s) present: ${found.join(', ')}`,
        { fields: found });
    }
    return makeResult('output_hash_present', 'fail',
      'No hash field found in output. Expected at least one of: ' + hashFields.join(', '),
      { checked: hashFields });
  },

  /**
   * Verify SHA-256 hash format (64 hex chars).
   */
  sha256_format(ctx) {
    const sha = (ctx.output.sha256 ?? ctx.output.bundle_sha256 ?? ctx.output.new_output_hash
      ?? ctx.output.output_hash_sha256 ?? ctx.output.delivery_manifest_hash) as string | undefined;
    if (!sha) {
      return makeResult('sha256_format', 'skip', 'No SHA-256 field to verify');
    }
    if (/^[0-9a-f]{64}$/i.test(sha)) {
      return makeResult('sha256_format', 'pass',
        `SHA-256 hash is valid: ${sha.slice(0, 16)}...`,
        { hash: sha });
    }
    return makeResult('sha256_format', 'fail',
      `SHA-256 hash is malformed: "${sha}" (expected 64 hex chars)`,
      { hash: sha });
  },

  /**
   * Verify SHA-512 hash format (128 hex chars).
   */
  sha512_format(ctx) {
    const sha = ctx.output.sha512 as string | undefined;
    if (!sha) {
      return makeResult('sha512_format', 'skip', 'No SHA-512 field to verify');
    }
    if (/^[0-9a-f]{128}$/i.test(sha)) {
      return makeResult('sha512_format', 'pass',
        `SHA-512 hash is valid: ${sha.slice(0, 16)}...`,
        { hash: sha });
    }
    return makeResult('sha512_format', 'fail',
      `SHA-512 hash is malformed (expected 128 hex chars)`,
      { hash: sha });
  },

  /**
   * Verify certificate_id is present and non-empty.
   */
  certificate_id_present(ctx) {
    const certId = ctx.output.certificate_id as string | undefined;
    if (certId && certId.length > 0) {
      return makeResult('certificate_id_present', 'pass',
        `Certificate ID present: ${certId}`,
        { certificate_id: certId });
    }
    return makeResult('certificate_id_present', 'fail',
      'Certificate ID missing from output',
      { output_keys: Object.keys(ctx.output) });
  },

  /**
   * Verify derivative bundle integrity — bundle_id + hash present.
   */
  bundle_integrity(ctx) {
    const bundleId = ctx.output.bundle_id as string | undefined;
    const hash = ctx.output.bundle_sha256 as string | undefined;
    if (bundleId && hash) {
      return makeResult('bundle_integrity', 'pass',
        `Bundle ${bundleId} with hash ${hash.slice(0, 16)}...`,
        { bundle_id: bundleId, hash });
    }
    const missing: string[] = [];
    if (!bundleId) missing.push('bundle_id');
    if (!hash) missing.push('bundle_sha256');
    return makeResult('bundle_integrity', 'fail',
      `Bundle integrity check failed. Missing: ${missing.join(', ')}`,
      { missing });
  },

  /**
   * Verify delivery package has manifest hash.
   */
  delivery_manifest(ctx) {
    const hash = ctx.output.delivery_manifest_hash as string | undefined;
    const key = ctx.output.delivery_object_key as string | undefined;
    if (hash && key) {
      return makeResult('delivery_manifest', 'pass',
        `Delivery manifest verified: ${hash.slice(0, 16)}... at ${key}`,
        { hash, key });
    }
    const missing: string[] = [];
    if (!hash) missing.push('delivery_manifest_hash');
    if (!key) missing.push('delivery_object_key');
    return makeResult('delivery_manifest', 'fail',
      `Delivery manifest incomplete. Missing: ${missing.join(', ')}`,
      { missing });
  },

  /**
   * Verify contract has object storage key.
   */
  contract_object_key(ctx) {
    const key = ctx.output.contract_object_key as string | undefined;
    if (key && key.length > 0) {
      return makeResult('contract_object_key', 'pass',
        `Contract stored at: ${key}`,
        { object_key: key });
    }
    return makeResult('contract_object_key', 'fail',
      'Contract object key missing — contract not persisted to storage',
      { output_keys: Object.keys(ctx.output) });
  },

  /**
   * Verify provenance anchor has chain reference.
   */
  anchor_ref_present(ctx) {
    const ref = ctx.output.anchor_ref as string | undefined;
    const id = ctx.output.anchor_id as string | undefined;
    if (ref && id) {
      return makeResult('anchor_ref_present', 'pass',
        `Provenance anchored: ${id} → ${ref}`,
        { anchor_id: id, anchor_ref: ref });
    }
    const missing: string[] = [];
    if (!id) missing.push('anchor_id');
    if (!ref) missing.push('anchor_ref');
    return makeResult('anchor_ref_present', 'fail',
      `Provenance anchor incomplete. Missing: ${missing.join(', ')}`,
      { missing });
  },

  /**
   * Verify color profile metadata is present and recognized.
   */
  color_profile_valid(ctx) {
    const profile = (ctx.output.color_profile ?? ctx.output.icc_profile
      ?? ctx.output.color_space) as string | undefined;
    const KNOWN_PROFILES = [
      'sRGB', 'AdobeRGB', 'ProPhotoRGB', 'Display P3', 'Rec.2020',
      'CMYK', 'Lab', 'Gray Gamma 2.2', 'sRGB IEC61966-2.1',
    ];
    if (!profile) {
      return makeResult('color_profile_valid', 'skip',
        'No color profile field in output');
    }
    const normalized = profile.replace(/[_-]/g, '').toLowerCase();
    const match = KNOWN_PROFILES.find((p) =>
      p.replace(/[_\-.\s]/g, '').toLowerCase() === normalized ||
      normalized.includes(p.replace(/[_\-.\s]/g, '').toLowerCase()),
    );
    if (match) {
      return makeResult('color_profile_valid', 'pass',
        `Color profile recognized: ${profile} (matched: ${match})`,
        { profile, matched: match });
    }
    return makeResult('color_profile_valid', 'warn',
      `Color profile "${profile}" not in known profiles list — manual review recommended`,
      { profile, known: KNOWN_PROFILES });
  },

  /**
   * Verify output indicates non-zero file size.
   */
  file_size_nonzero(ctx) {
    const size = ctx.output.size_bytes ?? ctx.output.file_size ?? ctx.output.content_length;
    if (size == null) {
      return makeResult('file_size_nonzero', 'skip', 'No file size field in output');
    }
    const n = Number(size);
    if (n > 0) {
      return makeResult('file_size_nonzero', 'pass',
        `File size: ${n.toLocaleString()} bytes`,
        { size_bytes: n });
    }
    return makeResult('file_size_nonzero', 'fail',
      `File size is zero or negative: ${n}`,
      { size_bytes: n });
  },

  /**
   * Verify required metadata fields are present.
   */
  metadata_complete(ctx) {
    const expectedFields = ctx.tool_spec?.output_contract?.returns ?? [];
    if (expectedFields.length === 0) {
      return makeResult('metadata_complete', 'skip',
        'No output contract defined — nothing to verify');
    }
    const missing = expectedFields.filter((f) => ctx.output[f] == null);
    if (missing.length === 0) {
      return makeResult('metadata_complete', 'pass',
        `All ${expectedFields.length} output contract fields present`,
        { fields: expectedFields });
    }
    return makeResult('metadata_complete', 'fail',
      `Missing output fields: ${missing.join(', ')}`,
      { expected: expectedFields, missing });
  },

  /**
   * Verify licensing/rights proof is present.
   */
  rights_proof(ctx) {
    const hasLicense = ctx.output.license_grant_id ?? ctx.output.license_id ?? ctx.output.entitled;
    const hasRights = ctx.output.rights_proof ?? ctx.output.rights_verified ?? ctx.output.eligible;
    if (hasLicense || hasRights) {
      return makeResult('rights_proof', 'pass',
        'Rights/licensing proof present',
        {
          license_grant_id: ctx.output.license_grant_id,
          eligible: ctx.output.eligible,
          entitled: ctx.output.entitled,
        });
    }
    return makeResult('rights_proof', 'fail',
      'No rights or licensing proof in output — operation may lack authorization',
      { output_keys: Object.keys(ctx.output) });
  },

  /**
   * Verify output references a storage location.
   */
  storage_key_present(ctx) {
    const keyFields = ['object_key', 'contract_object_key', 'delivery_object_key',
      'bundle_object_key', 'file_id', 'storage_path'];
    const found = keyFields.filter((f) => ctx.output[f] != null);
    if (found.length > 0) {
      return makeResult('storage_key_present', 'pass',
        `Storage key(s) present: ${found.join(', ')}`,
        { fields: found });
    }
    return makeResult('storage_key_present', 'fail',
      'No storage key in output — artifact may not be persisted',
      { checked: keyFields });
  },

  /**
   * Verify idempotency — check that this output hash hasn't been seen before in the trace.
   */
  idempotency_check(ctx) {
    const hash = ctx.output.output_hash_sha256 as string | undefined;
    if (!hash) {
      return makeResult('idempotency_check', 'skip',
        'No output_hash_sha256 — cannot verify idempotency');
    }
    // Check if this exact hash appears elsewhere in workflow context (duplicate detection)
    const wfCtx = ctx.workflow_context ?? {};
    const existingHashes = Object.values(wfCtx)
      .filter((v) => typeof v === 'object' && v !== null)
      .map((v) => (v as Record<string, unknown>).output_hash_sha256)
      .filter(Boolean);

    const duplicates = existingHashes.filter((h) => h === hash);
    if (duplicates.length > 1) {
      return makeResult('idempotency_check', 'warn',
        `Duplicate output hash detected — may indicate redundant execution`,
        { hash, duplicate_count: duplicates.length });
    }
    return makeResult('idempotency_check', 'pass',
      'Output hash is unique within workflow',
      { hash });
  },
};

// ── Verification Engine ──

export class VerificationEngine {
  private readonly strategies: Map<string, VerificationStrategy>;

  constructor(
    private readonly registry: ToolRegistry,
    private readonly db: Database,
    customStrategies?: Record<string, VerificationStrategy>,
  ) {
    this.strategies = new Map(Object.entries(BUILTIN_STRATEGIES));
    if (customStrategies) {
      for (const [name, fn] of Object.entries(customStrategies)) {
        this.strategies.set(name, fn);
      }
    }
    this.ensureTable();
  }

  private ensureTable(): void {
    try {
      this.db.exec(VERIFICATION_REPORT_DDL);
    } catch {
      // Best-effort — table may already exist
    }
  }

  /**
   * Verify a single step's output against its tool's declared verifications.
   */
  verifyStep(
    step: WorkflowStep,
    output: Record<string, unknown>,
    workflowContext?: Record<string, unknown>,
  ): StepVerificationReport {
    const startMs = Date.now();
    const toolSpec = this.registry.getById(step.tool_id);
    const verifications = toolSpec?.verifications ?? [];

    // If no verifications declared, auto-detect sensible defaults
    const strategies = verifications.length > 0
      ? verifications
      : this.autoDetectStrategies(step.tool_id, output);

    const results: VerificationResult[] = [];

    for (const strategyName of strategies) {
      const strategyFn = this.strategies.get(strategyName);
      if (!strategyFn) {
        results.push(makeResult(strategyName, 'skip',
          `Unknown verification strategy: ${strategyName}`));
        continue;
      }

      try {
        const result = strategyFn({
          tool_id: step.tool_id,
          step_id: step.id,
          output,
          payload: step.payload,
          tool_spec: toolSpec,
          workflow_context: workflowContext,
        });
        results.push(result);
      } catch (err: unknown) {
        results.push(makeResult(strategyName, 'fail',
          `Verification threw: ${err instanceof Error ? err.message : String(err)}`,
          { error: true }));
      }
    }

    // Determine overall status
    const hasFail = results.some((r) => r.status === 'fail');
    const hasWarn = results.some((r) => r.status === 'warn');
    const overall: VerificationStatus = hasFail ? 'fail' : hasWarn ? 'warn' : 'pass';

    return {
      step_id: step.id,
      tool_id: step.tool_id,
      overall,
      results,
      duration_ms: Date.now() - startMs,
    };
  }

  /**
   * Verify an entire workflow's execution results.
   *
   * Takes the workflow spec and a map of step_id → output from execution.
   */
  verifyWorkflow(
    workflow: WorkflowSpec,
    traceId: string,
    stepOutputs: Map<string, Record<string, unknown>>,
    workflowContext?: Record<string, unknown>,
  ): WorkflowVerificationReport {
    const steps: StepVerificationReport[] = [];
    let totalChecks = 0;
    let passed = 0;
    let failed = 0;
    let warnings = 0;
    let skipped = 0;

    for (const step of workflow.steps) {
      const output = stepOutputs.get(step.id) ?? stepOutputs.get(step.save_as ?? step.id) ?? {};
      const report = this.verifyStep(step, output, workflowContext);
      steps.push(report);

      for (const r of report.results) {
        totalChecks++;
        if (r.status === 'pass') passed++;
        else if (r.status === 'fail') failed++;
        else if (r.status === 'warn') warnings++;
        else skipped++;
      }
    }

    const overall: VerificationStatus = failed > 0 ? 'fail'
      : warnings > 0 ? 'warn' : 'pass';

    const reportBase = {
      verification_report_id: `vrpt_${randomUUID()}`,
      workflow_id: workflow.workflow_id,
      trace_id: traceId,
      overall,
      steps,
      total_checks: totalChecks,
      passed,
      failed,
      warnings,
      skipped,
      generated_at: new Date().toISOString(),
    };

    const reportSha256 = createHash('sha256')
      .update(JSON.stringify(reportBase))
      .digest('hex');

    const report: WorkflowVerificationReport = {
      ...reportBase,
      report_sha256: reportSha256,
    };

    // Persist
    this.persistReport(report);

    return report;
  }

  /**
   * Quick verification of a single tool output (no workflow context).
   * Useful for POST /cortex/tool/invoke verification.
   */
  verifySingle(
    toolId: string,
    output: Record<string, unknown>,
  ): StepVerificationReport {
    const step: WorkflowStep = {
      id: 'single',
      tool_id: toolId,
      payload: {},
    };
    return this.verifyStep(step, output);
  }

  /**
   * Get verification reports for a trace.
   */
  getReportsByTrace(traceId: string): unknown[] {
    try {
      return this.db.prepare(
        'SELECT * FROM cortex_verification_reports WHERE trace_id = ? ORDER BY created_at DESC',
      ).all(traceId);
    } catch {
      return [];
    }
  }

  /**
   * Get a single verification report by ID.
   */
  getReport(reportId: string): unknown {
    try {
      return this.db.prepare(
        'SELECT * FROM cortex_verification_reports WHERE report_id = ?',
      ).get(reportId) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * List available verification strategies.
   */
  getStrategies(): string[] {
    return Array.from(this.strategies.keys());
  }

  /**
   * Register a custom verification strategy.
   */
  registerStrategy(name: string, fn: VerificationStrategy): void {
    this.strategies.set(name, fn);
  }

  // ── Auto-detection ──

  /**
   * When a tool has no declared verifications, infer sensible checks
   * based on the tool_id naming convention and output shape.
   */
  private autoDetectStrategies(
    toolId: string,
    output: Record<string, unknown>,
  ): string[] {
    const strategies: string[] = [];
    const tid = toolId.toLowerCase();

    // Hash operations → verify hash format
    if (tid.includes('hash') || tid.includes('fingerprint') || output.sha256 || output.bundle_sha256) {
      strategies.push('output_hash_present', 'sha256_format');
    }
    if (output.sha512) {
      strategies.push('sha512_format');
    }

    // Certificate operations → verify cert ID
    if (tid.includes('certif') || output.certificate_id) {
      strategies.push('certificate_id_present');
    }

    // Bundle operations → verify bundle integrity
    if (tid.includes('bundle') || (output.bundle_id && output.bundle_sha256)) {
      strategies.push('bundle_integrity');
    }

    // Delivery operations → verify manifest
    if (tid.includes('delivery') || tid.includes('package')) {
      strategies.push('delivery_manifest');
    }

    // Contract operations → verify storage key
    if (tid.includes('contract')) {
      strategies.push('contract_object_key');
    }

    // Anchor/provenance → verify ref
    if (tid.includes('anchor') || tid.includes('provenance')) {
      strategies.push('anchor_ref_present');
    }

    // Licensing → verify rights
    if (tid.includes('license') || tid.includes('entitlement') || tid.includes('preflight')) {
      strategies.push('rights_proof');
    }

    // Always check metadata completeness if we have an output contract
    strategies.push('metadata_complete');

    // Deduplicate
    return [...new Set(strategies)];
  }

  // ── Persistence ──

  private persistReport(report: WorkflowVerificationReport): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_verification_reports
          (report_id, trace_id, workflow_id, overall, total_checks,
           passed, failed, warnings, skipped, steps_json, report_sha256, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        report.verification_report_id,
        report.trace_id,
        report.workflow_id,
        report.overall,
        report.total_checks,
        report.passed,
        report.failed,
        report.warnings,
        report.skipped,
        JSON.stringify(report.steps),
        report.report_sha256,
        report.generated_at,
      );
    } catch {
      // Best-effort
    }
  }
}
