// src/services/cmaBrushPresetService.ts
import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

export type BrushCategory = 'pencils' | 'inking' | 'painting' | 'airbrushing' | 'textures';

export interface BrushPresetRow {
  preset_id: string;
  name: string;
  category: BrushCategory;
  tip_shape: string;
  grain_asset_id: string | null;
  params: string; // JSON string
  is_builtin: number;
  owner_person_id: string | null;
  created_at: string;
}

export class CmaBrushPresetService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  listPresets(opts: { category?: BrushCategory } = {}): BrushPresetRow[] {
    if (opts.category) {
      return this.db.prepare(
        'SELECT * FROM cma_brush_presets WHERE category = ? ORDER BY is_builtin DESC, name ASC'
      ).all(opts.category) as BrushPresetRow[];
    }
    return this.db.prepare(
      'SELECT * FROM cma_brush_presets ORDER BY category ASC, is_builtin DESC, name ASC'
    ).all() as BrushPresetRow[];
  }

  getPreset(preset_id: string): BrushPresetRow | null {
    return (this.db.prepare(
      'SELECT * FROM cma_brush_presets WHERE preset_id = ?'
    ).get(preset_id) as BrushPresetRow | undefined) ?? null;
  }

  createPreset(input: {
    name: string;
    category: BrushCategory;
    tip_shape: string;
    params: Record<string, unknown>;
    grain_asset_id?: string | null;
    owner_person_id?: string;
  }): BrushPresetRow {
    const preset_id = `bp_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_brush_presets
        (preset_id, name, category, tip_shape, grain_asset_id, params, is_builtin, owner_person_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      preset_id,
      input.name,
      input.category,
      input.tip_shape,
      input.grain_asset_id ?? null,
      JSON.stringify(input.params),
      input.owner_person_id ?? null,
      now,
    );
    return this.getPreset(preset_id)!;
  }

  deletePreset(preset_id: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM cma_brush_presets WHERE preset_id = ? AND is_builtin = 0'
    ).run(preset_id);
    return result.changes > 0;
  }
}
