import type Database from 'better-sqlite3';

export class HubEfosArchiveService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Archived Assets ──

  getArchivedAssets(limit = 50, offset = 0) {
    const items = this.db.prepare(`
      SELECT m.master_id, m.title, m.creator_person_id, p.full_name AS creator_name,
             m.state, m.lifecycle_phase, m.fingerprint_hash, m.created_at, m.updated_at
      FROM master_assets m
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      WHERE m.lifecycle_phase = 'archived'
      ORDER BY m.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset);
    const total = this.db.prepare("SELECT COUNT(*) AS count FROM master_assets WHERE lifecycle_phase = 'archived'").get() as Record<string, number>;
    return { items, total: total.count };
  }

  // ── Print Jobs ──

  getRecentPrintJobs(limit = 50) {
    return this.db.prepare(`
      SELECT j.job_id, j.master_id, j.status, j.created_at, j.completed_at,
             m.title AS asset_title
      FROM efos_jobs j
      LEFT JOIN master_assets m ON j.master_id = m.master_id
      ORDER BY j.created_at DESC LIMIT ?
    `).all(limit);
  }

  getPrintJobDetail(jobId: string) {
    const job = this.db.prepare(`
      SELECT j.*, m.title AS asset_title, p.full_name AS creator_name
      FROM efos_jobs j
      LEFT JOIN master_assets m ON j.master_id = m.master_id
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      WHERE j.job_id = ?
    `).get(jobId);
    if (!job) return null;

    const manifest = this.db.prepare(
      'SELECT * FROM efos_print_manifests WHERE job_id = ? ORDER BY created_at DESC LIMIT 1'
    ).get(jobId);

    return { job, manifest };
  }

  // ── Print Manifests ──

  getManifests(masterId: string, limit = 20) {
    return this.db.prepare(`
      SELECT pm.*, j.status AS job_status
      FROM efos_print_manifests pm
      LEFT JOIN efos_jobs j ON pm.job_id = j.job_id
      WHERE pm.master_id = ?
      ORDER BY pm.created_at DESC LIMIT ?
    `).all(masterId, limit);
  }

  // ── Archive Stats ──

  getArchiveStats() {
    const archived = this.db.prepare("SELECT COUNT(*) AS count FROM master_assets WHERE lifecycle_phase = 'archived'").get() as Record<string, number>;
    const totalJobs = this.db.prepare('SELECT COUNT(*) AS count FROM efos_jobs').get() as Record<string, number>;
    const completedJobs = this.db.prepare("SELECT COUNT(*) AS count FROM efos_jobs WHERE status = 'completed'").get() as Record<string, number>;
    const manifests = this.db.prepare('SELECT COUNT(*) AS count FROM efos_print_manifests').get() as Record<string, number>;
    const attestations = this.db.prepare('SELECT COUNT(*) AS count FROM anchor_attestations').get() as Record<string, number>;

    return {
      archived_assets: archived.count,
      total_print_jobs: totalJobs.count,
      completed_print_jobs: completedJobs.count,
      total_manifests: manifests.count,
      blockchain_attestations: attestations.count,
    };
  }

  // ── Incidents ──

  getRecentIncidents(limit = 20) {
    return this.db.prepare(`
      SELECT * FROM efos_incidents
      ORDER BY created_at DESC LIMIT ?
    `).all(limit);
  }

  // ── Attestations ──

  getAttestations(masterId: string, limit = 10) {
    return this.db.prepare(`
      SELECT aa.*, aj.master_id
      FROM anchor_attestations aa
      JOIN anchor_jobs aj ON aa.anchor_job_id = aj.anchor_job_id
      WHERE aj.master_id = ?
      ORDER BY aa.created_at DESC LIMIT ?
    `).all(masterId, limit);
  }
}
