/**
 * EFOS Anchor Attestation Service — Chain-Agnostic Attestation Layer
 *
 * Creates, signs, and manages portable attestation documents that bundle:
 *   - Commitments (merkle_root, manifest_hash, transport_options_hash)
 *   - Engine provenance (build_id, git_sha)
 *   - Manifest signature (copied for portability)
 *   - Attestation Ed25519 signature over sha256(attestation_json)
 *
 * Functions:
 *   createAnchorAttestation()           — build + sign + persist attestation
 *   autoCreateAttestationAfterFinalize() — idempotent worker hook
 *   recordChainAnchor()                 — store chain tx binding (immutability gate)
 *   rotateAttestation()                 — create new attestation, preserve old
 *   computeChainAnchor()                — canonical chain anchor JSON + hash
 *   getAttestationSigningConfig()       — env config with fallback
 *
 * Reuses signManifestHash/verifyManifestHash from efosManifestSigning.ts
 * (Ed25519 over any hex hash).
 */

import type { Database } from 'better-sqlite3';
import { canonicalStringify } from './efosCanonicalJson.js';
import { sha256Hex, nowIso, newId } from './efosUtil.js';
import { signManifestHash, ensureSigningPubkey } from './efosManifestSigning.js';

// ── Types ───────────────────────────────────────────────────────

export interface CreateAttestationArgs {
  job_id: string;
  manifest_id: string;
  merkle_root_sha256: string;
  manifest_hash: string;
  transport_options_hash: string;
  engine_build_id: string | null;
  engine_git_sha: string | null;
  manifest_sig_alg: string | null;
  manifest_signature_b64: string | null;
  manifest_pubkey_id: string | null;
  finalized_at: string;
  privateKeyPem: string;
  pubkeyId: string;
  pubkeyPem: string;
}

export interface CreateAttestationResult {
  attestation_id: string;
  attestation_hash: string;
  attestation_signature_b64: string;
  attested_at: string;
}

export interface AutoCreateResult {
  ok: true;
  skipped: boolean;
  attestation_id?: string;
  attestation_hash?: string;
  attestation_signature_b64?: string;
  attested_at?: string;
}

export interface RecordChainAnchorArgs {
  attestation_id: string;
  chain: string;
  chain_network: string;
  chain_tx_hash: string;
  chain_anchor_type: string;
}

export interface RecordChainAnchorResult {
  anchored: boolean;
  idempotent: boolean;
  chain_anchor_hash: string;
  anchored_at: string;
}

export interface ChainAnchorComputed {
  chain_anchor_json: string;
  chain_anchor_hash: string;
}

export interface RotateAttestationResult {
  attestation_id: string;
  attestation_hash: string;
  attestation_signature_b64: string;
  attested_at: string;
  previous_attestation_id: string;
}

export interface AttestationSigningConfig {
  privateKeyPem: string;
  pubkeyId: string;
  pubkeyPem: string;
}

// ── SQL ─────────────────────────────────────────────────────────

const SQL_INSERT_ATTESTATION = `
  INSERT OR REPLACE INTO efos_anchor_attestations (
    attestation_id, attestation_version,
    job_id, manifest_id,
    merkle_root_sha256, manifest_hash, transport_options_hash,
    engine_build_id, engine_git_sha,
    manifest_sig_alg, manifest_signature_b64, manifest_pubkey_id,
    attestation_json, attestation_hash,
    attestation_sig_alg, attestation_signature_b64, attestation_pubkey_id,
    attested_at,
    created_at, updated_at
  ) VALUES (
    ?, ?,
    ?, ?,
    ?, ?, ?,
    ?, ?,
    ?, ?, ?,
    ?, ?,
    ?, ?, ?,
    ?,
    ?, ?
  )
`;

const SQL_SET_JOB_ATTESTATION_ID = `
  UPDATE efos_print_jobs SET attestation_id = ?, updated_at = ? WHERE job_id = ?
`;

const SQL_RECORD_CHAIN_ANCHOR = `
  UPDATE efos_anchor_attestations
  SET chain = ?, chain_network = ?, chain_tx_hash = ?, chain_anchor_type = ?,
      chain_anchor_json = ?, chain_anchor_hash = ?,
      anchored_at = ?, updated_at = ?
  WHERE attestation_id = ?
`;

const SQL_READ_CHAIN_ANCHOR = `
  SELECT chain_tx_hash, chain_anchor_hash, anchored_at, job_id
  FROM efos_anchor_attestations WHERE attestation_id = ?
`;

const SQL_INSERT_STRIP_EVENT = `
  INSERT INTO efos_strip_events (event_id, job_id, event_type, at, by, details_json)
  VALUES (?, ?, ?, ?, ?, ?)
`;

const SQL_INSERT_ATTESTATION_EVENT = `
  INSERT INTO efos_attestation_events (event_id, attestation_id, job_id, event_type, at, by, details_json, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_GET_JOB_FOR_ATTESTATION = `
  SELECT j.job_id, j.manifest_id, j.attestation_id,
         j.engine_build_id, j.engine_git_sha,
         m.merkle_root_sha256, m.manifest_hash, m.transport_options_hash,
         m.manifest_json, m.finalized_at,
         m.manifest_sig_alg, m.manifest_signature_b64, m.manifest_pubkey_id
  FROM efos_print_jobs j
  LEFT JOIN efos_print_manifests m ON m.manifest_id = j.manifest_id
  WHERE j.job_id = ?
`;

// ── Public API ──────────────────────────────────────────────────

/**
 * Compute canonical chain anchor JSON + SHA-256 hash.
 *
 * Used for deterministic comparison in the immutability gate.
 * Keys are sorted alphabetically by canonicalStringify.
 */
export function computeChainAnchor(args: {
  chain: string;
  chain_network: string;
  chain_tx_hash: string;
  chain_anchor_type: string;
}): ChainAnchorComputed {
  const obj = {
    chain: args.chain,
    chain_anchor_type: args.chain_anchor_type,
    chain_network: args.chain_network,
    chain_tx_hash: args.chain_tx_hash,
  };
  const json = canonicalStringify(obj);
  return { chain_anchor_json: json, chain_anchor_hash: sha256Hex(json) };
}

/**
 * Build, sign, and persist an anchor attestation for a finalized manifest.
 *
 * Steps:
 *   1. Build canonical attestation payload
 *   2. attestation_json = canonicalStringify(payload)
 *   3. attestation_hash = sha256Hex(attestation_json)
 *   4. Sign attestation_hash with Ed25519 (reuses signManifestHash)
 *   5. INSERT into efos_anchor_attestations
 *   6. UPDATE efos_print_jobs.attestation_id
 */
export function createAnchorAttestation(
  db: Database,
  args: CreateAttestationArgs,
): CreateAttestationResult {
  const now = nowIso();
  const attestation_id = `att_${newId()}`;

  // Build canonical attestation payload
  const payload = {
    schema: 'efos.anchor_attestation.v1',
    attestation_id,
    job_id: args.job_id,
    manifest_id: args.manifest_id,
    commitments: {
      merkle_root_sha256: args.merkle_root_sha256,
      manifest_hash: args.manifest_hash,
      transport_options_hash: args.transport_options_hash,
    },
    engine: {
      engine_build_id: args.engine_build_id,
      engine_git_sha: args.engine_git_sha,
    },
    manifest_signature: {
      alg: args.manifest_sig_alg,
      signature_b64: args.manifest_signature_b64,
      pubkey_id: args.manifest_pubkey_id,
    },
    timestamps: {
      finalized_at: args.finalized_at,
      attested_at: now,
    },
  };

  const attestation_json = canonicalStringify(payload);
  const attestation_hash = sha256Hex(attestation_json);

  // Sign the attestation hash
  const { signature_b64, alg } = signManifestHash(attestation_hash, args.privateKeyPem);

  // Persist attestation row
  db.prepare(SQL_INSERT_ATTESTATION).run(
    attestation_id, 'efos.anchor_attestation.v1',
    args.job_id, args.manifest_id,
    args.merkle_root_sha256, args.manifest_hash, args.transport_options_hash,
    args.engine_build_id, args.engine_git_sha,
    args.manifest_sig_alg, args.manifest_signature_b64, args.manifest_pubkey_id,
    attestation_json, attestation_hash,
    alg, signature_b64, args.pubkeyId,
    now,
    now, now,
  );

  // Set attestation_id on the job
  db.prepare(SQL_SET_JOB_ATTESTATION_ID).run(attestation_id, now, args.job_id);

  return {
    attestation_id,
    attestation_hash,
    attestation_signature_b64: signature_b64,
    attested_at: now,
  };
}

/**
 * Idempotent worker hook — auto-creates attestation after manifest finalize + sign.
 *
 * Skips if:
 *   - Job already has attestation_id
 *   - Manifest not finalized
 *   - Required fields missing (merkle_root, manifest_hash, transport_options_hash)
 *
 * Logs `attestation.created` event to efos_strip_events.
 */
export function autoCreateAttestationAfterFinalize(
  db: Database,
  jobId: string,
): AutoCreateResult {
  // 1. Read job + manifest
  const row = db.prepare(SQL_GET_JOB_FOR_ATTESTATION).get(jobId) as {
    job_id: string;
    manifest_id: string | null;
    attestation_id: string | null;
    engine_build_id: string | null;
    engine_git_sha: string | null;
    merkle_root_sha256: string | null;
    manifest_hash: string | null;
    transport_options_hash: string | null;
    manifest_json: string | null;
    finalized_at: string | null;
    manifest_sig_alg: string | null;
    manifest_signature_b64: string | null;
    manifest_pubkey_id: string | null;
  } | undefined;

  if (!row) {
    throw new Error(`Job not found: ${jobId}`);
  }

  // 2. Idempotent: skip if already created
  if (row.attestation_id) {
    return { ok: true, skipped: true };
  }

  // 3. Must have finalized manifest
  if (!row.manifest_id || !row.finalized_at || !row.manifest_json) {
    return { ok: true, skipped: true };
  }

  // 4. Required commitment fields
  if (!row.merkle_root_sha256 || !row.manifest_hash || !row.transport_options_hash) {
    throw new Error(
      `Attestation requires merkle_root_sha256, manifest_hash, and transport_options_hash — job ${jobId}`,
    );
  }

  // 5. Must have manifest signature
  if (!row.manifest_signature_b64) {
    throw new Error(
      `Attestation requires manifest signature — job ${jobId}`,
    );
  }

  // 6. Get signing config (with fallback)
  const config = getAttestationSigningConfig();

  // 7. Ensure pubkey in registry
  ensureSigningPubkey(db, config.pubkeyId, config.pubkeyPem);

  // 8. Create attestation
  const result = createAnchorAttestation(db, {
    job_id: row.job_id,
    manifest_id: row.manifest_id,
    merkle_root_sha256: row.merkle_root_sha256,
    manifest_hash: row.manifest_hash,
    transport_options_hash: row.transport_options_hash,
    engine_build_id: row.engine_build_id,
    engine_git_sha: row.engine_git_sha,
    manifest_sig_alg: row.manifest_sig_alg,
    manifest_signature_b64: row.manifest_signature_b64,
    manifest_pubkey_id: row.manifest_pubkey_id,
    finalized_at: row.finalized_at,
    privateKeyPem: config.privateKeyPem,
    pubkeyId: config.pubkeyId,
    pubkeyPem: config.pubkeyPem,
  });

  // 9. Log governance event
  db.prepare(SQL_INSERT_STRIP_EVENT).run(
    newId(),
    jobId,
    'attestation.created',
    nowIso(),
    'system',
    JSON.stringify({
      attestation_id: result.attestation_id,
      attestation_hash: result.attestation_hash,
      pubkey_id: config.pubkeyId,
    }),
  );

  return {
    ok: true,
    skipped: false,
    ...result,
  };
}

/**
 * Record a chain anchor binding on an existing attestation.
 *
 * Immutability gate:
 *   - First anchor: stores chain binding + canonical JSON/hash
 *   - Idempotent: same values → returns OK without mutation
 *   - Breach: different values → logs governance event, throws with code
 *
 * Logs events to both efos_attestation_events and efos_strip_events.
 */
export function recordChainAnchor(
  db: Database,
  args: RecordChainAnchorArgs,
): RecordChainAnchorResult {
  const now = nowIso();

  // 1. Compute incoming canonical anchor hash
  const { chain_anchor_json, chain_anchor_hash } = computeChainAnchor(args);

  // 2. Read current attestation state
  const current = db.prepare(SQL_READ_CHAIN_ANCHOR).get(args.attestation_id) as {
    chain_tx_hash: string | null;
    chain_anchor_hash: string | null;
    anchored_at: string | null;
    job_id: string;
  } | undefined;

  if (!current) {
    throw new Error(`Attestation not found: ${args.attestation_id}`);
  }

  // 3. Already anchored — immutability gate
  if (current.chain_tx_hash !== null) {
    // 3a. Idempotent match — same values
    if (current.chain_anchor_hash === chain_anchor_hash) {
      return {
        anchored: true,
        idempotent: true,
        chain_anchor_hash,
        anchored_at: current.anchored_at!,
      };
    }

    // 3b. Governance breach — different values
    db.prepare(SQL_INSERT_ATTESTATION_EVENT).run(
      newId(), args.attestation_id, current.job_id,
      'governance.chain_anchor_immutability_breach',
      now, 'system',
      JSON.stringify({
        attestation_id: args.attestation_id,
        expected_hash: current.chain_anchor_hash,
        incoming_hash: chain_anchor_hash,
        incoming_chain: args.chain,
        incoming_tx_hash: args.chain_tx_hash,
      }),
      now,
    );

    // Also log to strip_events for backward compat
    db.prepare(SQL_INSERT_STRIP_EVENT).run(
      newId(), current.job_id,
      'governance.chain_anchor_immutability_breach',
      now, 'system',
      JSON.stringify({
        attestation_id: args.attestation_id,
        expected_hash: current.chain_anchor_hash,
        incoming_hash: chain_anchor_hash,
      }),
    );

    const err = new Error(
      'Chain anchor immutability breach: attestation already anchored with different values',
    );
    (err as any).code = 'governance.chain_anchor_immutability_breach';
    throw err;
  }

  // 4. First anchor — store chain binding
  db.prepare(SQL_RECORD_CHAIN_ANCHOR).run(
    args.chain, args.chain_network, args.chain_tx_hash, args.chain_anchor_type,
    chain_anchor_json, chain_anchor_hash,
    now, now,
    args.attestation_id,
  );

  // 5. Log anchored event to attestation events
  db.prepare(SQL_INSERT_ATTESTATION_EVENT).run(
    newId(), args.attestation_id, current.job_id,
    'attestation.anchored',
    now, 'system',
    JSON.stringify({
      attestation_id: args.attestation_id,
      chain: args.chain,
      chain_network: args.chain_network,
      chain_tx_hash: args.chain_tx_hash,
      chain_anchor_type: args.chain_anchor_type,
      chain_anchor_hash,
    }),
    now,
  );

  // Also log to strip_events for backward compat
  db.prepare(SQL_INSERT_STRIP_EVENT).run(
    newId(), current.job_id,
    'attestation.anchored',
    now, 'system',
    JSON.stringify({
      attestation_id: args.attestation_id,
      chain: args.chain,
      chain_tx_hash: args.chain_tx_hash,
      chain_anchor_hash,
    }),
  );

  return {
    anchored: true,
    idempotent: false,
    chain_anchor_hash,
    anchored_at: now,
  };
}

/**
 * Rotate attestation — create a new attestation while preserving the old one.
 *
 * Safety rules:
 *   - Current attestation must exist (code: attestation_not_created)
 *   - Current attestation must be anchored (code: attestation_not_anchored)
 *   - All manifest inputs must be present (code: attestation_inputs_missing)
 *
 * The old attestation row is preserved immutably. A new attestation is
 * created with a new ID, new signatures, and the job is updated to
 * point to the new attestation.
 *
 * Logs `attestation.rotated` and `attestation.created` events.
 */
export function rotateAttestation(
  db: Database,
  jobId: string,
): RotateAttestationResult {
  // 1. Read job + manifest
  const row = db.prepare(SQL_GET_JOB_FOR_ATTESTATION).get(jobId) as {
    job_id: string;
    manifest_id: string | null;
    attestation_id: string | null;
    engine_build_id: string | null;
    engine_git_sha: string | null;
    merkle_root_sha256: string | null;
    manifest_hash: string | null;
    transport_options_hash: string | null;
    manifest_json: string | null;
    finalized_at: string | null;
    manifest_sig_alg: string | null;
    manifest_signature_b64: string | null;
    manifest_pubkey_id: string | null;
  } | undefined;

  if (!row) {
    const err = new Error(`Job not found: ${jobId}`);
    (err as any).code = 'job_not_found';
    throw err;
  }

  // 2. Must have attestation
  if (!row.attestation_id) {
    const err = new Error('Attestation not created for this job');
    (err as any).code = 'attestation_not_created';
    throw err;
  }

  const previousAttestationId = row.attestation_id;

  // 3. Read current attestation — must be anchored
  const att = db.prepare(
    'SELECT chain_tx_hash FROM efos_anchor_attestations WHERE attestation_id = ?',
  ).get(previousAttestationId) as { chain_tx_hash: string | null } | undefined;

  if (!att || att.chain_tx_hash === null) {
    const err = new Error('Attestation must be anchored before rotation');
    (err as any).code = 'attestation_not_anchored';
    throw err;
  }

  // 4. Validate required manifest fields
  if (!row.manifest_id || !row.finalized_at || !row.manifest_json) {
    const err = new Error('Manifest not finalized — cannot rotate attestation');
    (err as any).code = 'attestation_inputs_missing';
    throw err;
  }
  if (!row.merkle_root_sha256 || !row.manifest_hash || !row.transport_options_hash) {
    const err = new Error('Missing commitment fields for attestation');
    (err as any).code = 'attestation_inputs_missing';
    throw err;
  }
  if (!row.manifest_signature_b64) {
    const err = new Error('Manifest not signed — cannot rotate attestation');
    (err as any).code = 'attestation_inputs_missing';
    throw err;
  }

  // 5. Get signing config
  const config = getAttestationSigningConfig();
  ensureSigningPubkey(db, config.pubkeyId, config.pubkeyPem);

  // 6. Create new attestation (INSERT OR REPLACE + update job.attestation_id)
  const result = createAnchorAttestation(db, {
    job_id: jobId,
    manifest_id: row.manifest_id,
    merkle_root_sha256: row.merkle_root_sha256,
    manifest_hash: row.manifest_hash,
    transport_options_hash: row.transport_options_hash,
    engine_build_id: row.engine_build_id,
    engine_git_sha: row.engine_git_sha,
    manifest_sig_alg: row.manifest_sig_alg,
    manifest_signature_b64: row.manifest_signature_b64,
    manifest_pubkey_id: row.manifest_pubkey_id,
    finalized_at: row.finalized_at,
    privateKeyPem: config.privateKeyPem,
    pubkeyId: config.pubkeyId,
    pubkeyPem: config.pubkeyPem,
  });

  const now = nowIso();

  // 7. Log rotation event to efos_attestation_events
  db.prepare(SQL_INSERT_ATTESTATION_EVENT).run(
    newId(), result.attestation_id, jobId,
    'attestation.rotated',
    now, 'system',
    JSON.stringify({
      old_attestation_id: previousAttestationId,
      new_attestation_id: result.attestation_id,
      reason: 'rotation',
    }),
    now,
  );

  // 8. Log creation event
  db.prepare(SQL_INSERT_ATTESTATION_EVENT).run(
    newId(), result.attestation_id, jobId,
    'attestation.created',
    now, 'system',
    JSON.stringify({
      attestation_id: result.attestation_id,
      attestation_hash: result.attestation_hash,
      pubkey_id: config.pubkeyId,
      rotated_from: previousAttestationId,
    }),
    now,
  );

  return {
    ...result,
    previous_attestation_id: previousAttestationId,
  };
}

/**
 * Read attestation signing configuration from environment variables.
 *
 * Fallback pattern:
 *   EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM  → EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM
 *   EFOS_ATTESTATION_SIGNING_PUBKEY_ID        → EFOS_MANIFEST_SIGNING_PUBKEY_ID
 *   EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM   → (derived from private key if needed)
 *
 * Terminal config fault: throws if no signing key is configured.
 */
export function getAttestationSigningConfig(): AttestationSigningConfig {
  const privateKeyPem =
    process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM ??
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;

  const pubkeyId =
    process.env.EFOS_ATTESTATION_SIGNING_PUBKEY_ID ??
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;

  const pubkeyPem =
    process.env.EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM ??
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;

  if (!privateKeyPem) {
    throw new Error(
      'EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM (or EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM) is not set — terminal config fault',
    );
  }
  if (!pubkeyId) {
    throw new Error(
      'EFOS_ATTESTATION_SIGNING_PUBKEY_ID (or EFOS_MANIFEST_SIGNING_PUBKEY_ID) is not set — terminal config fault',
    );
  }
  if (!pubkeyPem) {
    throw new Error(
      'EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM (or EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM) is not set — terminal config fault',
    );
  }

  return { privateKeyPem, pubkeyId, pubkeyPem };
}
