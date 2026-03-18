import { randomUUID, createHash } from 'crypto';
import { readFileSync } from 'fs';
import type { NSFWDetector } from './nsfwDetector.js';
import type { LogoDetector } from './logoDetector.js';
import type { CharacterDetector } from './characterDetector.js';

export class ScanGateway {
  private db: any;
  private logger: any;
  private nsfw: NSFWDetector;
  private logo: LogoDetector;
  private character: CharacterDetector;

  constructor(db: any, logger: any, nsfw: NSFWDetector, logo: LogoDetector, character: CharacterDetector) {
    this.db = db;
    this.logger = logger || console;
    this.nsfw = nsfw;
    this.logo = logo;
    this.character = character;
  }

  async scanUpload(imagePath: string, uploaderId?: string, assetId?: string): Promise<any> {
    const scanId = randomUUID();
    const now = new Date().toISOString();

    // Generate perceptual hash
    let perceptualHash: string | null = null;
    try {
      const data = readFileSync(imagePath);
      perceptualHash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    } catch { /* file may not exist in tests */ }

    // Run all 3 detectors
    const nsfwResult = await this.nsfw.scanImage(imagePath);
    const logoResult = await this.logo.detectLogos(imagePath);
    const characterResult = await this.character.detectCharacters(imagePath);

    const detectedEntities = [
      ...logoResult.detections.map(d => ({ type: 'logo', name: d.className, confidence: d.confidence })),
      ...characterResult.matches.map(m => ({ type: 'character', name: m.entityName, similarity: m.similarity })),
    ];

    this.db.prepare(`
      INSERT INTO avms_scan_results (
        scan_id, asset_id, upload_path, uploader_id,
        nsfw_score, logo_score, character_score,
        detected_entities_json, perceptual_hash, decision,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_scan', ?, ?)
    `).run(
      scanId, assetId ?? null, imagePath, uploaderId ?? null,
      nsfwResult.nsfwScore, logoResult.highestConfidence, characterResult.highestSimilarity,
      detectedEntities.length > 0 ? JSON.stringify(detectedEntities) : null,
      perceptualHash, now, now,
    );

    this.logger.info?.({ scan_id: scanId, nsfw: nsfwResult.nsfwScore, logo: logoResult.highestConfidence, character: characterResult.highestSimilarity }, 'Upload scanned');

    return this.db.prepare('SELECT * FROM avms_scan_results WHERE scan_id = ?').get(scanId);
  }

  getScanResult(scanId: string): any {
    return this.db.prepare('SELECT * FROM avms_scan_results WHERE scan_id = ?').get(scanId) ?? null;
  }
}
