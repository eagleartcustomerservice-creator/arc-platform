// arc-core/src/services/cmaLayerService.ts
import type Database from 'better-sqlite3';

export interface LayerRow {
  layer_id: string;
  doc_id: string;
  name: string;
  opacity: number;
  blend_mode: string;
  visible: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export class CmaLayerService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  upsertLayer(input: {
    layer_id: string;
    doc_id: string;
    name?: string;
    opacity?: number;
    blend_mode?: string;
    visible?: number;
    sort_order?: number;
  }): LayerRow {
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
    const result = this.db.prepare('SELECT * FROM cma_layers WHERE layer_id = ?').get(input.layer_id) as LayerRow | undefined;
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
