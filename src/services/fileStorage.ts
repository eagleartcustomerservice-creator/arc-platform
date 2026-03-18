import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import { join, dirname } from 'path';
import { randomUUID } from 'crypto';

/**
 * File Storage Service with content-addressed storage
 *
 * Principles:
 * - Content-addressed: Files identified by SHA-256 hash
 * - Immutable: Files never modified, only deprecated + replaced
 * - Lineage tracking: Parent-child relationships for derivatives
 * - Verification: Hash computed on upload and verified on read
 */

export interface FileUploadOptions {
  masterId: string;
  sessionId?: string;
  fileRole: 'raw_source' | 'tiff_master' | 'jpeg_preview' | 'thumbnail' | 'proof' | 'metadata_sidecar';
  parentFileId?: string;
  originalFilename: string;
  fileBuffer: Buffer;
  resolution?: string;
  colorProfile?: string;
}

export interface FileMetadata {
  fileId: string;
  masterId: string;
  sessionId?: string;
  fileRole: string;
  filePath: string;
  fileSize: number;
  resolution?: string;
  colorProfile?: string;
  contentHashSha256: string;
  contentHashSha512: string;
  parentFileId?: string;
  isDeprecated: boolean;
  uploadedAt: string;
}

export class FileStorageService {
  private baseStoragePath: string;

  constructor(baseStoragePath: string = '/var/arc/captures') {
    this.baseStoragePath = baseStoragePath;
  }

  /**
   * Compute content hash (SHA-256 and SHA-512)
   */
  private computeHashes(buffer: Buffer): { sha256: string; sha512: string } {
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const sha512 = createHash('sha512').update(buffer).digest('hex');
    return { sha256, sha512 };
  }

  /**
   * Generate storage path: {master_id}/{session_id}/{file_role}/{hash}.{ext}
   */
  private generateStoragePath(
    masterId: string,
    sessionId: string | undefined,
    fileRole: string,
    hash: string,
    originalFilename: string,
  ): string {
    const ext = originalFilename.split('.').pop() || 'bin';
    const sessionPath = sessionId || 'no-session';
    return join(this.baseStoragePath, masterId, sessionPath, fileRole, `${hash}.${ext}`);
  }

  /**
   * Upload file with content verification
   * Returns file metadata to be stored in database
   */
  async uploadFile(options: FileUploadOptions, db: any): Promise<FileMetadata> {
    const { masterId, sessionId, fileRole, parentFileId, originalFilename, fileBuffer, resolution, colorProfile } =
      options;

    // Compute content hashes
    const { sha256, sha512 } = this.computeHashes(fileBuffer);

    // Check if file with same hash already exists
    const existingFile = db
      .prepare(
        `
      SELECT * FROM asset_files
      WHERE content_hash_sha256 = ? AND master_id = ? AND is_deprecated = 0
    `,
      )
      .get(sha256, masterId);

    if (existingFile) {
      // File already exists, return existing metadata
      return {
        fileId: existingFile.file_id,
        masterId: existingFile.master_id,
        sessionId: existingFile.session_id,
        fileRole: existingFile.file_role,
        filePath: existingFile.file_path,
        fileSize: existingFile.file_size_bytes,
        resolution: existingFile.resolution,
        colorProfile: existingFile.color_profile,
        contentHashSha256: existingFile.content_hash_sha256,
        contentHashSha512: existingFile.content_hash_sha512,
        parentFileId: existingFile.parent_file_id,
        isDeprecated: Boolean(existingFile.is_deprecated),
        uploadedAt: existingFile.uploaded_at,
      };
    }

    // Generate storage path
    const filePath = this.generateStoragePath(masterId, sessionId, fileRole, sha256, originalFilename);

    // Ensure directory exists
    await fs.mkdir(dirname(filePath), { recursive: true });

    // Write file to disk
    await fs.writeFile(filePath, fileBuffer);

    // Verify written file
    const writtenBuffer = await fs.readFile(filePath);
    const verifyHash = this.computeHashes(writtenBuffer);

    if (verifyHash.sha256 !== sha256) {
      // Hash mismatch, delete corrupted file
      await fs.unlink(filePath);
      throw new Error('File verification failed: hash mismatch after write');
    }

    // Create database record
    const fileId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `
      INSERT INTO asset_files (
        file_id, parent_file_id, master_id, session_id, file_role,
        file_path, file_size_bytes, resolution, color_profile,
        content_hash_sha256, content_hash_sha512, is_deprecated, uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `,
    ).run(
      fileId,
      parentFileId || null,
      masterId,
      sessionId || null,
      fileRole,
      filePath,
      fileBuffer.length,
      resolution || null,
      colorProfile || null,
      sha256,
      sha512,
      now,
    );

    // Update session file count if applicable
    if (sessionId) {
      const countField = fileRole === 'raw_source' ? 'raw_file_count' : 'processed_file_count';
      db.prepare(
        `
        UPDATE capture_sessions_v2
        SET ${countField} = ${countField} + 1
        WHERE session_id = ?
      `,
      ).run(sessionId);
    }

    return {
      fileId,
      masterId,
      sessionId,
      fileRole,
      filePath,
      fileSize: fileBuffer.length,
      resolution,
      colorProfile,
      contentHashSha256: sha256,
      contentHashSha512: sha512,
      parentFileId,
      isDeprecated: false,
      uploadedAt: now,
    };
  }

  /**
   * Read file with hash verification
   */
  async readFile(fileId: string, db: any, verifyHash: boolean = true): Promise<Buffer> {
    const file = db.prepare('SELECT * FROM asset_files WHERE file_id = ? AND is_deprecated = 0').get(fileId);

    if (!file) {
      throw new Error(`File not found: ${fileId}`);
    }

    const buffer = await fs.readFile(file.file_path);

    if (verifyHash) {
      const { sha256 } = this.computeHashes(buffer);
      if (sha256 !== file.content_hash_sha256) {
        throw new Error(`File integrity check failed for ${fileId}: hash mismatch`);
      }
    }

    return buffer;
  }

  /**
   * Deprecate file (soft delete with replacement tracking)
   */
  async deprecateFile(fileId: string, replacementFileId: string | null, db: any): Promise<void> {
    const now = new Date().toISOString();

    db.prepare(
      `
      UPDATE asset_files
      SET is_deprecated = 1, deprecated_by_file_id = ?, deprecated_at = ?
      WHERE file_id = ?
    `,
    ).run(replacementFileId, now, fileId);
  }

  /**
   * Get file lineage (parent chain)
   */
  getFileLineage(fileId: string, db: any): FileMetadata[] {
    const lineage: FileMetadata[] = [];
    let currentFileId: string | null = fileId;

    while (currentFileId) {
      const file: any = db.prepare('SELECT * FROM asset_files WHERE file_id = ?').get(currentFileId);

      if (!file) break;

      lineage.push({
        fileId: file.file_id,
        masterId: file.master_id,
        sessionId: file.session_id,
        fileRole: file.file_role,
        filePath: file.file_path,
        fileSize: file.file_size_bytes,
        resolution: file.resolution,
        colorProfile: file.color_profile,
        contentHashSha256: file.content_hash_sha256,
        contentHashSha512: file.content_hash_sha512,
        parentFileId: file.parent_file_id,
        isDeprecated: Boolean(file.is_deprecated),
        uploadedAt: file.uploaded_at,
      });

      currentFileId = file.parent_file_id;
    }

    return lineage;
  }

  /**
   * Get file derivatives (children)
   */
  getFileDerivatives(fileId: string, db: any): FileMetadata[] {
    const derivatives = db
      .prepare(
        `
      SELECT * FROM asset_files
      WHERE parent_file_id = ? AND is_deprecated = 0
      ORDER BY uploaded_at ASC
    `,
      )
      .all(fileId);

    return derivatives.map((file: any) => ({
      fileId: file.file_id,
      masterId: file.master_id,
      sessionId: file.session_id,
      fileRole: file.file_role,
      filePath: file.file_path,
      fileSize: file.file_size_bytes,
      resolution: file.resolution,
      colorProfile: file.color_profile,
      contentHashSha256: file.content_hash_sha256,
      contentHashSha512: file.content_hash_sha512,
      parentFileId: file.parent_file_id,
      isDeprecated: Boolean(file.is_deprecated),
      uploadedAt: file.uploaded_at,
    }));
  }

  /**
   * Get all files for a master asset
   */
  getMasterAssetFiles(masterId: string, db: any, includeDeprecated: boolean = false): FileMetadata[] {
    const sql = includeDeprecated
      ? 'SELECT * FROM asset_files WHERE master_id = ? ORDER BY uploaded_at DESC'
      : 'SELECT * FROM asset_files WHERE master_id = ? AND is_deprecated = 0 ORDER BY uploaded_at DESC';

    const files = db.prepare(sql).all(masterId);

    return files.map((file: any) => ({
      fileId: file.file_id,
      masterId: file.master_id,
      sessionId: file.session_id,
      fileRole: file.file_role,
      filePath: file.file_path,
      fileSize: file.file_size_bytes,
      resolution: file.resolution,
      colorProfile: file.color_profile,
      contentHashSha256: file.content_hash_sha256,
      contentHashSha512: file.content_hash_sha512,
      parentFileId: file.parent_file_id,
      isDeprecated: Boolean(file.is_deprecated),
      uploadedAt: file.uploaded_at,
    }));
  }
}

export default FileStorageService;
