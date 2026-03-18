import { randomUUID } from 'crypto';

export class GalleryService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  createGallery(curatorId: string, title: string, description?: string, visibility: string = 'public'): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO community_galleries (gallery_id, curator_id, title, description, visibility, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(id, curatorId, title, description ?? null, visibility, now, now);
    return this.db.prepare('SELECT * FROM community_galleries WHERE gallery_id = ?').get(id);
  }

  addArtwork(galleryId: string, artworkId: string, curatorNote?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Get next position
    const maxPos = this.db.prepare('SELECT MAX(position) as m FROM community_gallery_items WHERE gallery_id = ?').get(galleryId) as any;
    const position = (maxPos?.m ?? -1) + 1;

    try {
      this.db.prepare(
        'INSERT INTO community_gallery_items (item_id, gallery_id, artwork_id, position, curator_note, added_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, galleryId, artworkId, position, curatorNote ?? null, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint')) return null;
      throw err;
    }

    // Update artwork count
    this.db.prepare('UPDATE community_galleries SET artwork_count = artwork_count + 1, updated_at = ? WHERE gallery_id = ?').run(now, galleryId);

    return this.db.prepare('SELECT * FROM community_gallery_items WHERE item_id = ?').get(id);
  }

  removeArtwork(galleryId: string, artworkId: string): boolean {
    const result = this.db.prepare('DELETE FROM community_gallery_items WHERE gallery_id = ? AND artwork_id = ?').run(galleryId, artworkId);
    if (result.changes > 0) {
      const now = new Date().toISOString();
      this.db.prepare('UPDATE community_galleries SET artwork_count = MAX(0, artwork_count - 1), updated_at = ? WHERE gallery_id = ?').run(now, galleryId);
    }
    return result.changes > 0;
  }

  getGallery(galleryId: string): any {
    return this.db.prepare('SELECT * FROM community_galleries WHERE gallery_id = ?').get(galleryId) ?? null;
  }

  getGalleryItems(galleryId: string): any[] {
    return this.db.prepare('SELECT * FROM community_gallery_items WHERE gallery_id = ? ORDER BY position').all(galleryId);
  }

  getGalleries(curatorId?: string, limit: number = 20): any[] {
    if (curatorId) {
      return this.db.prepare(
        "SELECT * FROM community_galleries WHERE curator_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT ?",
      ).all(curatorId, limit);
    }
    return this.db.prepare(
      "SELECT * FROM community_galleries WHERE visibility = 'public' AND status = 'active' ORDER BY created_at DESC LIMIT ?",
    ).all(limit);
  }
}
