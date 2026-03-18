import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'crypto';
import { buildServer } from '../../dist-app/server.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';
import { generateToken } from '../../dist-app/auth/token.js';
import ObjectStorageService, { computeBufferHashes } from '../../dist-app/services/objectStorage.js';

describe('Trust Boundary Chain E2E', () => {
  const envKeys = [
    'NODE_ENV',
    'DB_PATH',
    'DATABASE_PATH',
    'MEDIA_STORAGE_PROVIDER',
    'MEDIA_STORAGE_PATH',
    'MEDIA_STORAGE_BUCKET',
    'MEDIA_SIGNING_SECRET',
    'JWT_SECRET',
    'PUBLIC_VERIFY_BASE_URL'
  ] as const;

  const envBackup = new Map<string, string | undefined>();
  let tempRoot = '';
  let app: any;

  before(async () => {
    for (const key of envKeys) {
      envBackup.set(key, process.env[key]);
    }

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'arc-trust-chain-'));
    process.env.NODE_ENV = 'test';
    process.env.DB_PATH = path.join(tempRoot, 'arc.sqlite');
    process.env.MEDIA_STORAGE_PROVIDER = 'filesystem';
    process.env.MEDIA_STORAGE_PATH = path.join(tempRoot, 'objects');
    process.env.MEDIA_STORAGE_BUCKET = 'test-bucket';
    process.env.MEDIA_SIGNING_SECRET = 'arc-trust-chain-test-media-signing-secret-1234567890';
    process.env.JWT_SECRET = 'arc-trust-chain-test-jwt-secret-1234567890';
    process.env.PUBLIC_VERIFY_BASE_URL = 'http://127.0.0.1:3000';

    app = await buildServer();
  });

  after(async () => {
    if (app) {
      await app.close();
    }

    for (const [key, value] of envBackup.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }

    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('completes ingest -> signed access -> certify -> archive -> PDF -> public verify chain', async () => {
    const db = (app as any).db;
    const now = new Date().toISOString();

    const creatorId = `creator-${randomUUID()}`;
    const technicianId = `tech-${randomUUID()}`;
    const masterId = `master-${randomUUID()}`;
    const captureSessionId = `capture-${randomUUID()}`;
    const mediaFileId = `media-${randomUUID()}`;
    const assetFileId = `asset-${randomUUID()}`;

    db.prepare(`
      INSERT INTO people (
        person_id, identity_type, full_name, email, verified, tier, created_at, updated_at, wallet_address
      ) VALUES (?, 'artist', 'Creator E2E', 'creator-e2e@example.org', 1, 'established', ?, ?, ?)
    `).run(creatorId, now, now, '0x1234567890abcdef1234567890abcdef12345678');

    db.prepare(`
      INSERT INTO people (
        person_id, identity_type, full_name, email, verified, tier, created_at, updated_at
      ) VALUES (?, 'lab_technician', 'Lab Tech E2E', 'tech-e2e@example.org', 1, 'established', ?, ?)
    `).run(technicianId, now, now);

    const sourceBuffer = Buffer.from('trust-chain-master-source-buffer-v1');
    const hashes = computeBufferHashes(sourceBuffer);

    db.prepare(`
      INSERT INTO master_assets (
        master_id, title, creator_person_id, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at, asset_digest, asset_kind, is_certified
      ) VALUES (?, 'Trust Boundary Piece', ?, 'era1', 'captured', 'active_circulation', ?, ?, ?, ?, 'master_capture', 0)
    `).run(masterId, creatorId, hashes.sha256, now, now, hashes.sha256);

    db.prepare(`
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type, equipment_manifest,
        color_calibration_id, raw_file_count, processed_file_count, status, started_at, completed_at, notes, created_at
      ) VALUES (?, ?, ?, 'museum_grade', ?, 'calib-e2e', 1, 1, 'approved', ?, ?, 'ready', ?)
    `).run(
      captureSessionId,
      masterId,
      technicianId,
      JSON.stringify({
        camera: 'Phase One XF',
        lens: '80mm',
        color_checker: 'X-Rite ColorChecker Classic',
        color_profile: 'Adobe RGB'
      }),
      now,
      now,
      now
    );

    db.prepare(`
      INSERT INTO qc_checkpoints (
        checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, notes, created_at
      ) VALUES (?, ?, ?, 'color_accuracy', 1, 97, 'pass', ?)
    `).run(`qc-${randomUUID()}`, captureSessionId, technicianId, now);

    const sourcePath = path.join(tempRoot, `source-${assetFileId}.tiff`);
    await fs.writeFile(sourcePath, sourceBuffer);

    db.prepare(`
      INSERT INTO asset_files (
        file_id, master_id, session_id, file_role, file_path, file_size_bytes,
        resolution, color_profile, content_hash_sha256, content_hash_sha512, is_deprecated, uploaded_at
      ) VALUES (?, ?, ?, 'tiff_master', ?, ?, '8192x5464', 'Adobe RGB', ?, ?, 0, ?)
    `).run(assetFileId, masterId, captureSessionId, sourcePath, sourceBuffer.length, hashes.sha256, hashes.sha512, now);

    const storage = ObjectStorageService.fromEnv();
    const objectKey = storage.buildContentAddressedKey(hashes.sha256, 'trust-master.tiff', 'image/tiff', 'masters');
    const storedRef = await storage.putImmutableBuffer({
      objectKey,
      data: sourceBuffer,
      expectedSha256: hashes.sha256
    });

    db.prepare(`
      INSERT INTO media_files (
        file_id, original_filename, stored_filename, mime_type,
        file_size_bytes, file_path, uploaded_at,
        storage_provider, bucket_name, object_key, storage_etag,
        content_hash_sha256, content_hash_sha512,
        source_file_id, derivative_kind,
        is_immutable, retention_mode,
        is_deprecated, deprecated_at, deprecated_by_file_id, deprecation_reason, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'mutable', 0, NULL, NULL, NULL, ?)
    `).run(
      mediaFileId,
      'trust-master.tiff',
      path.basename(objectKey),
      'image/tiff',
      sourceBuffer.length,
      storedRef.filePath || sourcePath,
      now,
      storedRef.provider,
      storedRef.bucketName,
      storedRef.objectKey,
      storedRef.etag,
      hashes.sha256,
      hashes.sha512,
      null,
      null,
      now
    );

    db.prepare(`
      INSERT INTO master_asset_media (attachment_id, master_id, file_id, media_role, created_at)
      VALUES (?, ?, ?, 'primary', ?)
    `).run(`attach-${randomUUID()}`, masterId, mediaFileId, now);

    const mediaReadToken = generateToken(
      technicianId,
      [CAPABILITIES.OPS_MEDIA_READ],
      ['operator'],
      'established',
      'tech-e2e@example.org'
    );

    const signedUrlRes = await app.inject({
      method: 'POST',
      url: `/v1/ops/media/${mediaFileId}/signed-url`,
      headers: { authorization: `Bearer ${mediaReadToken}` },
      payload: {
        disposition: 'inline',
        expires_in_seconds: 600
      }
    });
    assert.equal(signedUrlRes.statusCode, 200, signedUrlRes.body);

    const signedData = signedUrlRes.json() as any;
    const signedUrl = signedData?.data?.signed_url;
    assert.ok(typeof signedUrl === 'string' && signedUrl.startsWith('/v1/public/media/'));

    const publicMediaRes = await app.inject({
      method: 'GET',
      url: signedUrl
    });
    assert.equal(publicMediaRes.statusCode, 200, publicMediaRes.body);
    assert.equal(String(publicMediaRes.headers['content-length']), String(sourceBuffer.length));

    const certifyToken = generateToken(
      technicianId,
      [CAPABILITIES.OPS_CERTIFICATIONS_CREATE],
      ['lab_technician'],
      'established',
      'tech-e2e@example.org'
    );

    const issueCertRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/certifications',
      headers: { authorization: `Bearer ${certifyToken}` },
      payload: {
        master_id: masterId,
        light_temperature: 5200,
        color_profile: 'Adobe RGB',
        camera_system: 'Phase One XF',
        lens_spec: '80mm',
        polarization_applied: true,
        dynamic_range_stops: 15,
        color_accuracy_delta_e: 1.8,
        resolution_ppi: 600,
        sharpness_score: 95,
        grain_preservation_score: 93,
        print_authorized: true,
        max_edition_size: 50,
        commercial_license_eligible: true
      }
    });
    assert.equal(issueCertRes.statusCode, 200, issueCertRes.body);
    const issueData = issueCertRes.json() as any;
    const certificateId = issueData?.data?.certificateId;
    const certificateNumber = issueData?.data?.certificateNumber;
    assert.ok(typeof certificateId === 'string' && certificateId.length > 0);
    assert.ok(typeof certificateNumber === 'string' && certificateNumber.length > 0);

    const archiveAdminToken = generateToken(
      technicianId,
      [CAPABILITIES.OPS_ARCHIVE_ADMIN],
      ['operator'],
      'established',
      'tech-e2e@example.org'
    );

    const fingerprintRes = await app.inject({
      method: 'POST',
      url: `/v1/ops/master-assets/${masterId}/calculate-fingerprint`,
      headers: { authorization: `Bearer ${archiveAdminToken}` }
    });
    assert.equal(fingerprintRes.statusCode, 200, fingerprintRes.body);
    const fingerprintData = fingerprintRes.json() as any;
    assert.equal(fingerprintData?.data?.content_fingerprint, hashes.sha256);

    const archiveRes = await app.inject({
      method: 'POST',
      url: `/v1/ops/master-assets/${masterId}/archive`,
      headers: { authorization: `Bearer ${archiveAdminToken}` },
      payload: { notes: 'e2e archival lock' }
    });
    assert.equal(archiveRes.statusCode, 200, archiveRes.body);

    const certReadToken = generateToken(
      technicianId,
      [CAPABILITIES.OPS_CERTIFICATIONS_READ],
      ['auditor'],
      'established',
      'tech-e2e@example.org'
    );

    const pdfRes = await app.inject({
      method: 'GET',
      url: `/v1/ops/certifications/${certificateId}/pdf`,
      headers: { authorization: `Bearer ${certReadToken}` }
    });
    assert.equal(pdfRes.statusCode, 200, pdfRes.body);
    assert.equal(pdfRes.headers['content-type'], 'application/pdf');
    assert.ok(pdfRes.body.startsWith('%PDF-1.4'));

    const verifyRes = await app.inject({
      method: 'GET',
      url: `/v1/public/verify-certificate?certificate_number=${encodeURIComponent(certificateNumber)}`
    });
    assert.equal(verifyRes.statusCode, 200, verifyRes.body);

    const verifyData = verifyRes.json() as any;
    assert.equal(verifyData.valid, true);
    assert.equal(verifyData.binding?.asset_digest_sha256, hashes.sha256);
    assert.equal(verifyData.binding?.digest_alignment, true);
    assert.equal(verifyData.provenance_chain?.archive_state?.is_archived, true);
    assert.equal(verifyData.provenance_chain?.archive_state?.content_fingerprint, hashes.sha256);
  });
});
