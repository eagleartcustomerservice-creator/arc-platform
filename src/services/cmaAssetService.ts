// src/services/cmaAssetService.ts
import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

export type TextureCategory = 'paper' | 'canvas' | 'fabric' | 'aged' | 'stone' | 'grain';

export interface TextureAssetRow {
  asset_id: string;
  name: string;
  category: TextureCategory;
  file_path: string;
  is_builtin: number;
  owner_person_id: string | null;
  created_at: string;
}

export interface IccProfileRow {
  profile_id: string;
  profile_key: string;
  name: string;
  file_path: string;
  is_builtin: number;
  owner_person_id: string | null;
  created_at: string;
}

export class CmaAssetService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createTextureAsset(input: {
    name: string;
    category: TextureCategory;
    file_path: string;
    is_builtin: boolean;
    owner_person_id?: string;
  }): TextureAssetRow {
    const asset_id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_texture_assets (asset_id, name, category, file_path, is_builtin, owner_person_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      asset_id, input.name, input.category, input.file_path,
      input.is_builtin ? 1 : 0,
      input.owner_person_id ?? null,
      now,
    );
    return this.db.prepare('SELECT * FROM cma_texture_assets WHERE asset_id = ?').get(asset_id) as TextureAssetRow;
  }

  listTextureAssets(opts: { category?: TextureCategory } = {}): TextureAssetRow[] {
    if (opts.category) {
      return this.db.prepare(
        'SELECT * FROM cma_texture_assets WHERE category = ? ORDER BY name ASC'
      ).all(opts.category) as TextureAssetRow[];
    }
    return this.db.prepare(
      'SELECT * FROM cma_texture_assets ORDER BY category ASC, name ASC'
    ).all() as TextureAssetRow[];
  }

  getTextureAsset(asset_id: string): TextureAssetRow | null {
    return this.db.prepare(
      'SELECT * FROM cma_texture_assets WHERE asset_id = ?'
    ).get(asset_id) as TextureAssetRow | null;
  }

  createIccProfile(input: {
    name: string;
    profile_key: string;
    file_path: string;
    is_builtin: boolean;
    owner_person_id?: string;
  }): IccProfileRow {
    const profile_id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_icc_profiles (profile_id, profile_key, name, file_path, is_builtin, owner_person_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      profile_id, input.profile_key, input.name, input.file_path,
      input.is_builtin ? 1 : 0,
      input.owner_person_id ?? null,
      now,
    );
    return this.db.prepare('SELECT * FROM cma_icc_profiles WHERE profile_id = ?').get(profile_id) as IccProfileRow;
  }

  listIccProfiles(): IccProfileRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_icc_profiles ORDER BY name ASC'
    ).all() as IccProfileRow[];
  }
}
