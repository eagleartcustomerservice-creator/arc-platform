import type Database from 'better-sqlite3';
import { randomBytes } from 'crypto';

type ReportType = 'lineage' | 'chain_of_custody' | 'authenticity' | 'full';

export class HubProvenanceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Lineage Graph ──

  getLineage(masterId: string) {
    const asset = this.db.prepare(`
      SELECT m.master_id, m.title, m.creator_person_id, p.full_name AS creator_name,
             m.state, m.lifecycle_phase, m.fingerprint_hash, m.created_at
      FROM master_assets m
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      WHERE m.master_id = ?
    `).get(masterId) as Record<string, unknown> | undefined;
    if (!asset) return null;

    const ancestors = this.db.prepare(`
      SELECT pe.edge_id, pe.source_master_id, pe.destination_master_id, pe.edge_type, pe.created_at,
             m.title AS source_title
      FROM provenance_edges pe
      LEFT JOIN master_assets m ON pe.source_master_id = m.master_id
      WHERE pe.destination_master_id = ?
      ORDER BY pe.created_at DESC
    `).all(masterId);

    const descendants = this.db.prepare(`
      SELECT pe.edge_id, pe.source_master_id, pe.destination_master_id, pe.edge_type, pe.created_at,
             m.title AS destination_title
      FROM provenance_edges pe
      LEFT JOIN master_assets m ON pe.destination_master_id = m.master_id
      WHERE pe.source_master_id = ?
      ORDER BY pe.created_at DESC
    `).all(masterId);

    return { asset, ancestors, descendants };
  }

  // ── Disputes ──

  getDisputes(masterId: string) {
    return this.db.prepare(`
      SELECT d.*, p.full_name AS reporter_name
      FROM passport_disputes d
      LEFT JOIN people p ON d.reporter_person_id = p.person_id
      WHERE d.master_id = ?
      ORDER BY d.created_at DESC
    `).all(masterId);
  }

  getDisputeDetail(disputeId: string) {
    const dispute = this.db.prepare(`
      SELECT d.*, p.full_name AS reporter_name
      FROM passport_disputes d
      LEFT JOIN people p ON d.reporter_person_id = p.person_id
      WHERE d.dispute_id = ?
    `).get(disputeId) as Record<string, unknown> | undefined;
    if (!dispute) return null;

    const evidence = this.db.prepare(
      'SELECT * FROM dispute_evidence WHERE dispute_id = ? ORDER BY created_at'
    ).all(disputeId);

    return { dispute, evidence };
  }

  // ── Reports ──

  generateReport(masterId: string, requestedBy: string, reportType: ReportType) {
    const asset = this.db.prepare('SELECT master_id FROM master_assets WHERE master_id = ?').get(masterId);
    if (!asset) return null;

    const id = `provr-${randomBytes(12).toString('hex')}`;
    const now = new Date().toISOString();

    // Gather provenance data for the report
    const lineage = this.getLineage(masterId);
    const disputes = this.getDisputes(masterId);
    const edgeCount = (lineage?.ancestors.length ?? 0) + (lineage?.descendants.length ?? 0);

    const certificates = this.db.prepare(`
      SELECT * FROM cortex_poq_certificates WHERE master_id = ? AND status = 'active'
      ORDER BY created_at DESC LIMIT 5
    `).all(masterId);

    const summary = {
      asset_title: (lineage?.asset as Record<string, unknown>)?.title,
      creator_name: (lineage?.asset as Record<string, unknown>)?.creator_name,
      ancestor_count: lineage?.ancestors.length ?? 0,
      descendant_count: lineage?.descendants.length ?? 0,
      dispute_count: disputes.length,
      certificate_count: certificates.length,
      fingerprint_hash: (lineage?.asset as Record<string, unknown>)?.fingerprint_hash,
      report_type: reportType,
    };

    this.db.prepare(`
      INSERT INTO hub_provenance_reports (report_id, master_id, requested_by, report_type, status, summary_json, edge_count, created_at, completed_at)
      VALUES (?, ?, ?, ?, 'complete', ?, ?, ?, ?)
    `).run(id, masterId, requestedBy, reportType, JSON.stringify(summary), edgeCount, now, now);

    return this.db.prepare('SELECT * FROM hub_provenance_reports WHERE report_id = ?').get(id);
  }

  getReport(reportId: string) {
    return this.db.prepare('SELECT * FROM hub_provenance_reports WHERE report_id = ?').get(reportId) ?? null;
  }

  listReports(masterId: string, limit = 20) {
    return this.db.prepare(
      'SELECT * FROM hub_provenance_reports WHERE master_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(masterId, limit);
  }

  // ── Bookmarks ──

  toggleBookmark(personId: string, masterId: string, label?: string) {
    const existing = this.db.prepare(
      'SELECT bookmark_id FROM hub_provenance_bookmarks WHERE person_id = ? AND master_id = ?'
    ).get(personId, masterId) as Record<string, unknown> | undefined;

    if (existing) {
      this.db.prepare('DELETE FROM hub_provenance_bookmarks WHERE bookmark_id = ?').run(existing.bookmark_id);
      return { bookmarked: false };
    }

    const id = `bkmk-${randomBytes(12).toString('hex')}`;
    this.db.prepare(
      'INSERT INTO hub_provenance_bookmarks (bookmark_id, person_id, master_id, label, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, personId, masterId, label ?? null, new Date().toISOString());
    return { bookmarked: true, bookmark_id: id };
  }

  getBookmarks(personId: string) {
    return this.db.prepare(`
      SELECT b.*, m.title AS asset_title, p.full_name AS creator_name
      FROM hub_provenance_bookmarks b
      LEFT JOIN master_assets m ON b.master_id = m.master_id
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      WHERE b.person_id = ?
      ORDER BY b.created_at DESC
    `).all(personId);
  }

  // ── Stats ──

  getProvenanceStats() {
    const edges = this.db.prepare('SELECT COUNT(*) AS count FROM provenance_edges').get() as Record<string, number>;
    const disputes = this.db.prepare('SELECT COUNT(*) AS count FROM passport_disputes').get() as Record<string, number>;
    const openDisputes = this.db.prepare("SELECT COUNT(*) AS count FROM passport_disputes WHERE status = 'open'").get() as Record<string, number>;
    const certificates = this.db.prepare("SELECT COUNT(*) AS count FROM cortex_poq_certificates WHERE status = 'active'").get() as Record<string, number>;
    const reports = this.db.prepare('SELECT COUNT(*) AS count FROM hub_provenance_reports').get() as Record<string, number>;

    return {
      total_edges: edges.count,
      total_disputes: disputes.count,
      open_disputes: openDisputes.count,
      active_certificates: certificates.count,
      total_reports: reports.count,
    };
  }
}
