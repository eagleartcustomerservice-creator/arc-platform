import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'db', 'arc.sqlite');
const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');
/**
 * Run all pending database migrations
 */
export function migrate() {
    // Ensure db directory exists
    const dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
    }
    const db = new Database(DB_PATH);
    try {
        // Enable WAL mode for better concurrency
        db.pragma('journal_mode = WAL');
        db.pragma('foreign_keys = ON');
        // Create migrations tracking table
        db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      )
    `);
        // Get applied migrations
        const applied = db.prepare('SELECT version FROM schema_migrations').all();
        const appliedVersions = new Set(applied.map((row) => row.version));
        // Get migration files
        if (!fs.existsSync(MIGRATIONS_DIR)) {
            console.log('No migrations directory found');
            return db;
        }
        const files = fs.readdirSync(MIGRATIONS_DIR)
            .filter(f => f.endsWith('.sql'))
            .sort();
        let migrationsRun = 0;
        for (const file of files) {
            const version = file;
            if (appliedVersions.has(version)) {
                continue; // Already applied
            }
            console.log(`Running migration: ${version}`);
            const migrationPath = path.join(MIGRATIONS_DIR, file);
            const sql = fs.readFileSync(migrationPath, 'utf-8');
            // Run migration in transaction
            const runMigration = db.transaction(() => {
                db.exec(sql);
                db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
                    .run(version, new Date().toISOString());
            });
            try {
                runMigration();
                migrationsRun++;
                console.log(`✓ Migration applied: ${version}`);
            }
            catch (error) {
                console.error(`✗ Migration failed: ${version}`, error.message);
                throw error;
            }
        }
        if (migrationsRun > 0) {
            console.log(`Applied ${migrationsRun} migration(s)`);
        }
        else {
            console.log('Database is up to date');
        }
        return db;
    }
    catch (error) {
        db.close();
        throw error;
    }
}
/**
 * Get database instance (for use in routes)
 */
export function getDatabase() {
    return new Database(DB_PATH);
}
