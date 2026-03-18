/**
 * Chroma Intake & Master Lock Routes
 *
 * POST /chroma/intake          — Validate a file spec (ICC, PPI, bit-depth, geometry)
 * POST /chroma/master/lock     — Lock a master asset (hash + version + policy snapshot)
 * GET  /chroma/master/:id/lock-status — Get lock status + version history
 * GET  /chroma/skus            — List all active print SKUs with computed prices
 * GET  /chroma/skus/:code      — Get a specific SKU
 * POST /chroma/skus/readiness  — Check which SKUs are available for given pixel dimensions
 * GET  /chroma/pricing-policy  — Get the active pricing policy
 * POST /arc/derivatives/spec   — Build a deterministic render spec
 * POST /arc/derivatives/enqueue — Enqueue a derivative render job
 * GET  /arc/derivatives/:specId — Get a render spec + status
 */

import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import { getMutationContext } from '../services/mutationGate.js';
import {
  validateFileSpec,
  generatePrintReadinessReport,
  type FileSpec,
  type PrintSizeSpec,
} from '../services/specValidation.js';
import { MasterLockerService } from '../services/masterLocker.js';
import { PrintSkuService } from '../services/printSkuService.js';
import { DerivativeFactoryService } from '../services/derivativeFactory.js';

const chromaIntakeRoutes: FastifyPluginAsync = async (fastify) => {
  const STORAGE_DIR = process.env.STORAGE_PATH || '/var/arc/captures';

  // ── POST /chroma/intake — Validate file spec ──────────────────────────

  fastify.post('/chroma/intake', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    if (!ctx.actor) {
      return reply.code(401).send({ ok: false, error: 'AUTH_REQUIRED', reason: 'Authentication required' });
    }

    const body = request.body as {
      file_id?: string;
      master_id?: string;
      session_id?: string;
      filename?: string;
      pixel_width: number;
      pixel_height: number;
      icc_profile_name?: string;
      color_space?: string;
      bit_depth: number;
      border_preset?: string;
      border_inches?: number;
      file_format?: string;
      file_size_bytes?: number;
      // Optional: validate against a specific print size
      print_size?: { print_width_in: number; print_height_in: number; sku_code?: string };
      // Optional: generate readiness report
      generate_report?: boolean;
    };

    if (!body.pixel_width || !body.pixel_height || !body.bit_depth) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'pixel_width, pixel_height, and bit_depth are required',
      });
    }

    const spec: FileSpec = {
      file_id: body.file_id,
      filename: body.filename,
      pixel_width: body.pixel_width,
      pixel_height: body.pixel_height,
      icc_profile_name: body.icc_profile_name,
      color_space: body.color_space,
      bit_depth: body.bit_depth,
      border_preset: body.border_preset as any,
      border_inches: body.border_inches,
      file_format: body.file_format,
      file_size_bytes: body.file_size_bytes,
    };

    const printSize: PrintSizeSpec | undefined = body.print_size
      ? {
          print_width_in: body.print_size.print_width_in,
          print_height_in: body.print_size.print_height_in,
          sku_code: body.print_size.sku_code,
        }
      : undefined;

    const result = validateFileSpec(spec, printSize, 'inbound');

    // Store validation result in DB
    const db = ctx.db;
    const validationId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO spec_validation_results (
        validation_id, file_id, master_id, session_id, overall_status,
        icc_profile_name, profile_status, profile_validation_status,
        pixel_width, pixel_height, effective_ppi, ppi_status,
        print_width_in, print_height_in,
        bit_depth, bit_depth_status,
        border_preset, geometry_status,
        issues_json, can_be_locked, requires_operator_approval, must_remediate,
        validator_version, validated_at, validated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      validationId,
      body.file_id ?? null,
      body.master_id ?? null,
      body.session_id ?? null,
      result.overall_status,
      result.profile_result.profile_name,
      result.profile_result.profile_status,
      result.profile_result.validation_status,
      spec.pixel_width,
      spec.pixel_height,
      result.ppi_result?.effective_ppi ?? null,
      result.ppi_result?.ppi_status ?? null,
      printSize?.print_width_in ?? null,
      printSize?.print_height_in ?? null,
      spec.bit_depth,
      result.bit_depth_status,
      spec.border_preset ?? null,
      result.geometry_status,
      JSON.stringify(result.issues),
      result.can_be_locked ? 1 : 0,
      result.requires_operator_approval ? 1 : 0,
      result.must_remediate ? 1 : 0,
      result.validator_version,
      now,
      ctx.actor.actor_person_id,
    );

    // If FAIL, create remediation queue entry
    if (result.must_remediate) {
      const failureClasses = [...new Set(result.issues.map((i) => i.failure_class))];
      const proposedFix = result.issues
        .filter((i) => i.remediation_hint)
        .map((i) => i.remediation_hint)
        .join('; ');

      db.prepare(
        `INSERT INTO remediation_queue (
          remediation_id, validation_id, master_id, file_id,
          status, failure_classes, proposed_fix, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      ).run(
        randomUUID(),
        validationId,
        body.master_id ?? null,
        body.file_id ?? null,
        JSON.stringify(failureClasses),
        proposedFix || null,
        now,
        now,
      );
    }

    // Generate print readiness report if requested
    const report =
      body.generate_report
        ? generatePrintReadinessReport(spec, result, body.master_id)
        : undefined;

    return reply.send({
      ok: true,
      data: {
        validation_id: validationId,
        overall_status: result.overall_status,
        can_be_locked: result.can_be_locked,
        requires_operator_approval: result.requires_operator_approval,
        must_remediate: result.must_remediate,
        profile_result: result.profile_result,
        ppi_result: result.ppi_result,
        bit_depth_status: result.bit_depth_status,
        geometry_status: result.geometry_status,
        issues: result.issues,
        report,
      },
    });
  });

  // ── POST /chroma/master/lock ──────────────────────────────────────────

  fastify.post('/chroma/master/lock', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    if (!ctx.actor) {
      return reply.code(401).send({ ok: false, error: 'AUTH_REQUIRED', reason: 'Authentication required' });
    }

    const body = request.body as {
      master_id: string;
      file_path: string;          // path to the TIFF/PSB file on disk
      icc_profile_name: string;
      icc_profile_hash?: string;
      pixel_width: number;
      pixel_height: number;
      bit_depth: number;
      file_size_bytes?: number;
      notes?: string;
      policy_id?: string;
    };

    if (!body.master_id || !body.file_path || !body.icc_profile_name || !body.pixel_width || !body.pixel_height || !body.bit_depth) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'master_id, file_path, icc_profile_name, pixel_width, pixel_height, and bit_depth are required',
      });
    }

    // Run spec validation first
    const spec: FileSpec = {
      pixel_width: body.pixel_width,
      pixel_height: body.pixel_height,
      icc_profile_name: body.icc_profile_name,
      icc_profile_hash: body.icc_profile_hash,
      bit_depth: body.bit_depth,
      file_size_bytes: body.file_size_bytes,
    };
    const validationResult = validateFileSpec(spec, undefined, 'locked_master');

    // Reject if validation fails hard (FAIL status)
    if (validationResult.overall_status === 'FAIL') {
      return reply.code(422).send({
        ok: false,
        error: 'SPEC_VALIDATION_FAILED',
        reason: 'File spec failed validation. Remediation required before locking.',
        validation: {
          overall_status: validationResult.overall_status,
          issues: validationResult.issues,
        },
      });
    }

    try {
      const locker = new MasterLockerService(ctx.db, fastify.log);
      const result = await locker.lockMaster({
        master_id: body.master_id,
        operator_id: ctx.actor.actor_person_id,
        file_path: body.file_path,
        icc_profile_name: body.icc_profile_name,
        icc_profile_hash: body.icc_profile_hash,
        pixel_width: body.pixel_width,
        pixel_height: body.pixel_height,
        bit_depth: body.bit_depth,
        file_size_bytes: body.file_size_bytes,
        notes: body.notes,
        policy_id: body.policy_id,
      });

      return reply.send({
        ok: true,
        data: {
          version: result.version,
          canonical_filename: result.canonical_filename,
          was_already_locked: result.was_already_locked,
          spec_validation_status: validationResult.overall_status,
        },
      });
    } catch (err: any) {
      if (err.message?.includes('not found')) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: err.message });
      }
      if (err.message?.includes('identical content')) {
        return reply.code(409).send({ ok: false, error: 'DUPLICATE_VERSION', reason: err.message });
      }
      return reply.code(500).send({ ok: false, error: 'LOCK_FAILED', reason: err.message });
    }
  });

  // ── GET /chroma/master/:id/lock-status ────────────────────────────────

  fastify.get('/chroma/master/:id/lock-status', async (request, reply) => {
    const { id: masterId } = request.params as { id: string };
    const db = (fastify as any).db;

    try {
      const locker = new MasterLockerService(db, fastify.log);
      const status = locker.getLockStatus(masterId);
      const versions = locker.listVersions(masterId);

      return reply.send({ ok: true, data: { ...status, versions } });
    } catch (err: any) {
      if (err.message?.includes('not found')) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: err.message });
      }
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  // ── GET /chroma/skus ─────────────────────────────────────────────────

  fastify.get('/chroma/skus', async (request, reply) => {
    const db = (fastify as any).db;
    const skuService = new PrintSkuService(db);
    const skus = skuService.listActive();

    return reply.send({ ok: true, data: { skus, count: skus.length } });
  });

  // ── GET /chroma/skus/:code ────────────────────────────────────────────

  fastify.get('/chroma/skus/:code', async (request, reply) => {
    const { code } = request.params as { code: string };
    const db = (fastify as any).db;
    const skuService = new PrintSkuService(db);

    const sku = skuService.getBySku(code);
    if (!sku) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `SKU '${code}' not found` });
    }

    const price = skuService.computePrice(code);
    return reply.send({ ok: true, data: { sku, price } });
  });

  // ── POST /chroma/skus/readiness ───────────────────────────────────────

  fastify.post('/chroma/skus/readiness', async (request, reply) => {
    const body = request.body as {
      pixel_width: number;
      pixel_height: number;
      policy_id?: string;
    };

    if (!body.pixel_width || !body.pixel_height) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'pixel_width and pixel_height are required',
      });
    }

    const db = (fastify as any).db;
    const skuService = new PrintSkuService(db);
    const readiness = skuService.checkMasterReadiness(
      body.pixel_width,
      body.pixel_height,
      body.policy_id,
    );

    const available = readiness.filter((r) => r.is_available);
    const unavailable = readiness.filter((r) => !r.is_available);

    return reply.send({
      ok: true,
      data: {
        pixel_width: body.pixel_width,
        pixel_height: body.pixel_height,
        available_count: available.length,
        unavailable_count: unavailable.length,
        available_skus: available,
        unavailable_skus: unavailable,
      },
    });
  });

  // ── GET /chroma/pricing-policy ────────────────────────────────────────

  fastify.get('/chroma/pricing-policy', async (request, reply) => {
    const db = (fastify as any).db;
    const skuService = new PrintSkuService(db);
    const policy = skuService.getPricingPolicy();
    if (!policy) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'No active pricing policy found' });
    }
    return reply.send({ ok: true, data: policy });
  });

  // ── POST /arc/derivatives/spec ────────────────────────────────────────

  fastify.post('/arc/derivatives/spec', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    if (!ctx.actor) {
      return reply.code(401).send({ ok: false, error: 'AUTH_REQUIRED', reason: 'Authentication required' });
    }

    const body = request.body as {
      master_id: string;
      master_version?: string;   // defaults to current locked version
      sku_code: string;
      order_id?: string;
      license_id?: string;
      output_type?: 'print' | 'web';
    };

    if (!body.master_id || !body.sku_code) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'master_id and sku_code are required',
      });
    }

    const db = ctx.db;
    const factory = new DerivativeFactoryService(db, STORAGE_DIR, fastify.log);
    const skuService = new PrintSkuService(db);

    // Entitlement check
    const entitlement = factory.checkEntitlement(body.master_id, body.order_id, body.license_id);
    if (!entitlement.allowed) {
      return reply.code(403).send({
        ok: false,
        error: 'ENTITLEMENT_DENIED',
        reason: entitlement.reason,
      });
    }

    // Get SKU
    const sku = skuService.getBySku(body.sku_code);
    if (!sku) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `SKU '${body.sku_code}' not found` });
    }

    // Get master version
    const locker = new MasterLockerService(db, fastify.log);
    const lockStatus = locker.getLockStatus(body.master_id);
    const versionNum = body.master_version ?? lockStatus.current_version;
    if (!versionNum) {
      return reply.code(422).send({
        ok: false,
        error: 'NO_LOCKED_VERSION',
        reason: 'Master asset has no locked version. Lock the master first.',
      });
    }

    const masterVersion = locker.getVersion(body.master_id, versionNum);
    if (!masterVersion) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Version '${versionNum}' not found for master '${body.master_id}'`,
      });
    }

    try {
      const spec = factory.buildRenderSpec(sku, masterVersion, {
        order_id: body.order_id,
        license_id: body.license_id,
        output_type: body.output_type ?? 'print',
        created_by: ctx.actor.actor_person_id,
      });

      return reply.send({ ok: true, data: spec });
    } catch (err: any) {
      return reply.code(500).send({ ok: false, error: 'SPEC_BUILD_FAILED', reason: err.message });
    }
  });

  // ── POST /arc/derivatives/enqueue ─────────────────────────────────────

  fastify.post('/arc/derivatives/enqueue', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    if (!ctx.actor) {
      return reply.code(401).send({ ok: false, error: 'AUTH_REQUIRED', reason: 'Authentication required' });
    }

    const body = request.body as { spec_id: string };
    if (!body.spec_id) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'spec_id is required',
      });
    }

    const db = ctx.db;
    const factory = new DerivativeFactoryService(db, STORAGE_DIR, fastify.log);

    const spec = factory.getSpec(body.spec_id);
    if (!spec) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `Spec '${body.spec_id}' not found` });
    }

    factory.enqueueDerivative(spec);
    return reply.send({ ok: true, data: { spec_id: body.spec_id, status: 'queued' } });
  });

  // ── GET /arc/derivatives/:specId ──────────────────────────────────────

  fastify.get('/arc/derivatives/:specId', async (request, reply) => {
    const { specId } = request.params as { specId: string };
    const db = (fastify as any).db;
    const factory = new DerivativeFactoryService(db, STORAGE_DIR, fastify.log);

    const spec = factory.getSpec(specId);
    if (!spec) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `Spec '${specId}' not found` });
    }

    // Get full row with status
    const row = db.prepare(`SELECT * FROM derivative_render_specs WHERE spec_id = ?`).get(specId);
    return reply.send({ ok: true, data: row });
  });

  // ── GET /chroma/validation/:id ────────────────────────────────────────

  fastify.get('/chroma/validation/:id', async (request, reply) => {
    const { id: validationId } = request.params as { id: string };
    const db = (fastify as any).db;

    const row = db
      .prepare(`SELECT * FROM spec_validation_results WHERE validation_id = ?`)
      .get(validationId);

    if (!row) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: `Validation '${validationId}' not found` });
    }

    return reply.send({
      ok: true,
      data: {
        ...row,
        issues_json: undefined,
        issues: (() => {
          try { return JSON.parse(row.issues_json); } catch { return []; }
        })(),
      },
    });
  });

  // ── GET /chroma/remediation ───────────────────────────────────────────

  fastify.get('/chroma/remediation', async (request, reply) => {
    const query = request.query as { status?: string; master_id?: string; limit?: string };
    const db = (fastify as any).db;

    let sql = 'SELECT * FROM remediation_queue WHERE 1=1';
    const params: any[] = [];

    if (query.status) {
      sql += ' AND status = ?';
      params.push(query.status);
    }
    if (query.master_id) {
      sql += ' AND master_id = ?';
      params.push(query.master_id);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(Math.min(parseInt(query.limit ?? '50', 10), 100));

    const rows = db.prepare(sql).all(...params);
    return reply.send({ ok: true, data: { items: rows, count: rows.length } });
  });
};

export default chromaIntakeRoutes;
