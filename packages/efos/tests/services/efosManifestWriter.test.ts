/**
 * ManifestWriter — test suite
 *
 * Covers:
 *   createManifest:
 *     - Returns deterministic manifest_id
 *     - Inserts correct header row in efos_print_manifests
 *     - Updates efos_print_jobs.manifest_id
 *     - Stores render_snapshot_json when provided
 *     - Computes tile_count from tiles_x * tiles_y
 *
 *   appendManifestTile:
 *     - Inserts tile record with correct fields
 *     - Constraint error on duplicate (manifest_id, tile_index)
 *
 *   setTransportOptionsHash:
 *     - Returns deterministic hash
 *     - Updates efos_print_manifests.transport_options_hash
 *     - Updates efos_print_jobs.transport_options_hash
 *
 *   finalizeManifest:
 *     - Sets merkle_root, pdf_sha256 on manifest row
 *     - Composes valid manifest_json document
 *     - All required top-level keys present in document
 *     - Updates job columns (merkle_root, pdf_sha256)
 *     - Sets finalized_at timestamp
 *     - manifest_hash is sha256 of manifest_json
 *
 *   Integration:
 *     - Full lifecycle: create → append N tiles → Merkle → finalize → verify
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { migrate } from '../../../../src/db/migrate.js';
import {
  createManifest,
  appendManifestTile,
  setTransportOptionsHash,
  finalizeManifest,
} from '../../src/services/efosManifestWriter.js';
import { MerkleAccumulator } from '../../src/services/efosMerkleAccumulator.js';

// ── Helpers ─────────────────────────────────────────────────────────

let db: any;

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function stableStringify(obj: unknown): string {
  return JSON.stringify(sortDeep(obj));
}

function sortDeep(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sortDeep);
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>).sort();
  for (const key of keys) {
    sorted[key] = sortDeep((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

/** Seed a minimal print job row for FK satisfaction. */
function seedJob(jobId: string): void {
  db.prepare(`
    INSERT INTO efos_transport_profiles (
      transport_profile_id, printer_model, driver, connection,
      media_key, dpi_x, dpi_y, profile_hash,
      status, created_at, updated_at
    ) VALUES (
      'tp-001', 'Epson P5370', 'ipp', 'cups',
      'hahnemuhle_photo_rag_308', 360, 360, 'ph-' || lower(hex(randomblob(16))),
      'active', datetime('now'), datetime('now')
    )
  `).run();

  db.prepare(`
    INSERT INTO efos_print_jobs (
      job_id, input_sha256, job_spec_hash,
      dpi_x, dpi_y, width_px, height_px, tile_size,
      engine_build_id, transport_profile_id,
      status, created_at, updated_at
    ) VALUES (
      ?, 'abc123', 'spec-hash-001',
      360, 360, 7200, 4800, 512,
      'engine-v1', 'tp-001',
      'queued', datetime('now'), datetime('now')
    )
  `).run(jobId);
}

const JOB_ID = 'job-test-001';
const RENDER_SNAPSHOT_HASH = sha256Hex('render-snapshot-data');
const INPUT_SHA256 = sha256Hex('source-file-bytes');

function defaultCreateArgs() {
  return {
    job_id: JOB_ID,
    render_snapshot_hash: RENDER_SNAPSHOT_HASH,
    input_sha256: INPUT_SHA256,
    raster_width_px: 7200,
    raster_height_px: 4800,
    tile_w: 512,
    tile_h: 512,
    tiles_x: 15,
    tiles_y: 10,
    transport_profile_id: 'tp-001',
    cups_queue: 'EpsonP5370',
  };
}

// ── Setup ───────────────────────────────────────────────────────────

before(() => {
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => db.close());

beforeEach(() => {
  db.prepare('DELETE FROM efos_print_manifest_tiles').run();
  db.prepare('DELETE FROM efos_print_manifests').run();
  db.prepare('DELETE FROM efos_print_jobs').run();
  db.prepare('DELETE FROM efos_transport_profiles').run();
  seedJob(JOB_ID);
});

// ── createManifest Tests ────────────────────────────────────────────

describe('createManifest', () => {
  it('returns deterministic manifest_id based on job_id + render_snapshot_hash', () => {
    const args = defaultCreateArgs();
    const manifestId = createManifest(db, args);

    const expected = 'm_' + sha256Hex(JOB_ID + ':' + RENDER_SNAPSHOT_HASH).slice(0, 16);
    assert.equal(manifestId, expected);
  });

  it('inserts correct header row in efos_print_manifests', () => {
    const args = defaultCreateArgs();
    const manifestId = createManifest(db, args);

    const row = db.prepare('SELECT * FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.ok(row, 'manifest row should exist');
    assert.equal(row.job_id, JOB_ID);
    assert.equal(row.manifest_version, 'efos.print_manifest.v1');
    assert.equal(row.render_snapshot_hash, RENDER_SNAPSHOT_HASH);
    assert.equal(row.input_sha256, INPUT_SHA256);
    assert.equal(row.raster_width_px, 7200);
    assert.equal(row.raster_height_px, 4800);
    assert.equal(row.tile_w, 512);
    assert.equal(row.tile_h, 512);
    assert.equal(row.tiles_x, 15);
    assert.equal(row.tiles_y, 10);
    assert.equal(row.tile_order, 'row_major_ty_tx');
    assert.equal(row.leaf_hash_alg, 'sha256');
    assert.equal(row.merkle_hash_alg, 'sha256');
    assert.equal(row.transport_profile_id, 'tp-001');
    assert.equal(row.cups_queue, 'EpsonP5370');
    // Progressive fields are null initially
    assert.equal(row.merkle_root_sha256, null);
    assert.equal(row.pdf_sha256, null);
    assert.equal(row.transport_options_hash, null);
    assert.equal(row.finalized_at, null);
  });

  it('updates efos_print_jobs.manifest_id', () => {
    const args = defaultCreateArgs();
    const manifestId = createManifest(db, args);

    const job = db.prepare('SELECT manifest_id FROM efos_print_jobs WHERE job_id = ?').get(JOB_ID);
    assert.equal(job.manifest_id, manifestId);
  });

  it('stores render_snapshot_json when provided', () => {
    const snapshot = { dpi: 360, color: 'srgb' };
    const args = { ...defaultCreateArgs(), render_snapshot_json: JSON.stringify(snapshot) };
    const manifestId = createManifest(db, args);

    const row = db.prepare('SELECT render_snapshot_json FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.equal(row.render_snapshot_json, JSON.stringify(snapshot));
  });

  it('computes tile_count from tiles_x * tiles_y', () => {
    const args = defaultCreateArgs();
    const manifestId = createManifest(db, args);

    const row = db.prepare('SELECT tile_count FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.equal(row.tile_count, 150); // 15 * 10
  });
});

// ── appendManifestTile Tests ────────────────────────────────────────

describe('appendManifestTile', () => {
  it('inserts tile record with correct fields', () => {
    const manifestId = createManifest(db, defaultCreateArgs());
    const tileSha = sha256Hex('tile-0-data');

    appendManifestTile(db, {
      manifest_id: manifestId,
      tile_index: 0,
      ty: 0,
      tx: 0,
      tile_w: 512,
      tile_h: 512,
      raster_byte_len: 786432,
      tile_sha256: tileSha,
    });

    const tile = db.prepare(
      'SELECT * FROM efos_print_manifest_tiles WHERE manifest_id = ? AND tile_index = ?',
    ).get(manifestId, 0);

    assert.ok(tile, 'tile row should exist');
    assert.equal(tile.ty, 0);
    assert.equal(tile.tx, 0);
    assert.equal(tile.tile_w, 512);
    assert.equal(tile.tile_h, 512);
    assert.equal(tile.raster_byte_len, 786432);
    assert.equal(tile.tile_sha256, tileSha);
    assert.ok(tile.created_at, 'created_at should be set');
  });

  it('constraint error on duplicate (manifest_id, tile_index)', () => {
    const manifestId = createManifest(db, defaultCreateArgs());
    const tileSha = sha256Hex('tile-0-data');

    const args = {
      manifest_id: manifestId,
      tile_index: 0,
      ty: 0,
      tx: 0,
      tile_w: 512,
      tile_h: 512,
      raster_byte_len: 786432,
      tile_sha256: tileSha,
    };

    appendManifestTile(db, args);
    assert.throws(() => appendManifestTile(db, args), /UNIQUE constraint failed|PRIMARY KEY/i);
  });
});

// ── setTransportOptionsHash Tests ───────────────────────────────────

describe('setTransportOptionsHash', () => {
  it('returns deterministic hash of canonicalized transport options', () => {
    const manifestId = createManifest(db, defaultCreateArgs());

    const hash = setTransportOptionsHash(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      lp_args: ['-o', 'media=Custom.18x24in', '-o', 'print-quality=5'],
      cups_queue: 'EpsonP5370',
    });

    // Compute expected: sha256(canonicalStringify({ cups_queue, lp_args }))
    const payload = {
      cups_queue: 'EpsonP5370',
      lp_args: ['-o', 'media=Custom.18x24in', '-o', 'print-quality=5'],
    };
    const expected = sha256Hex(stableStringify(payload));
    assert.equal(hash, expected);
    assert.equal(hash.length, 64);
  });

  it('updates efos_print_manifests.transport_options_hash', () => {
    const manifestId = createManifest(db, defaultCreateArgs());

    const hash = setTransportOptionsHash(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      lp_args: ['-o', 'media=Custom.18x24in'],
      cups_queue: 'EpsonP5370',
    });

    const row = db.prepare('SELECT transport_options_hash FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.equal(row.transport_options_hash, hash);
  });

  it('updates efos_print_jobs.transport_options_hash', () => {
    const manifestId = createManifest(db, defaultCreateArgs());

    const hash = setTransportOptionsHash(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      lp_args: ['-o', 'media=Custom.18x24in'],
      cups_queue: 'EpsonP5370',
    });

    const job = db.prepare('SELECT transport_options_hash FROM efos_print_jobs WHERE manifest_id = ?').get(manifestId);
    assert.equal(job.transport_options_hash, hash);
  });
});

// ── finalizeManifest Tests ──────────────────────────────────────────

describe('finalizeManifest', () => {
  function setupManifestWithTiles(): { manifestId: string; merkleRoot: string; pdfSha: string } {
    const manifestId = createManifest(db, defaultCreateArgs());

    // Append 4 tiles
    const acc = new MerkleAccumulator();
    for (let i = 0; i < 4; i++) {
      const tileSha = sha256Hex(`tile-${i}-raster-data`);
      appendManifestTile(db, {
        manifest_id: manifestId,
        tile_index: i,
        ty: Math.floor(i / 15),
        tx: i % 15,
        tile_w: 512,
        tile_h: 512,
        raster_byte_len: 786432,
        tile_sha256: tileSha,
      });
      acc.addLeafHex(tileSha);
    }

    setTransportOptionsHash(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      lp_args: ['-o', 'media=Custom.18x24in'],
      cups_queue: 'EpsonP5370',
    });

    return {
      manifestId,
      merkleRoot: acc.rootHex()!,
      pdfSha: sha256Hex('pdf-binary-data'),
    };
  }

  it('sets merkle_root_sha256 and pdf_sha256 on manifest row', () => {
    const { manifestId, merkleRoot, pdfSha } = setupManifestWithTiles();

    finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
    });

    const row = db.prepare('SELECT merkle_root_sha256, pdf_sha256 FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.equal(row.merkle_root_sha256, merkleRoot);
    assert.equal(row.pdf_sha256, pdfSha);
  });

  it('composes valid manifest_json document with all required keys', () => {
    const { manifestId, merkleRoot, pdfSha } = setupManifestWithTiles();

    const { manifest_json } = finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
      cups_job_id: 'cups-42',
      source_uri: 'file:///art/test.tif',
      lp_args: ['-o', 'media=Custom.18x24in'],
    });

    const doc = JSON.parse(manifest_json);

    // Top-level keys
    assert.equal(doc.schema, 'efos.print_manifest.v1');
    assert.equal(doc.manifest_id, manifestId);
    assert.equal(doc.job_id, JOB_ID);
    assert.equal(doc.render_snapshot_hash, RENDER_SNAPSHOT_HASH);

    // Input
    assert.equal(doc.input.sha256, INPUT_SHA256);
    assert.equal(doc.input.uri, 'file:///art/test.tif');

    // Raster
    assert.equal(doc.raster.width_px, 7200);
    assert.equal(doc.raster.height_px, 4800);
    assert.equal(doc.raster.format, 'rgb8_interleaved');
    assert.equal(doc.raster.byte_order, 'row_major_top_to_bottom');

    // Tiling
    assert.equal(doc.tiling.tile_w, 512);
    assert.equal(doc.tiling.tile_h, 512);
    assert.equal(doc.tiling.tiles_x, 15);
    assert.equal(doc.tiling.tiles_y, 10);
    assert.equal(doc.tiling.order, 'row_major_ty_tx');
    assert.equal(doc.tiling.tile_count, 150);

    // Hashing
    assert.equal(doc.hashing.leaf_hash_alg, 'sha256');
    assert.equal(doc.hashing.merkle_hash_alg, 'sha256');
    assert.equal(doc.hashing.merkle_root_sha256, merkleRoot);

    // Artifacts
    assert.equal(doc.artifacts.pdf_sha256, pdfSha);

    // Transport
    assert.equal(doc.transport.transport_profile_id, 'tp-001');
    assert.equal(doc.transport.cups_queue, 'EpsonP5370');
    assert.equal(doc.transport.cups_job_id, 'cups-42');
    assert.ok(doc.transport.transport_options_hash, 'transport_options_hash should be set');
    assert.deepEqual(doc.transport.lp_args, ['-o', 'media=Custom.18x24in']);

    // Timestamps
    assert.ok(doc.timestamps.created_at, 'created_at should be set');
    assert.ok(doc.timestamps.finalized_at, 'finalized_at should be set');
  });

  it('updates efos_print_jobs columns (merkle_root, pdf_sha256)', () => {
    const { manifestId, merkleRoot, pdfSha } = setupManifestWithTiles();

    finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
    });

    const job = db.prepare('SELECT merkle_root_sha256, pdf_sha256 FROM efos_print_jobs WHERE job_id = ?').get(JOB_ID);
    assert.equal(job.merkle_root_sha256, merkleRoot);
    assert.equal(job.pdf_sha256, pdfSha);
  });

  it('sets finalized_at timestamp on manifest row', () => {
    const { manifestId, merkleRoot, pdfSha } = setupManifestWithTiles();

    finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
    });

    const row = db.prepare('SELECT finalized_at FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.ok(row.finalized_at, 'finalized_at should be set');
  });

  it('manifest_hash is sha256 of manifest_json', () => {
    const { manifestId, merkleRoot, pdfSha } = setupManifestWithTiles();

    const { manifest_json, manifest_hash } = finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
    });

    const expected = sha256Hex(manifest_json);
    assert.equal(manifest_hash, expected);
  });

  it('persists manifest_hash on the manifest row', () => {
    const { manifestId, merkleRoot, pdfSha } = setupManifestWithTiles();

    const { manifest_hash } = finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
    });

    const row = db.prepare('SELECT manifest_hash FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.equal(row.manifest_hash, manifest_hash);
    assert.equal(row.manifest_hash.length, 64);
  });

  it('throws for non-existent manifest_id', () => {
    assert.throws(
      () =>
        finalizeManifest(db, {
          manifest_id: 'm_does_not_exist',
          job_id: JOB_ID,
          merkle_root_sha256: 'a'.repeat(64),
          pdf_sha256: 'b'.repeat(64),
        }),
      /Manifest not found/,
    );
  });
});

// ── Integration: Full Lifecycle ─────────────────────────────────────

describe('ManifestWriter full lifecycle', () => {
  it('create → append tiles → setTransportHash → finalize → verify document', () => {
    const manifestId = createManifest(db, {
      ...defaultCreateArgs(),
      render_snapshot_json: JSON.stringify({ dpi: 360, icc: 'sRGB' }),
    });

    // Append 6 tiles and accumulate Merkle
    const acc = new MerkleAccumulator();
    for (let i = 0; i < 6; i++) {
      const ty = Math.floor(i / 15);
      const tx = i % 15;
      const tileSha = sha256Hex(`raster-bytes-tile-${i}`);

      appendManifestTile(db, {
        manifest_id: manifestId,
        tile_index: i,
        ty,
        tx,
        tile_w: 512,
        tile_h: 512,
        raster_byte_len: 786432,
        tile_sha256: tileSha,
      });
      acc.addLeafHex(tileSha);
    }

    const merkleRoot = acc.rootHex()!;

    // Set transport options hash
    const transportHash = setTransportOptionsHash(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      lp_args: ['-o', 'media=Custom.18x24in', '-o', 'print-quality=5'],
      cups_queue: 'EpsonP5370',
    });

    // Finalize
    const pdfSha = sha256Hex('final-pdf-binary');
    const { manifest_json, manifest_hash } = finalizeManifest(db, {
      manifest_id: manifestId,
      job_id: JOB_ID,
      merkle_root_sha256: merkleRoot,
      pdf_sha256: pdfSha,
      cups_job_id: 'cups-99',
      source_uri: 'file:///art/masterpiece.tif',
      lp_args: ['-o', 'media=Custom.18x24in', '-o', 'print-quality=5'],
    });

    // Verify manifest_json is stored in DB
    const dbRow = db.prepare('SELECT manifest_json FROM efos_print_manifests WHERE manifest_id = ?').get(manifestId);
    assert.equal(dbRow.manifest_json, manifest_json);

    // Parse and verify the document
    const doc = JSON.parse(manifest_json);
    assert.equal(doc.schema, 'efos.print_manifest.v1');
    assert.equal(doc.hashing.merkle_root_sha256, merkleRoot);
    assert.equal(doc.artifacts.pdf_sha256, pdfSha);
    assert.equal(doc.transport.transport_options_hash, transportHash);
    assert.equal(doc.transport.cups_job_id, 'cups-99');
    assert.deepEqual(doc.transport.lp_args, ['-o', 'media=Custom.18x24in', '-o', 'print-quality=5']);

    // Verify render_snapshot was included
    assert.deepEqual(doc.render_snapshot, { dpi: 360, icc: 'sRGB' });

    // Verify manifest_hash
    assert.equal(manifest_hash, sha256Hex(manifest_json));

    // Verify tile count in DB
    const tileCount = db.prepare(
      'SELECT COUNT(*) as cnt FROM efos_print_manifest_tiles WHERE manifest_id = ?',
    ).get(manifestId).cnt;
    assert.equal(tileCount, 6);

    // Verify job was updated
    const job = db.prepare(
      'SELECT manifest_id, merkle_root_sha256, pdf_sha256 FROM efos_print_jobs WHERE job_id = ?',
    ).get(JOB_ID);
    assert.equal(job.manifest_id, manifestId);
    assert.equal(job.merkle_root_sha256, merkleRoot);
    assert.equal(job.pdf_sha256, pdfSha);
  });
});
