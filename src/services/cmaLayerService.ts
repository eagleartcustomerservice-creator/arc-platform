// arc-core/src/services/cmaLayerService.ts
import type Database from 'better-sqlite3';

export type LayerType = 'raster' | 'vector' | 'texture' | 'adjustment';

export interface LayerRow {
  layer_id: string;
  doc_id: string;
  name: string;
  opacity: number;
  blend_mode: string;
  visible: number;
  sort_order: number;
  layer_type: LayerType;
  vector_objects: string | null;
  texture_asset_id: string | null;
  texture_scale: number;
  texture_offset_x: number;
  texture_offset_y: number;
  adjustment_type: string | null;
  adjustment_params: string | null;
  animation_enabled: number;
  animation_timeline: string | null;
  created_at: string;
  updated_at: string;
}

export class CmaLayerService {
  private readonly db: Database.Database;
  private readonly hasPhase1Columns: boolean;

  constructor(db: Database.Database) {
    this.db = db;
    // Detect whether migration 446 (layer_type columns) has been applied
    const cols = (db.prepare("PRAGMA table_info(cma_layers)").all() as { name: string }[])
      .map(r => r.name);
    this.hasPhase1Columns = cols.includes('layer_type');
  }

  upsertLayer(input: {
    layer_id: string;
    doc_id: string;
    name?: string;
    opacity?: number;
    blend_mode?: string;
    visible?: number;
    sort_order?: number;
    layer_type?: LayerType;
    vector_objects?: string | null;
    texture_asset_id?: string | null;
    texture_scale?: number;
    texture_offset_x?: number;
    texture_offset_y?: number;
    adjustment_type?: string | null;
    adjustment_params?: string | null;
    animation_enabled?: number;
    animation_timeline?: string | null;
  }): LayerRow {
    if (this.hasPhase1Columns) {
      this.db.prepare(`
        INSERT INTO cma_layers (
          layer_id, doc_id, name, opacity, blend_mode, visible, sort_order,
          layer_type, vector_objects,
          texture_asset_id, texture_scale, texture_offset_x, texture_offset_y,
          adjustment_type, adjustment_params,
          animation_enabled, animation_timeline
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (layer_id) DO UPDATE SET
          name              = excluded.name,
          opacity           = excluded.opacity,
          blend_mode        = excluded.blend_mode,
          visible           = excluded.visible,
          sort_order        = excluded.sort_order,
          layer_type        = excluded.layer_type,
          vector_objects    = excluded.vector_objects,
          texture_asset_id  = excluded.texture_asset_id,
          texture_scale     = excluded.texture_scale,
          texture_offset_x  = excluded.texture_offset_x,
          texture_offset_y  = excluded.texture_offset_y,
          adjustment_type   = excluded.adjustment_type,
          adjustment_params = excluded.adjustment_params,
          animation_enabled = excluded.animation_enabled,
          animation_timeline= excluded.animation_timeline,
          updated_at        = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      `).run(
        input.layer_id,
        input.doc_id,
        input.name ?? 'Layer',
        input.opacity ?? 100,
        input.blend_mode ?? 'normal',
        input.visible ?? 1,
        input.sort_order ?? 0,
        input.layer_type ?? 'raster',
        input.vector_objects ?? null,
        input.texture_asset_id ?? null,
        input.texture_scale ?? 1.0,
        input.texture_offset_x ?? 0,
        input.texture_offset_y ?? 0,
        input.adjustment_type ?? null,
        input.adjustment_params ?? null,
        input.animation_enabled ?? 0,
        input.animation_timeline ?? null,
      );
    } else {
      this.db.prepare(`
        INSERT INTO cma_layers (layer_id, doc_id, name, opacity, blend_mode, visible, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (layer_id) DO UPDATE SET
          name       = excluded.name,
          opacity    = excluded.opacity,
          blend_mode = excluded.blend_mode,
          visible    = excluded.visible,
          sort_order = excluded.sort_order,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      `).run(
        input.layer_id,
        input.doc_id,
        input.name ?? 'Layer',
        input.opacity ?? 100,
        input.blend_mode ?? 'normal',
        input.visible ?? 1,
        input.sort_order ?? 0,
      );
    }
    const result = this.db.prepare(
      'SELECT * FROM cma_layers WHERE layer_id = ?'
    ).get(input.layer_id) as LayerRow | undefined;
    if (!result) throw new Error(`Layer ${input.layer_id} not found after upsert`);
    return result;
  }

  listLayers(doc_id: string): LayerRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_layers WHERE doc_id = ? ORDER BY sort_order ASC'
    ).all(doc_id) as LayerRow[];
  }

  deleteLayer(layer_id: string): void {
    this.db.prepare('DELETE FROM cma_layers WHERE layer_id = ?').run(layer_id);
  }

  upsertPixels(layer_id: string, pixels: Buffer): void {
    this.db.prepare(`
      INSERT INTO cma_layer_pixels (layer_id, pixels, updated_at)
      VALUES (?, ?, unixepoch())
      ON CONFLICT (layer_id) DO UPDATE SET
        pixels     = excluded.pixels,
        updated_at = unixepoch()
    `).run(layer_id, pixels);
  }

  getPixels(layer_id: string): Buffer | null {
    const row = this.db.prepare(
      'SELECT pixels FROM cma_layer_pixels WHERE layer_id = ?'
    ).get(layer_id) as { pixels: Buffer } | undefined;
    return row?.pixels ?? null;
  }
}
