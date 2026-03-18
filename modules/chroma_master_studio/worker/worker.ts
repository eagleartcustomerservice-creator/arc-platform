import crypto from 'node:crypto';
import { buildRenderFingerprint } from './fingerprint.js';
import { buildMasterManifest } from './manifest.js';
import { WSQL } from './sql.js';
import { sha256OfStream, tee } from './streamHash.js';
import { applyGraphOps, decodeTiffToWorking, encodeMasterTiff16, encodePreviewJpeg, encodeProofTiff16 } from './tiffBackendSharp.js';
import { PROOF_V1 } from './renderProfiles.js';
import { renderProof } from '../../../src/chroma/engine/proofRender.js';
import { PROOF_V1 as ENGINE_PROOF_V1 } from '../../../src/chroma/engine/renderProfiles.js';

function nowIso(): string {
  return new Date().toISOString();
}

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export type CmsWorkerContext = {
  db: any; // better-sqlite3
  objectStorage: {
    // Preferred streaming interface
    getObjectBytes?: (key: string) => Promise<Buffer>;
    putObjectStream?: (key: string, chunks: AsyncIterable<Uint8Array>) => Promise<void>;
    // Compatibility with existing ObjectStorageService
    readObjectBuffer?: (args: { objectKey?: string | null; legacyFilePath?: string | null }) => Promise<Buffer>;
    putImmutableBuffer?: (args: {
      objectKey: string;
      data: Buffer;
      expectedSha256: string;
      contentType?: string;
    }) => Promise<unknown>;
  };
  attestations?: {
    create?: (args: {
      kind: string;
      subject_type: string;
      subject_id: string;
      canonical_json: unknown;
      evidence_json?: unknown;
    }) => Promise<{ id: string }>;
  };
  pubsub?: {
    publish: (channel: string, payload: Record<string, unknown>) => Promise<void>;
  };
  logger?: {
    info?: (obj: unknown, msg?: string) => void;
    warn?: (obj: unknown, msg?: string) => void;
    error?: (obj: unknown, msg?: string) => void;
  };
};

export async function runCmsWorker(
  ctx: CmsWorkerContext,
  opts: { sleepMs?: number; once?: boolean } = {},
): Promise<void> {
  const sleepMs = opts.sleepMs ?? 500;

  while (true) {
    const next = ctx.db.prepare(WSQL.findNextQueued).get() as { id: string } | undefined;
    if (!next?.id) {
      if (opts.once) return;
      await sleep(sleepMs);
      continue;
    }

    const claim = ctx.db.prepare(WSQL.markRunning).run(nowIso(), next.id);
    if (claim.changes === 0) {
      continue;
    }

    try {
      await processRender(ctx, next.id);
    } catch (error: unknown) {
      const code = String((error as any)?.code ?? 'cms.worker.error');
      const message = String((error as any)?.message ?? error);
      ctx.db.prepare(WSQL.markFailed).run(nowIso(), code, message.slice(0, 2000), next.id);

      ctx.logger?.error?.({ render_id: next.id, error_code: code, error: message }, 'CMS worker render failed');
      await emit(ctx, 'cms.render.failed', {
        render_id: next.id,
        error_code: code,
        error_message: message,
      });
    }

    if (opts.once) return;
  }
}

async function processRender(ctx: CmsWorkerContext, renderId: string): Promise<void> {
  const render = ctx.db.prepare(WSQL.getRender).get(renderId) as any;
  if (!render) {
    throw Object.assign(new Error('render not found'), { code: 'cms.render.not_found' });
  }

  const session = ctx.db.prepare(WSQL.getSession).get(render.session_id) as any;
  if (!session) {
    throw Object.assign(new Error('session not found'), { code: 'cms.session.not_found' });
  }

  const graphRow = ctx.db.prepare(WSQL.getGraphBySha).get(render.session_id, render.graph_sha256) as any;
  if (!graphRow) {
    throw Object.assign(new Error('graph not found'), { code: 'cms.graph.not_found' });
  }

  let graph: unknown;
  try {
    graph = JSON.parse(graphRow.graph_json);
  } catch {
    throw Object.assign(new Error('graph_json invalid'), { code: 'cms.graph.invalid_json' });
  }

  const fpCtx = assertRenderFingerprintImmutability(render, session);

  if (!String(session.input_mime || '').toLowerCase().includes('tiff')) {
    throw Object.assign(
      new Error(`unsupported input_mime for v1: ${session.input_mime}`),
      { code: 'cms.v1.only_tiff' },
    );
  }

  const sourceBytes = await readObjectBytes(ctx, session.input_object_key);
  const decoded = await decodeTiffToWorking(sourceBytes);
  const processed = await applyGraphOps(decoded, graph as any);

  if (render.kind === 'preview') {
    const { chunks, width, height } = await encodePreviewJpeg(processed, fpCtx.preview_size);
    const outKey = `cms/${session.id}/preview/${fpCtx.render_fingerprint_sha256}.jpg`;

    const { sha256, bytes } = await uploadAndHash(ctx, outKey, chunks, 'image/jpeg');

    ctx.db.prepare(WSQL.markSucceeded).run(
      nowIso(),
      outKey,
      sha256,
      bytes,
      width,
      height,
      null,
      null,
      null,
      renderId,
    );

    await emit(ctx, 'cms.render.succeeded', {
      session_id: session.id,
      render_id: renderId,
      kind: 'preview',
      out_object_key: outKey,
      out_sha256: sha256,
    });
    return;
  }

  if (render.kind === 'master') {
    const exportSpec = parseMasterExportSpec(render);
    const dpiX = exportSpec.dpiX;
    const dpiY = exportSpec.dpiY;

    const { iccSha: approvedIccSha, workingSpace, snapshot } = await lookupApprovedOutputIccShaFromSession(ctx, session);

    if (exportSpec.embedIccSha && exportSpec.embedIccSha !== approvedIccSha) {
      throw Object.assign(new Error('export_spec ICC does not match approved session snapshot ICC'), {
        code: 'cms.export_spec.icc_mismatch',
      });
    }

    if (exportSpec.colorSpace && exportSpec.colorSpace !== workingSpace) {
      throw Object.assign(new Error('export_spec color_space does not match approved session snapshot working_space'), {
        code: 'cms.export_spec.color_space_mismatch',
      });
    }

    const iccSha = exportSpec.embedIccSha ?? approvedIccSha;
    const iccBytes = await loadIccBytesBySha(ctx, iccSha);

    const drift = maybeDetectCpcDrift(ctx, session, snapshot);
    if (drift.drift) {
      ctx.logger?.warn?.(
        { session_id: session.id, cpc_id: session.cpc_id ?? snapshot.cpc_id ?? null, reason: drift.reason },
        'CMS CPC drift detected; using session snapshot',
      );
      await emit(ctx, 'cms.session.cpc_drift', {
        session_id: session.id,
        cpc_id: session.cpc_id ?? snapshot.cpc_id ?? null,
        reason: drift.reason,
      });
    }

    const { chunks, width, height } = await encodeMasterTiff16({
      img: processed,
      iccBytes,
      dpiX,
      dpiY,
    });

    const outKey = `cms/${session.id}/master/${fpCtx.render_fingerprint_sha256}.tiff`;

    const { sha256, bytes } = await uploadAndHash(ctx, outKey, chunks, 'image/tiff');

    ctx.db.prepare(WSQL.markSucceeded).run(
      nowIso(),
      outKey,
      sha256,
      bytes,
      width,
      height,
      dpiX,
      dpiY,
      iccSha,
      renderId,
    );

    const manifestPolicyId = String(session.cpc_id ?? session.policy_id ?? snapshot.cpc_id ?? '').trim();
    if (!manifestPolicyId) {
      throw Object.assign(new Error('missing manifest policy id'), { code: 'cms.policy.id.missing' });
    }
    const { manifest, json, manifest_sha256 } = await buildMasterManifest({
      session,
      graph_sha256: render.graph_sha256,
      policy: {
        policy_id: manifestPolicyId,
        working_space: workingSpace,
        source_profile_sha256: null,
      },
      output: {
        object_key: outKey,
        sha256,
        bytes,
        w: width,
        h: height,
        dpi_x: dpiX,
        dpi_y: dpiY,
        icc_profile_sha256: iccSha,
      },
    });

    let attestationId: string | null = null;
    if (ctx.attestations?.create) {
      const attestation = await ctx.attestations.create({
        kind: 'cms.master_manifest.attest',
        subject_type: 'cms_session',
        subject_id: session.id,
        canonical_json: {
          manifest_sha256,
          session_id: session.id,
          graph_sha256: render.graph_sha256,
          out_sha256: sha256,
        },
        evidence_json: manifest,
      });
      attestationId = attestation.id;
    }

    const manifestId = id('cmm');
    ctx.db.prepare(WSQL.insertManifest).run(
      manifestId,
      session.id,
      render.graph_sha256,
      json,
      manifest_sha256,
      attestationId,
      nowIso(),
      manifest.engine.cms_engine_build_id,
      manifest.engine.cms_worker_version,
      manifest.engine.runtime.sharp,
      manifest.engine.runtime.node,
    );

    await emit(ctx, 'cms.render.succeeded', {
      session_id: session.id,
      render_id: renderId,
      kind: 'master',
      out_object_key: outKey,
      out_sha256: sha256,
      manifest_id: manifestId,
      manifest_sha256,
      attestation_id: attestationId,
    });
    return;
  }

  if (render.kind === 'proof') {
    const { iccSha, workingSpace, snapshot } = await lookupApprovedOutputIccShaFromSession(ctx, session);
    const dstIccBytes = await loadIccBytesBySha(ctx, iccSha);

    // Load the working-space ICC (AdobeRGB1998) for the source side of the transform.
    let srcIccBytes: Buffer;
    const srcSha = String(snapshot.source_profile_sha256 ?? '').toLowerCase();
    if (/^[a-f0-9]{64}$/.test(srcSha)) {
      srcIccBytes = await loadIccBytesBySha(ctx, srcSha);
    } else {
      srcIccBytes = dstIccBytes;
    }

    const drift = maybeDetectCpcDrift(ctx, session, snapshot);
    if (drift.drift) {
      ctx.logger?.warn?.(
        { session_id: session.id, cpc_id: session.cpc_id ?? snapshot.cpc_id ?? null, reason: drift.reason },
        'CMS CPC drift detected on proof render; using session snapshot',
      );
      await emit(ctx, 'cms.session.cpc_drift', {
        session_id: session.id,
        cpc_id: session.cpc_id ?? snapshot.cpc_id ?? null,
        reason: drift.reason,
      });
    }

    // ── Engine kernel v1: unified proof render pipeline ──
    const result = await renderProof({
      sourceBytes,
      graphJson: graphRow.graph_json,
      cpcSnapshot: snapshot,
      srcIccBytes,
      dstIccBytes,
      renderProfile: ENGINE_PROOF_V1,
    });

    const outKey = `cms/${session.id}/proof/${fpCtx.render_fingerprint_sha256}.tiff`;

    // Upload the rendered TIFF artifact
    const outBuffer = result.tiffBuffer;
    const sha256 = result.sha256;
    const bytes = outBuffer.length;

    if (typeof ctx.objectStorage.putImmutableBuffer === 'function') {
      await ctx.objectStorage.putImmutableBuffer({
        objectKey: outKey,
        data: outBuffer,
        expectedSha256: sha256,
        contentType: 'image/tiff',
      });
    } else if (typeof ctx.objectStorage.putObjectStream === 'function') {
      async function* yieldBuffer(): AsyncIterable<Uint8Array> {
        yield outBuffer;
      }
      await ctx.objectStorage.putObjectStream(outKey, yieldBuffer());
    } else {
      throw Object.assign(new Error('objectStorage uploader not implemented'), {
        code: 'cms.object_storage.uploader.not_implemented',
      });
    }

    ctx.db.prepare(WSQL.markSucceeded).run(
      nowIso(),
      outKey,
      sha256,
      bytes,
      result.width,
      result.height,
      ENGINE_PROOF_V1.dpiX,
      ENGINE_PROOF_V1.dpiY,
      iccSha,
      renderId,
    );

    // ── Governance gate: verify fingerprint on render completion ──
    try {
      const recomputedFp = buildRenderFingerprint({
        input_sha256: String(session.input_sha256 ?? ''),
        graph_sha256: String(render.graph_sha256 ?? ''),
        cpc_snapshot_sha256: String(session.cpc_snapshot_sha256 ?? '').toLowerCase(),
        kind: 'proof',
        preview_size: null,
        export_spec_sha256: null,
        engine_build_id: String(render.engine_build_id ?? 'dev').trim() || 'dev',
        worker_version: String(render.worker_version ?? 'v1').trim() || 'v1',
      });

      if (recomputedFp !== fpCtx.render_fingerprint_sha256) {
        ctx.logger?.warn?.(
          {
            render_id: renderId,
            expected: fpCtx.render_fingerprint_sha256,
            recomputed: recomputedFp,
          },
          'Post-render fingerprint mismatch — creating incident',
        );

        try {
          ctx.db.prepare(`
            INSERT INTO cms_incidents (id, session_id, severity, kind, description, created_at)
            VALUES (?, ?, 'critical', 'render_fingerprint_drift', ?, ?)
          `).run(
            `cmi_${crypto.randomUUID()}`,
            session.id,
            `Post-render fingerprint mismatch on render ${renderId}: expected ${fpCtx.render_fingerprint_sha256}, got ${recomputedFp}`,
            nowIso(),
          );
        } catch {
          // Don't fail the render for incident creation failures
        }
      }
    } catch (fpError: unknown) {
      ctx.logger?.warn?.(
        { render_id: renderId, error: fpError instanceof Error ? fpError.message : String(fpError) },
        'Post-render fingerprint verification skipped',
      );
    }

    ctx.logger?.info?.(
      {
        render_id: renderId,
        session_id: session.id,
        icc_transformed: result.iccTransformed,
        working_space: workingSpace,
        profile: ENGINE_PROOF_V1.id,
        canonical_recipe_hash: result.canonicalRecipeHash,
      },
      'CMS proof render succeeded (engine kernel v1)',
    );

    await emit(ctx, 'cms.render.succeeded', {
      session_id: session.id,
      render_id: renderId,
      kind: 'proof',
      out_object_key: outKey,
      out_sha256: sha256,
      icc_transformed: result.iccTransformed,
      render_profile: ENGINE_PROOF_V1.id,
      canonical_recipe_hash: result.canonicalRecipeHash,
    });
    return;
  }

  throw Object.assign(new Error(`unknown render kind: ${String(render.kind)}`), {
    code: 'cms.render.kind.invalid',
  });
}

async function emit(
  ctx: CmsWorkerContext,
  type: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (!ctx.pubsub?.publish) return;

  const event = { type, ...payload, at: nowIso() };

  await ctx.pubsub.publish('admin:cms', event).catch(() => {});

  const sessionId = payload.session_id;
  if (typeof sessionId === 'string' && sessionId.length > 0) {
    await ctx.pubsub.publish(`admin:cms:sessions:${sessionId}`, event).catch(() => {});
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertRenderFingerprintImmutability(
  render: any,
  session: any,
): {
  render_fingerprint_sha256: string;
  preview_size: 1024 | 2048;
} {
  const rowFingerprint = String(render?.render_fingerprint_sha256 ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(rowFingerprint)) {
    throw Object.assign(new Error('render missing fingerprint'), { code: 'cms.render.fingerprint.missing' });
  }

  const cpcSnapshotSha = String(session?.cpc_snapshot_sha256 ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cpcSnapshotSha)) {
    throw Object.assign(
      new Error('session missing cpc snapshot sha'),
      { code: 'cms.session.cpc_snapshot.missing' },
    );
  }

  const engineBuildId = String(render?.engine_build_id ?? 'dev').trim() || 'dev';
  const workerVersion = String(render?.worker_version ?? 'v1').trim() || 'v1';

  let expectedFingerprint: string;
  let previewSize: 1024 | 2048 = 1024;

  if (render.kind === 'preview') {
    const rowPreviewSize = Number(render.preview_size ?? 1024);
    if (rowPreviewSize !== 1024 && rowPreviewSize !== 2048) {
      throw Object.assign(new Error(`invalid preview_size: ${String(render.preview_size)}`), {
        code: 'cms.render.preview_size.invalid',
      });
    }
    previewSize = rowPreviewSize;
    expectedFingerprint = buildRenderFingerprint({
      input_sha256: String(session.input_sha256 ?? ''),
      graph_sha256: String(render.graph_sha256 ?? ''),
      cpc_snapshot_sha256: cpcSnapshotSha,
      kind: 'preview',
      preview_size: previewSize,
      export_spec_sha256: null,
      engine_build_id: engineBuildId,
      worker_version: workerVersion,
    });
  } else if (render.kind === 'master') {
    expectedFingerprint = buildRenderFingerprint({
      input_sha256: String(session.input_sha256 ?? ''),
      graph_sha256: String(render.graph_sha256 ?? ''),
      cpc_snapshot_sha256: cpcSnapshotSha,
      kind: 'master',
      preview_size: null,
      export_spec_sha256: String(render.export_spec_sha256 ?? ''),
      engine_build_id: engineBuildId,
      worker_version: workerVersion,
    });
  } else if (render.kind === 'proof') {
    expectedFingerprint = buildRenderFingerprint({
      input_sha256: String(session.input_sha256 ?? ''),
      graph_sha256: String(render.graph_sha256 ?? ''),
      cpc_snapshot_sha256: cpcSnapshotSha,
      kind: 'proof',
      preview_size: null,
      export_spec_sha256: null,
      engine_build_id: engineBuildId,
      worker_version: workerVersion,
    });
  } else {
    throw Object.assign(new Error(`unknown render kind: ${String(render.kind)}`), {
      code: 'cms.render.kind.invalid',
    });
  }

  if (expectedFingerprint !== rowFingerprint) {
    throw Object.assign(
      new Error('render fingerprint changed between attempts'),
      { code: 'cms.render.fingerprint.mismatch' },
    );
  }

  return { render_fingerprint_sha256: rowFingerprint, preview_size: previewSize };
}

function parseMasterExportSpec(render: any): {
  dpiX: number;
  dpiY: number;
  embedIccSha: string | null;
  colorSpace: 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB' | null;
} {
  const out = {
    dpiX: 300,
    dpiY: 300,
    embedIccSha: null as string | null,
    colorSpace: null as 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB' | null,
  };

  const raw = typeof render?.export_spec_json === 'string' ? render.export_spec_json : '';
  if (!raw.trim()) return out;

  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('invalid export_spec_json'), {
      code: 'cms.export_spec.invalid_json',
    });
  }

  if (!parsed || typeof parsed !== 'object') {
    throw Object.assign(new Error('invalid export_spec payload'), {
      code: 'cms.export_spec.invalid_shape',
    });
  }

  const dpi = parsed.dpi;
  if (dpi && typeof dpi === 'object') {
    const x = Number((dpi as { x?: unknown }).x);
    const y = Number((dpi as { y?: unknown }).y);
    if (Number.isFinite(x) && x > 0) out.dpiX = x;
    if (Number.isFinite(y) && y > 0) out.dpiY = y;
  }

  const embedIccShaRaw = typeof parsed.embed_icc_profile_sha256 === 'string'
    ? parsed.embed_icc_profile_sha256.trim().toLowerCase()
    : '';
  if (embedIccShaRaw) {
    if (!/^[a-f0-9]{64}$/.test(embedIccShaRaw)) {
      throw Object.assign(new Error('export_spec embed_icc_profile_sha256 invalid'), {
        code: 'cms.export_spec.icc_sha.invalid',
      });
    }
    out.embedIccSha = embedIccShaRaw;
  }

  const colorSpaceRaw = String(parsed.color_space ?? '').trim();
  if (colorSpaceRaw === 'AdobeRGB1998' || colorSpaceRaw === 'sRGB' || colorSpaceRaw === 'ProPhotoRGB') {
    out.colorSpace = colorSpaceRaw;
  }

  return out;
}

async function readObjectBytes(ctx: CmsWorkerContext, objectKey: string): Promise<Buffer> {
  if (typeof ctx.objectStorage.getObjectBytes === 'function') {
    return ctx.objectStorage.getObjectBytes(objectKey);
  }

  if (typeof ctx.objectStorage.readObjectBuffer === 'function') {
    return ctx.objectStorage.readObjectBuffer({ objectKey, legacyFilePath: null });
  }

  throw Object.assign(
    new Error('objectStorage reader not implemented'),
    { code: 'cms.object_storage.reader.not_implemented' },
  );
}

async function uploadAndHash(
  ctx: CmsWorkerContext,
  objectKey: string,
  chunks: AsyncIterable<Uint8Array>,
  contentType: string,
): Promise<{ sha256: string; bytes: number }> {
  if (typeof ctx.objectStorage.putObjectStream === 'function') {
    const [uploadChunks, hashChunks] = tee(chunks);
    await ctx.objectStorage.putObjectStream(objectKey, uploadChunks);
    return sha256OfStream(hashChunks);
  }

  if (typeof ctx.objectStorage.putImmutableBuffer === 'function') {
    const parts: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of chunks) {
      const b = Buffer.from(chunk);
      parts.push(b);
      bytes += b.byteLength;
    }
    const data = Buffer.concat(parts);
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');

    await ctx.objectStorage.putImmutableBuffer({
      objectKey,
      data,
      expectedSha256: sha256,
      contentType,
    });

    return { sha256, bytes };
  }

  throw Object.assign(
    new Error('objectStorage uploader not implemented'),
    { code: 'cms.object_storage.uploader.not_implemented' },
  );
}

/**
 * Resolve output ICC from immutable session CPC snapshot.
 * Snapshot hash must match the stored digest to prevent tampering.
 */
async function lookupApprovedOutputIccShaFromSession(
  ctx: CmsWorkerContext,
  session: any,
): Promise<{
  iccSha: string;
  workingSpace: 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB';
  snapshot: {
    cpc_id?: string;
    output_profile_sha256: string;
    working_space: string;
    source_profile_sha256?: string;
  };
}> {
  if (!session?.cpc_snapshot_json || !session?.cpc_snapshot_sha256) {
    throw Object.assign(
      new Error('missing CPC snapshot on session'),
      { code: 'cms.session.cpc_snapshot.missing' },
    );
  }

  const snapshotJson = String(session.cpc_snapshot_json);
  const expectedSha = String(session.cpc_snapshot_sha256).toLowerCase();
  const computedSha = crypto.createHash('sha256').update(Buffer.from(snapshotJson, 'utf8')).digest('hex');

  if (computedSha !== expectedSha) {
    throw Object.assign(
      new Error('CPC snapshot sha mismatch'),
      { code: 'cms.session.cpc_snapshot.tampered' },
    );
  }

  let snapshot: any;
  try {
    snapshot = JSON.parse(snapshotJson);
  } catch {
    throw Object.assign(new Error('invalid CPC snapshot json'), { code: 'cms.session.cpc_snapshot.invalid' });
  }

  const iccSha = String(snapshot?.output_profile_sha256 ?? '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(iccSha)) {
    throw Object.assign(
      new Error('snapshot missing output_profile_sha256'),
      { code: 'cms.session.cpc_snapshot.invalid' },
    );
  }

  const workingSpaceRaw = String(snapshot?.working_space ?? '');
  const workingSpace = (
    workingSpaceRaw === 'AdobeRGB1998'
    || workingSpaceRaw === 'sRGB'
    || workingSpaceRaw === 'ProPhotoRGB'
  )
    ? workingSpaceRaw
    : 'AdobeRGB1998';

  let profileRow: any;
  try {
    profileRow = ctx.db.prepare(`
      SELECT sha256, approval_state
      FROM profiles
      WHERE sha256 = ?
    `).get(iccSha);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (/no such table/i.test(message)) {
      throw Object.assign(new Error('Profile registry not initialized'), { code: 'cms.icc.registry.unavailable' });
    }
    throw error;
  }

  if (!profileRow) {
    throw Object.assign(new Error('output ICC not found'), { code: 'cms.icc.not_found' });
  }
  if (profileRow.approval_state !== 'approved') {
    throw Object.assign(new Error('output ICC not approved'), { code: 'cms.icc.not_approved' });
  }

  return { iccSha, workingSpace, snapshot };
}

/**
 * Hook 2 (required): resolve ICC sha256 -> ICC profile bytes.
 * Must read from approved profile registry/object storage.
 */
async function loadIccBytesBySha(
  ctx: CmsWorkerContext,
  iccSha256: string,
): Promise<Buffer> {
  const normalized = String(iccSha256 || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) {
    throw Object.assign(new Error('ICC sha256 invalid'), { code: 'cms.icc.sha.invalid' });
  }

  let profileRow: any;
  try {
    profileRow = ctx.db.prepare(`
      SELECT sha256, object_key, approval_state, kind
      FROM profiles
      WHERE sha256 = ?
    `).get(normalized);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (/no such table/i.test(message)) {
      throw Object.assign(new Error('Profile registry not initialized'), { code: 'cms.icc.registry.unavailable' });
    }
    throw error;
  }

  if (!profileRow) {
    throw Object.assign(new Error('ICC profile not found'), { code: 'cms.icc.not_found' });
  }
  if (profileRow.approval_state !== 'approved') {
    throw Object.assign(new Error('ICC profile not approved'), { code: 'cms.icc.not_approved' });
  }
  if (!String(profileRow.kind || '').startsWith('icc')) {
    throw Object.assign(new Error('profile kind not ICC'), { code: 'cms.icc.kind.invalid' });
  }

  return readObjectBytes(ctx, String(profileRow.object_key));
}

function maybeDetectCpcDrift(
  ctx: CmsWorkerContext,
  session: any,
  snapshot: { cpc_id?: string; output_profile_sha256: string; working_space: string; source_profile_sha256?: string },
): { drift: boolean; reason?: string } {
  const cpcId = String(session?.cpc_id ?? snapshot.cpc_id ?? session?.policy_id ?? '').trim();
  if (!cpcId) return { drift: true, reason: 'cpc.missing' };

  try {
    const current = ctx.db.prepare(`
      SELECT working_space, output_profile_sha256, approval_state, approved_at
      FROM cpc
      WHERE id = ?
    `).get(cpcId) as {
      working_space?: string;
      output_profile_sha256?: string;
      approval_state?: string;
      approved_at?: string | null;
    } | undefined;

    if (!current) {
      return { drift: true, reason: 'cpc.missing' };
    }

    const drift = String(current.working_space ?? '') !== String(snapshot.working_space ?? '')
      || String(current.output_profile_sha256 ?? '').toLowerCase() !== String(snapshot.output_profile_sha256 ?? '').toLowerCase()
      || String(current.approval_state ?? '') !== 'approved';

    if (drift) {
      return { drift: true, reason: 'cpc.changed' };
    }

    return { drift: false };
  } catch {
    return { drift: true, reason: 'cpc.snapshot.invalid' };
  }
}
