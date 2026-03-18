import { randomUUID } from 'crypto';

export interface RegistryEntry {
  registry_id: string;
  artwork_id: string;
  artist_id: string;
  certificate_id: string | null;
  fingerprint_hash: string | null;
  title: string | null;
  medium: string | null;
  current_owner_id: string | null;
  registration_status: 'registered' | 'verified' | 'disputed' | 'revoked';
  created_at: string;
  updated_at: string;
}

export class ArtworkRegistry {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  registerArtwork(
    artworkId: string,
    artistId: string,
    title?: string,
    medium?: string,
    fingerprintHash?: string,
    certificateId?: string,
  ): RegistryEntry {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO gar_artwork_registry (
        registry_id, artwork_id, artist_id, certificate_id, fingerprint_hash,
        title, medium, current_owner_id, registration_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)
    `).run(id, artworkId, artistId, certificateId ?? null, fingerprintHash ?? null,
           title ?? null, medium ?? null, artistId, now, now);

    this.logger.info?.({ artwork_id: artworkId, artist_id: artistId }, 'Artwork registered in GAR');

    return this.db.prepare('SELECT * FROM gar_artwork_registry WHERE registry_id = ?').get(id) as RegistryEntry;
  }

  lookupByArtworkId(artworkId: string): RegistryEntry | null {
    return this.db.prepare(
      'SELECT * FROM gar_artwork_registry WHERE artwork_id = ?',
    ).get(artworkId) as RegistryEntry ?? null;
  }

  lookupByFingerprint(fingerprintHash: string): RegistryEntry | null {
    return this.db.prepare(
      'SELECT * FROM gar_artwork_registry WHERE fingerprint_hash = ?',
    ).get(fingerprintHash) as RegistryEntry ?? null;
  }

  updateOwner(artworkId: string, newOwnerId: string): RegistryEntry | null {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE gar_artwork_registry SET current_owner_id = ?, updated_at = ? WHERE artwork_id = ?',
    ).run(newOwnerId, now, artworkId);
    return this.lookupByArtworkId(artworkId);
  }

  updateStatus(artworkId: string, status: 'registered' | 'verified' | 'disputed' | 'revoked'): RegistryEntry | null {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE gar_artwork_registry SET registration_status = ?, updated_at = ? WHERE artwork_id = ?',
    ).run(status, now, artworkId);
    return this.lookupByArtworkId(artworkId);
  }

  getRegistryStats(): { total: number; verified: number; disputed: number; revoked: number } {
    const row = this.db.prepare(`
      SELECT COUNT(*) as total,
        COUNT(CASE WHEN registration_status='verified' THEN 1 END) as verified,
        COUNT(CASE WHEN registration_status='disputed' THEN 1 END) as disputed,
        COUNT(CASE WHEN registration_status='revoked' THEN 1 END) as revoked
      FROM gar_artwork_registry
    `).get() as any;
    return { total: row?.total ?? 0, verified: row?.verified ?? 0, disputed: row?.disputed ?? 0, revoked: row?.revoked ?? 0 };
  }
}
