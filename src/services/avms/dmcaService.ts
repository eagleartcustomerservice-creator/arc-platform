import { randomUUID } from 'crypto';

export class DMCAService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  fileComplaint(complainantName: string, description: string, complainantEmail?: string, assetId?: string, scanId?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO avms_dmca_complaints (complaint_id, complainant_name, complainant_email, asset_id, scan_id, description, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'received', ?, ?)
    `).run(id, complainantName, complainantEmail ?? null, assetId ?? null, scanId ?? null, description, now, now);
    return this.db.prepare('SELECT * FROM avms_dmca_complaints WHERE complaint_id = ?').get(id);
  }

  investigateComplaint(complaintId: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE avms_dmca_complaints SET status = ?, updated_at = ? WHERE complaint_id = ?').run('investigating', now, complaintId);
    return this.db.prepare('SELECT * FROM avms_dmca_complaints WHERE complaint_id = ?').get(complaintId);
  }

  resolveComplaint(complaintId: string, status: 'upheld' | 'dismissed'): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE avms_dmca_complaints SET status = ?, resolved_at = ?, updated_at = ? WHERE complaint_id = ?').run(status, now, now, complaintId);
    return this.db.prepare('SELECT * FROM avms_dmca_complaints WHERE complaint_id = ?').get(complaintId);
  }

  getComplaints(status?: string): any[] {
    if (status) {
      return this.db.prepare('SELECT * FROM avms_dmca_complaints WHERE status = ? ORDER BY created_at DESC').all(status);
    }
    return this.db.prepare('SELECT * FROM avms_dmca_complaints ORDER BY created_at DESC').all();
  }
}
