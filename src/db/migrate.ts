import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

/**
 * Migration renumbering map (old filename → new filename).
 *
 * After the A+++ renumber (008b/008c collisions, 012/021/024/032 duplicates),
 * existing databases still have the OLD filenames in schema_migrations.
 * This map lets the runner recognise them so it doesn't re-apply.
 */
const RENAMED_MIGRATIONS: Record<string, string> = {
  '008b_token_tiers.sql': '009_token_tiers.sql',
  '008c_optical_certification.sql': '010_optical_certification.sql',
  '009_marketplace_core.sql': '011_marketplace_core.sql',
  '010_economic_layer.sql': '012_economic_layer.sql',
  '011_shop_floor_print_workflow_hardening.sql': '013_shop_floor_print_workflow_hardening.sql',
  '012_print_fulfillment_queue_intent_layer.sql': '014_print_fulfillment_queue_intent_layer.sql',
  '012_print_jobs_authority.sql': '015_print_jobs_authority.sql',
  '013_blockchain_integration.sql': '016_blockchain_integration.sql',
  '014_arc_meta_contract.sql': '017_arc_meta_contract.sql',
  '015_settlement_idempotency.sql': '018_settlement_idempotency.sql',
  '016_audit_taxonomy_fix.sql': '019_audit_taxonomy_fix.sql',
  '017_holder_rewards_idempotency.sql': '020_holder_rewards_idempotency.sql',
  '018_tokens_nft_chain_amoy.sql': '021_tokens_nft_chain_amoy.sql',
  '019_platform_identity.sql': '022_platform_identity.sql',
  '020_financial_ledger_immutability.sql': '023_financial_ledger_immutability.sql',
  '021_financial_ledger_event_spine.sql': '024_financial_ledger_event_spine.sql',
  '021_media_and_archive.sql': '025_media_and_archive.sql',
  '022_domain_event_spine.sql': '026_domain_event_spine.sql',
  '023_ai_metadata_engine.sql': '027_ai_metadata_engine.sql',
  '024_financial_system.sql': '028_financial_system.sql',
  '024_global_print_network.sql': '029_global_print_network.sql',
  '025_performance_indexes.sql': '030_performance_indexes.sql',
  '026_identity_and_session_hardening.sql': '031_identity_and_session_hardening.sql',
  '027_person_credentials.sql': '032_person_credentials.sql',
  '028_media_archive_object_storage_hardening.sql': '033_media_archive_object_storage_hardening.sql',
  '029_certification_binding_and_pdf.sql': '034_certification_binding_and_pdf.sql',
  '030_payout_jobs.sql': '035_payout_jobs.sql',
  '031_error_tracking.sql': '036_error_tracking.sql',
  '032_print_network_cogs.sql': '037_print_network_cogs.sql',
  '032_trust_backfill.sql': '038_trust_backfill.sql',
  '033_gallery_pricing_architecture.sql': '039_gallery_pricing_architecture.sql',
  '034_token_utility_entitlements.sql': '040_token_utility_entitlements.sql',
  '035_digital_token_pricing.sql': '041_digital_token_pricing.sql',
  '036_time_based_utility_unlock.sql': '042_time_based_utility_unlock.sql',
  '037_revenue_sharing.sql': '043_revenue_sharing.sql',
  '038_enterprise_licensing.sql': '044_enterprise_licensing.sql',
  '039_developer_portal.sql': '045_developer_portal.sql',
  // 171/172/174 number collisions — tail_anchor, p9570_seed, scheduler_state moved to unique slots
  '171_efos_tail_anchor_batches.sql': '176_efos_tail_anchor_batches.sql',
  '172_efos_p9570_seed.sql': '177_efos_p9570_seed.sql',
  '174_efos_scheduler_state.sql': '178_efos_scheduler_state.sql',
};

function resolveDbPath() {
  const explicit = (process.env.DB_PATH ?? process.env.DATABASE_PATH)?.trim();
  if (explicit) return explicit;

  if (process.env.NODE_ENV === 'test') {
    return ':memory:';
  }

  return path.join(process.cwd(), 'db', 'arc.sqlite');
}

/**
 * Run all pending database migrations
 */
export function migrate() {
  const dbPath = resolveDbPath();

  // Ensure db directory exists
  if (dbPath !== ':memory:') {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
  }

  const db = new Database(dbPath);

  try {
    // Enable WAL mode for better concurrency
    if (dbPath !== ':memory:') {
      db.pragma('journal_mode = WAL');
    }
    // FK checks enabled after migrations complete (table rebuilds need FK off)
    db.pragma('foreign_keys = OFF');

    // Create migrations tracking table
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      )
    `);

    // Get applied migrations
    const applied = db.prepare('SELECT version FROM schema_migrations').all();
    const appliedVersions = new Set(applied.map((row: any) => row.version));

    // Reconcile renamed migrations: update old entries to new filenames
    // so the runner recognises previously-applied migrations after renumbering.
    const reconcileStmt = db.prepare('UPDATE schema_migrations SET version = ? WHERE version = ?');
    for (const [oldName, newName] of Object.entries(RENAMED_MIGRATIONS)) {
      if (appliedVersions.has(oldName) && !appliedVersions.has(newName)) {
        reconcileStmt.run(newName, oldName);
        appliedVersions.delete(oldName);
        appliedVersions.add(newName);
        // eslint-disable-next-line no-console
        console.log(`↻ Migration renamed: ${oldName} → ${newName}`);
      }
    }

    // Get migration files
    if (!fs.existsSync(MIGRATIONS_DIR)) {
      // eslint-disable-next-line no-console
      console.log('No migrations directory found');
      return db;
    }

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    let migrationsRun = 0;

    for (const file of files) {
      const version = file;

      if (appliedVersions.has(version)) {
        continue; // Already applied
      }

      // eslint-disable-next-line no-console
      console.log(`Running migration: ${version}`);

      const migrationPath = path.join(MIGRATIONS_DIR, file);
      let sql = fs.readFileSync(migrationPath, 'utf-8');

      // Strip PRAGMA foreign_keys statements from SQL (runner manages FK lifecycle)
      sql = sql.replace(/PRAGMA\s+foreign_keys\s*=\s*(ON|OFF)\s*;/gi, '');

      // Run migration in transaction
      const runMigration = db.transaction(() => {
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
          version,
          new Date().toISOString(),
        );
      });

      try {
        runMigration();
        migrationsRun++;
        // eslint-disable-next-line no-console
        console.log(`✓ Migration applied: ${version}`);
      } catch (error: any) {
        console.error(`✗ Migration failed: ${version}`, error.message);
        throw error;
      }
    }

    if (migrationsRun > 0) {
      // eslint-disable-next-line no-console
      console.log(`Applied ${migrationsRun} migration(s)`);
    } else {
      // eslint-disable-next-line no-console
      console.log('Database is up to date');
    }

    // Enable FK enforcement now that all migrations are applied
    db.pragma('foreign_keys = ON');

    // Apply performance PRAGMAs for disk databases only.
    // In-memory DBs (tests) skip these since WAL mode is not active there.
    if (dbPath !== ':memory:') {
      db.pragma('synchronous = NORMAL');
      db.pragma('cache_size = -65536');    // 64 MB (negative = kibibytes)
      db.pragma('mmap_size = 268435456'); // 256 MB
      db.pragma('temp_store = MEMORY');
    }

    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/**
 * Get database instance (for use in routes)
 */
export function getDatabase() {
  return new Database(resolveDbPath());
}
