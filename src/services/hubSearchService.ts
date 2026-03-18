import type Database from 'better-sqlite3';

export interface SearchResult {
  type: 'person' | 'asset';
  id: string;
  title: string;
  subtitle: string;
  meta?: Record<string, unknown>;
}

export class HubSearchService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  search(query: string, limit: number): SearchResult[] {
    if (!query || query.trim().length < 2) return [];
    const pattern = `%${query.trim()}%`;
    const halfLimit = Math.max(Math.ceil(limit / 2), 5);

    const people = this.db.prepare(`
      SELECT person_id, full_name, identity_type
      FROM people WHERE full_name LIKE ? OR person_id LIKE ?
      LIMIT ?
    `).all(pattern, pattern, halfLimit) as any[];

    const assets = this.db.prepare(`
      SELECT master_id, title, creator_person_id, state
      FROM master_assets WHERE title LIKE ?
      LIMIT ?
    `).all(pattern, halfLimit) as any[];

    const results: SearchResult[] = [];
    for (const p of people) {
      results.push({ type: 'person', id: p.person_id, title: p.full_name ?? p.person_id, subtitle: p.identity_type ?? 'user' });
    }
    for (const a of assets) {
      results.push({ type: 'asset', id: a.master_id, title: a.title, subtitle: `${a.state} — ${a.creator_person_id}` });
    }
    return results.slice(0, limit);
  }
}
