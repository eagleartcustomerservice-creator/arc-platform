// src/services/cmaPaletteService.ts
import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

export interface PaletteGroupRow {
  group_id: string;
  name: string;
  owner_person_id: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PaletteSwatchRow {
  swatch_id: string;
  group_id: string;
  hex: string;
  name: string | null;
  sort_order: number;
  created_at: string;
}

export class CmaPaletteService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createGroup(input: {
    name: string;
    owner_person_id: string;
    sort_order?: number;
  }): PaletteGroupRow {
    const group_id = `pg_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_palette_groups (group_id, name, owner_person_id, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(group_id, input.name, input.owner_person_id, input.sort_order ?? 0, now, now);
    return this.db.prepare(
      'SELECT * FROM cma_palette_groups WHERE group_id = ?'
    ).get(group_id) as PaletteGroupRow;
  }

  listGroups(owner_person_id: string): PaletteGroupRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_palette_groups WHERE owner_person_id = ? ORDER BY sort_order ASC, name ASC'
    ).all(owner_person_id) as PaletteGroupRow[];
  }

  updateGroup(group_id: string, patch: { name?: string; sort_order?: number }): PaletteGroupRow | null {
    const sets: string[] = [];
    const values: unknown[] = [];
    if (patch.name !== undefined) { sets.push('name = ?'); values.push(patch.name); }
    if (patch.sort_order !== undefined) { sets.push('sort_order = ?'); values.push(patch.sort_order); }
    if (sets.length === 0) {
      return (this.db.prepare(
        'SELECT * FROM cma_palette_groups WHERE group_id = ?'
      ).get(group_id) as PaletteGroupRow | undefined) ?? null;
    }
    sets.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(group_id);
    this.db.prepare(`UPDATE cma_palette_groups SET ${sets.join(', ')} WHERE group_id = ?`).run(...values);
    return (this.db.prepare(
      'SELECT * FROM cma_palette_groups WHERE group_id = ?'
    ).get(group_id) as PaletteGroupRow | undefined) ?? null;
  }

  deleteGroup(group_id: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM cma_palette_groups WHERE group_id = ?'
    ).run(group_id);
    return result.changes > 0;
  }

  addSwatch(input: {
    group_id: string;
    hex: string;
    name?: string;
    sort_order?: number;
  }): PaletteSwatchRow {
    const swatch_id = `sw_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_palette_swatches (swatch_id, group_id, hex, name, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(swatch_id, input.group_id, input.hex, input.name ?? null, input.sort_order ?? 0, now);
    return this.db.prepare(
      'SELECT * FROM cma_palette_swatches WHERE swatch_id = ?'
    ).get(swatch_id) as PaletteSwatchRow;
  }

  listSwatches(group_id: string): PaletteSwatchRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_palette_swatches WHERE group_id = ? ORDER BY sort_order ASC, created_at ASC'
    ).all(group_id) as PaletteSwatchRow[];
  }

  removeSwatch(swatch_id: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM cma_palette_swatches WHERE swatch_id = ?'
    ).run(swatch_id);
    return result.changes > 0;
  }
}
