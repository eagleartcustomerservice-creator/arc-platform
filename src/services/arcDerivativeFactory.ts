/**
 * ARC Derivative Factory Service — Recipe-Based Derivative Generation
 *
 * Creates deterministic derivatives from master assets using versioned recipes.
 * Enforces the trust gate policy at every generation:
 *
 *   1. assertAllowed(asset, DERIVATIVE_GENERATE) → must pass
 *   2. Recipe must be 'approved'
 *   3. Hash chain: master_sha256 + recipe_hash_sha256 → output_sha256
 *   4. Entitlements attached based on provenance class
 */

import type { Database } from 'better-sqlite3';
import { randomUUID, createHash } from 'crypto';
import { assertAllowed } from './trustGate.js';
import {
  PROVENANCE_POLICY_MATRIX,
  type ArcDerivativeRecipe,
  type ArcDerivative,
  type ArcDerivativeEntitlement,
  type CreateRecipeInput,
  type GenerateDerivativeInput,
  type ProvenanceClass,
  type EntitlementType,
  type RecipeSpec,
} from '../types/trustGate.js';

const GENERATOR_VERSION = '1.0.0-arc';

// Entitlements per provenance class
const ENTITLEMENTS_BY_CLASS: Record<ProvenanceClass, EntitlementType[]> = {
  CHROMA_CAPTURED: ['PRINT', 'LICENSE', 'MINT'],
  ARTIST_VERIFIED: ['PRINT', 'LICENSE'],
  UNVERIFIED: [],
};

export class ArcDerivativeFactoryService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  // ── Recipe Management ──────────────────────────────────────

  /**
   * Create a new derivative recipe.
   * recipe_hash_sha256 = SHA-256 of the canonicalized recipe_spec_json.
   */
  createRecipe(input: CreateRecipeInput, createdBy: string): ArcDerivativeRecipe {
    const recipeId = randomUUID();
    const specJson = JSON.stringify(input.recipe_spec_json);

    // Compute deterministic hash of the recipe spec
    const recipeHash = createHash('sha256').update(specJson).digest('hex');

    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_derivative_recipes (
        recipe_id, recipe_name, recipe_spec_json, recipe_hash_sha256,
        output_type, media_family, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      recipeId,
      input.recipe_name,
      specJson,
      recipeHash,
      input.output_type,
      input.media_family ?? null,
      createdBy,
      now,
      now,
    );

    return this.db.prepare(
      `SELECT * FROM arc_derivative_recipes WHERE recipe_id = ?`,
    ).get(recipeId) as ArcDerivativeRecipe;
  }

  /**
   * Approve a recipe (draft → approved).
   */
  approveRecipe(recipeId: string, approvedBy: string): ArcDerivativeRecipe {
    const recipe = this.db.prepare(
      `SELECT * FROM arc_derivative_recipes WHERE recipe_id = ?`,
    ).get(recipeId) as ArcDerivativeRecipe | undefined;
    if (!recipe) {
      throw new Error(`Recipe not found: ${recipeId}`);
    }
    if (recipe.status !== 'draft') {
      throw new Error(`Recipe ${recipeId} is already ${recipe.status}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE arc_derivative_recipes
      SET status = 'approved', approved_by = ?, approved_at = ?, updated_at = ?
      WHERE recipe_id = ?
    `).run(approvedBy, now, now, recipeId);

    return this.db.prepare(
      `SELECT * FROM arc_derivative_recipes WHERE recipe_id = ?`,
    ).get(recipeId) as ArcDerivativeRecipe;
  }

  /**
   * Get a recipe by ID.
   */
  getRecipe(recipeId: string): ArcDerivativeRecipe | null {
    const row = this.db.prepare(
      `SELECT * FROM arc_derivative_recipes WHERE recipe_id = ?`,
    ).get(recipeId) as ArcDerivativeRecipe | undefined;
    return row ?? null;
  }

  /**
   * List recipes with optional status filter.
   */
  listRecipes(status?: string): ArcDerivativeRecipe[] {
    if (status) {
      return this.db.prepare(
        `SELECT * FROM arc_derivative_recipes WHERE status = ? ORDER BY created_at DESC`,
      ).all(status) as ArcDerivativeRecipe[];
    }
    return this.db.prepare(
      `SELECT * FROM arc_derivative_recipes ORDER BY created_at DESC`,
    ).all() as ArcDerivativeRecipe[];
  }

  // ── Derivative Generation ──────────────────────────────────

  /**
   * Generate a derivative from a master asset using a recipe.
   *
   * Enforcement chain:
   *   1. assertAllowed(asset, DERIVATIVE_GENERATE) — provenance gate
   *   2. Recipe must be 'approved'
   *   3. Computes hash chain: master_sha256 + recipe_hash → output_sha256
   *   4. Inserts arc_derivatives with status='complete'
   *   5. Attaches entitlements based on provenance class
   *
   * Returns { derivative, entitlements }
   */
  generate(input: GenerateDerivativeInput, createdBy: string): {
    derivative: ArcDerivative;
    entitlements: ArcDerivativeEntitlement[];
  } {
    const { master_asset_id, recipe_id } = input;

    // 1. Trust Gate enforcement
    const gate = assertAllowed(this.db, master_asset_id, 'DERIVATIVE_GENERATE');
    if (!gate.allowed) {
      throw Object.assign(new Error(`Trust Gate: ${gate.reason}`), { statusCode: 403 });
    }

    // 2. Load & validate recipe
    const recipe = this.db.prepare(
      `SELECT * FROM arc_derivative_recipes WHERE recipe_id = ?`,
    ).get(recipe_id) as ArcDerivativeRecipe | undefined;
    if (!recipe) {
      throw new Error(`Recipe not found: ${recipe_id}`);
    }
    if (recipe.status !== 'approved') {
      throw new Error(`Recipe ${recipe_id} is not approved (status: ${recipe.status})`);
    }

    // 3. Load master asset
    const master = this.db.prepare(
      `SELECT master_id, fingerprint_hash FROM master_assets WHERE master_id = ?`,
    ).get(master_asset_id) as { master_id: string; fingerprint_hash: string } | undefined;
    if (!master) {
      throw new Error(`Master asset not found: ${master_asset_id}`);
    }

    // Use fingerprint_hash as master_sha256 (in production this would be the actual file hash)
    const masterSha256 = master.fingerprint_hash;

    // 4. Compute output hash (deterministic: master + recipe → output)
    const outputHash = createHash('sha256')
      .update(masterSha256)
      .update(recipe.recipe_hash_sha256)
      .digest('hex');

    // 5. Parse recipe spec for dimensions
    let spec: RecipeSpec;
    try {
      spec = JSON.parse(recipe.recipe_spec_json);
    } catch {
      throw new Error(`Invalid recipe spec JSON for recipe ${recipe_id}`);
    }

    const outputPxWidth = Math.round(spec.target_w_in * spec.dpi);
    const outputPxHeight = Math.round(spec.target_h_in * spec.dpi);

    // 6. Insert derivative record
    const derivativeId = randomUUID();
    const now = new Date().toISOString();
    const provenanceClass = gate.provenance_class!;

    this.db.prepare(`
      INSERT INTO arc_derivatives (
        derivative_id, master_asset_id, recipe_id,
        master_sha256, recipe_hash_sha256, output_sha256,
        output_px_width, output_px_height,
        generator_version, provenance_class, status,
        rendered_at, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'complete', ?, ?, ?, ?)
    `).run(
      derivativeId,
      master_asset_id,
      recipe_id,
      masterSha256,
      recipe.recipe_hash_sha256,
      outputHash,
      outputPxWidth,
      outputPxHeight,
      GENERATOR_VERSION,
      provenanceClass,
      now,
      createdBy,
      now,
      now,
    );

    // 7. Attach entitlements based on provenance class
    const entitlementTypes = ENTITLEMENTS_BY_CLASS[provenanceClass] ?? [];
    const entitlements: ArcDerivativeEntitlement[] = [];

    for (const entType of entitlementTypes) {
      const entId = randomUUID();
      this.db.prepare(`
        INSERT INTO arc_derivative_entitlements (
          entitlement_id, derivative_id, entitlement_type,
          granted_by, granted_at
        ) VALUES (?, ?, ?, ?, ?)
      `).run(entId, derivativeId, entType, createdBy, now);

      entitlements.push(this.db.prepare(
        `SELECT * FROM arc_derivative_entitlements WHERE entitlement_id = ?`,
      ).get(entId) as ArcDerivativeEntitlement);
    }

    const derivative = this.db.prepare(
      `SELECT * FROM arc_derivatives WHERE derivative_id = ?`,
    ).get(derivativeId) as ArcDerivative;

    this.logger.info?.({
      msg: 'Derivative generated',
      derivative_id: derivativeId,
      master_asset_id,
      recipe_id,
      provenance_class: provenanceClass,
      entitlements: entitlementTypes,
      output_sha256: outputHash,
    });

    return { derivative, entitlements };
  }

  /**
   * Get a derivative with its entitlements.
   */
  getDerivative(derivativeId: string): {
    derivative: ArcDerivative;
    entitlements: ArcDerivativeEntitlement[];
  } | null {
    const derivative = this.db.prepare(
      `SELECT * FROM arc_derivatives WHERE derivative_id = ?`,
    ).get(derivativeId) as ArcDerivative | undefined;
    if (!derivative) return null;

    const entitlements = this.db.prepare(
      `SELECT * FROM arc_derivative_entitlements WHERE derivative_id = ?`,
    ).all(derivativeId) as ArcDerivativeEntitlement[];

    return { derivative, entitlements };
  }

  /**
   * Check if a derivative has a specific entitlement.
   */
  checkDerivativeEntitlement(derivativeId: string, entitlementType: EntitlementType): boolean {
    const row = this.db.prepare(
      `SELECT 1 FROM arc_derivative_entitlements
       WHERE derivative_id = ? AND entitlement_type = ? AND revoked_at IS NULL`,
    ).get(derivativeId, entitlementType);
    return !!row;
  }

  /**
   * Verify that a derivative's hash chain is valid.
   * master_sha256 + recipe_hash_sha256 should equal output_sha256.
   */
  verifyHashChain(derivativeId: string): { valid: boolean; reason: string } {
    const derivative = this.db.prepare(
      `SELECT master_sha256, recipe_hash_sha256, output_sha256 FROM arc_derivatives WHERE derivative_id = ?`,
    ).get(derivativeId) as { master_sha256: string; recipe_hash_sha256: string; output_sha256: string } | undefined;

    if (!derivative) {
      return { valid: false, reason: 'Derivative not found' };
    }

    const expectedHash = createHash('sha256')
      .update(derivative.master_sha256)
      .update(derivative.recipe_hash_sha256)
      .digest('hex');

    if (expectedHash !== derivative.output_sha256) {
      return { valid: false, reason: 'Hash chain mismatch' };
    }

    return { valid: true, reason: 'Hash chain valid' };
  }
}
