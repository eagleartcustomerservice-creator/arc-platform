import { randomUUID } from 'crypto';

export class ArtworkVisibilityService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  setVisibility(masterAssetId: string, personId: string, visibility: string, featuredPosition?: number): any {
    const now = new Date().toISOString();
    const existing = this.db.prepare('SELECT * FROM artist_work_visibility WHERE master_asset_id = ?').get(masterAssetId);

    if (existing) {
      this.db.prepare(
        'UPDATE artist_work_visibility SET visibility = ?, featured_position = ?, updated_at = ? WHERE master_asset_id = ?',
      ).run(visibility, featuredPosition ?? null, now, masterAssetId);
    } else {
      const id = randomUUID();
      this.db.prepare(
        'INSERT INTO artist_work_visibility (visibility_id, master_asset_id, person_id, visibility, featured_position, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, masterAssetId, personId, visibility, featuredPosition ?? null, now);
    }

    return this.db.prepare('SELECT * FROM artist_work_visibility WHERE master_asset_id = ?').get(masterAssetId);
  }

  getCreatorWorks(personId: string, visibility?: string, limit: number = 50): any[] {
    if (visibility) {
      return this.db.prepare(
        'SELECT * FROM artist_work_visibility WHERE person_id = ? AND visibility = ? ORDER BY updated_at DESC LIMIT ?',
      ).all(personId, visibility, limit);
    }
    return this.db.prepare(
      'SELECT * FROM artist_work_visibility WHERE person_id = ? ORDER BY updated_at DESC LIMIT ?',
    ).all(personId, limit);
  }

  getPublicWorks(personId: string, limit: number = 50): any[] {
    return this.db.prepare(
      `SELECT * FROM artist_work_visibility WHERE person_id = ? AND visibility IN ('public','featured') ORDER BY
       CASE visibility WHEN 'featured' THEN 0 ELSE 1 END, featured_position, updated_at DESC LIMIT ?`,
    ).all(personId, limit);
  }

  bulkSetVisibility(personId: string, assetIds: string[], visibility: string): number {
    let count = 0;
    for (const assetId of assetIds) {
      this.setVisibility(assetId, personId, visibility);
      count++;
    }
    return count;
  }

  getVisibility(masterAssetId: string): string {
    const row = this.db.prepare('SELECT visibility FROM artist_work_visibility WHERE master_asset_id = ?').get(masterAssetId) as any;
    return row?.visibility ?? 'public';
  }
}
