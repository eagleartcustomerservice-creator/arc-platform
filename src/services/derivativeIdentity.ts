import { createHash, randomUUID } from 'crypto';
import type { DerivativeIdentityInput } from '../../packages/efos/src/types/derivativeEngine.js';

/**
 * Derivative Identity Service
 *
 * Computes deterministic identity hashes for derivatives so that any change
 * to spec, renderer, watermark, or policy is detectable. Manages versioned
 * object key paths and active-pointer flip semantics.
 *
 * Identity hash contract:
 *   H(master_sha256 + spec_key:spec_version + renderer_version + watermark_hash + policy_hash)
 */
export class DerivativeIdentityService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Compute the deterministic identity hash for a derivative.
   * Any change to any input field produces a different hash.
   */
  computeIdentityHash(input: DerivativeIdentityInput): string {
    const data = [
      input.master_sha256,
      `${input.spec_key}:${input.spec_version}`,
      input.renderer_version,
      input.watermark_template_hash || '',
      input.policy_hash || '',
    ].join('|');

    return createHash('sha256').update(data).digest('hex');
  }

  /**
   * Build a versioned object key for a derivative.
   * Format: derivatives/v2/{identity_hash_prefix}/{spec_key}.{ext}
   */
  buildVersionedObjectKey(identityHash: string, specKey: string, format: string): string {
    const ext = format === 'jpeg' ? 'jpg' : format;
    const prefix = identityHash.slice(0, 12);
    return `derivatives/v2/${prefix}/${specKey}.${ext}`;
  }

  /**
   * Get the current renderer commit from global config.
   */
  getRendererCommit(): string {
    const row = this.db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = 'renderer_commit'`,
    ).get() as { config_value: string } | undefined;
    return row?.config_value || '';
  }

  /**
   * Get the default policy hash from global config.
   */
  getDefaultPolicyHash(): string {
    const row = this.db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = 'default_policy_hash'`,
    ).get() as { config_value: string } | undefined;
    return row?.config_value || '';
  }

  /**
   * Check whether a derivative's identity hash is stale compared to current inputs.
   * Returns the new identity hash if stale, null if current.
   */
  checkStale(derivativeId: string): { stale: boolean; currentHash: string; newHash: string; reasons: string[] } {
    const row = this.db.prepare(`
      SELECT ad.derivative_identity_hash, ad.source_sha256, ad.spec_key, ad.spec_version,
             ad.renderer_version, ad.watermark_template_hash, ad.policy_hash,
             dsc.spec_version AS catalog_spec_version,
             dsc.watermark_template_hash AS catalog_watermark_hash
      FROM asset_derivatives ad
      JOIN derivative_spec_catalog dsc ON dsc.spec_key = ad.spec_key
      WHERE ad.derivative_id = ?
    `).get(derivativeId) as any;

    if (!row) {
      return { stale: false, currentHash: '', newHash: '', reasons: ['not_found'] };
    }

    const rendererCommit = this.getRendererCommit();
    const policyHash = this.getDefaultPolicyHash();

    const newHash = this.computeIdentityHash({
      master_sha256: row.source_sha256 || '',
      spec_key: row.spec_key,
      spec_version: row.catalog_spec_version || row.spec_version,
      renderer_version: rendererCommit || row.renderer_version,
      watermark_template_hash: row.catalog_watermark_hash || null,
      policy_hash: policyHash || null,
    });

    const currentHash = row.derivative_identity_hash || '';
    const reasons: string[] = [];

    if (row.catalog_spec_version !== row.spec_version) {
      reasons.push('spec_version_changed');
    }
    if (rendererCommit && rendererCommit !== row.renderer_version) {
      reasons.push('renderer_upgraded');
    }
    if ((row.catalog_watermark_hash || '') !== (row.watermark_template_hash || '')) {
      reasons.push('watermark_changed');
    }
    if (policyHash && policyHash !== (row.policy_hash || '')) {
      reasons.push('policy_changed');
    }

    return {
      stale: currentHash !== newHash || reasons.length > 0,
      currentHash,
      newHash,
      reasons,
    };
  }

  /**
   * Flip the active pointer: deactivate old derivative, activate new one.
   * Both operations happen in a single transaction.
   */
  flipPointer(oldDerivativeId: string, newDerivativeId: string): void {
    const now = new Date().toISOString();

    this.db.transaction(() => {
      // Deactivate old
      this.db.prepare(`
        UPDATE asset_derivatives
        SET is_active = 0, updated_at = ?
        WHERE derivative_id = ?
      `).run(now, oldDerivativeId);

      // Activate new and record supersession
      this.db.prepare(`
        UPDATE asset_derivatives
        SET is_active = 1, supersedes_derivative_id = ?, updated_at = ?
        WHERE derivative_id = ?
      `).run(oldDerivativeId, now, newDerivativeId);
    })();

    this.logger.info?.(
      { old_id: oldDerivativeId, new_id: newDerivativeId },
      'Derivative pointer flipped',
    );
  }

  /**
   * Stamp a derivative row with full identity information.
   */
  stampIdentity(
    derivativeId: string,
    input: DerivativeIdentityInput,
    versionedObjectKey: string,
  ): void {
    const identityHash = this.computeIdentityHash(input);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE asset_derivatives
      SET derivative_identity_hash = ?,
          renderer_commit = ?,
          watermark_template_hash = ?,
          policy_hash = ?,
          versioned_object_key = ?,
          updated_at = ?
      WHERE derivative_id = ?
    `).run(
      identityHash,
      input.renderer_version,
      input.watermark_template_hash || null,
      input.policy_hash || null,
      versionedObjectKey,
      now,
      derivativeId,
    );
  }

  /**
   * Find all stale derivatives for a given scope.
   */
  findStaleDerivatives(opts: {
    specKey?: string;
    masterId?: string;
  }): { derivative_id: string; master_id: string; spec_key: string; reasons: string[] }[] {
    let query = `
      SELECT ad.derivative_id, ad.master_id, ad.spec_key
      FROM asset_derivatives ad
      WHERE ad.is_active = 1 AND ad.status = 'ready'
    `;
    const params: any[] = [];

    if (opts.specKey) {
      query += ' AND ad.spec_key = ?';
      params.push(opts.specKey);
    }
    if (opts.masterId) {
      query += ' AND ad.master_id = ?';
      params.push(opts.masterId);
    }

    const rows = this.db.prepare(query).all(...params) as any[];
    const stale: { derivative_id: string; master_id: string; spec_key: string; reasons: string[] }[] = [];

    for (const row of rows) {
      const check = this.checkStale(row.derivative_id);
      if (check.stale) {
        stale.push({
          derivative_id: row.derivative_id,
          master_id: row.master_id,
          spec_key: row.spec_key,
          reasons: check.reasons,
        });
      }
    }

    return stale;
  }
}
