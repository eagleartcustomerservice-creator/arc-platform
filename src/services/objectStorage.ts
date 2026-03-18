import { createHash } from 'crypto';
import fs from 'fs';
import { promises as fsPromises } from 'fs';
import path from 'path';

export type ObjectStorageProvider = 'filesystem' | 's3' | 'r2';

export interface ObjectStorageConfig {
  provider?: ObjectStorageProvider;
  bucketName?: string;
  basePath?: string;
}

export interface ObjectStorageReference {
  provider: ObjectStorageProvider;
  bucketName: string;
  objectKey: string;
  etag: string;
  sizeBytes: number;
  filePath?: string;
}

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/tiff': 'tiff',
  'application/json': 'json',
  'application/pdf': 'pdf',
};

export function computeBufferHashes(buffer: Buffer): { sha256: string; sha512: string } {
  return {
    sha256: createHash('sha256').update(buffer).digest('hex'),
    sha512: createHash('sha512').update(buffer).digest('hex'),
  };
}

function normalizeExtension(originalFilename: string, mimeType?: string): string {
  const fromFilename = path
    .extname(originalFilename || '')
    .replace('.', '')
    .trim()
    .toLowerCase();
  const sanitized = fromFilename.replace(/[^a-z0-9]/g, '');
  if (sanitized.length > 0) return sanitized;
  if (mimeType && MIME_EXTENSION_MAP[mimeType]) return MIME_EXTENSION_MAP[mimeType];
  return 'bin';
}

function validateSha256(hash: string) {
  if (!/^[a-f0-9]{64}$/i.test(hash)) {
    throw new Error('Invalid SHA-256 hash for content-addressed key');
  }
}

function normalizeObjectKey(objectKey: string): string {
  const normalized = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error('Invalid object key');
  }
  return normalized;
}

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export class ObjectStorageService {
  readonly provider: ObjectStorageProvider;
  readonly bucketName: string;
  private readonly basePath: string;

  constructor(config: ObjectStorageConfig = {}) {
    this.provider = config.provider || 'filesystem';
    this.bucketName = config.bucketName || 'local';
    this.basePath = config.basePath || path.join(process.cwd(), 'uploads', 'objects');
  }

  static fromEnv(): ObjectStorageService {
    const providerRaw = (process.env.MEDIA_STORAGE_PROVIDER || 'filesystem').trim().toLowerCase();
    const provider: ObjectStorageProvider = providerRaw === 's3' || providerRaw === 'r2' ? providerRaw : 'filesystem';

    return new ObjectStorageService({
      provider,
      bucketName: (process.env.MEDIA_STORAGE_BUCKET || 'local').trim() || 'local',
      basePath: process.env.MEDIA_STORAGE_PATH || path.join(process.cwd(), 'uploads', 'objects'),
    });
  }

  buildContentAddressedKey(
    contentHashSha256: string,
    originalFilename: string,
    mimeType?: string,
    namespace: 'masters' | 'derivatives' | 'media' = 'media',
  ): string {
    validateSha256(contentHashSha256);
    const ext = normalizeExtension(originalFilename, mimeType);
    return `${namespace}/sha256/${contentHashSha256.slice(0, 2)}/${contentHashSha256.slice(2, 4)}/${contentHashSha256}.${ext}`;
  }

  async putImmutableBuffer(params: {
    objectKey: string;
    data: Buffer;
    expectedSha256: string;
    contentType?: string;
  }): Promise<ObjectStorageReference> {
    validateSha256(params.expectedSha256);

    // Route to S3/R2 adapter for cloud providers
    if (this.provider === 's3' || this.provider === 'r2') {
      const { S3StorageAdapter } = await import('./storage/s3Adapter.js');
      const adapter = new S3StorageAdapter();
      const result = await adapter.putImmutableBuffer({
        objectKey: normalizeObjectKey(params.objectKey),
        data: params.data,
        expectedSha256: params.expectedSha256,
        contentType: params.contentType,
      });
      return {
        provider: this.provider,
        bucketName: this.bucketName,
        objectKey: result.objectKey,
        etag: result.etag,
        sizeBytes: result.sizeBytes,
      };
    }

    // Filesystem adapter
    const objectKey = normalizeObjectKey(params.objectKey);
    const filePath = this.resolveFilesystemPath(objectKey);

    await fsPromises.mkdir(path.dirname(filePath), { recursive: true });

    let fileExists = true;
    try {
      await fsPromises.access(filePath);
    } catch {
      fileExists = false;
    }

    if (!fileExists) {
      try {
        await fsPromises.writeFile(filePath, params.data, { flag: 'wx', mode: 0o640 });
      } catch (error: any) {
        if (error?.code !== 'EEXIST') {
          throw error;
        }
      }
    }

    const storedHash = await computeFileSha256(filePath);
    if (storedHash !== params.expectedSha256) {
      throw new Error('Immutable object integrity check failed');
    }

    const stats = await fsPromises.stat(filePath);
    return {
      provider: this.provider,
      bucketName: this.bucketName,
      objectKey,
      etag: storedHash,
      sizeBytes: stats.size,
      filePath,
    };
  }

  /**
   * Convenience helper for byte uploads.
   * Computes sha256 and writes via immutable storage contract.
   */
  async putObjectBytes(params: {
    objectKey: string;
    data: Buffer;
    contentType?: string;
  }): Promise<ObjectStorageReference> {
    const { sha256 } = computeBufferHashes(params.data);
    return this.putImmutableBuffer({
      objectKey: params.objectKey,
      data: params.data,
      expectedSha256: sha256,
      contentType: params.contentType,
    });
  }

  /**
   * Convenience helper for stream uploads.
   * v1 implementation buffers to memory before immutable write.
   */
  async putObjectStream(params: {
    objectKey: string;
    chunks: AsyncIterable<Uint8Array>;
    contentType?: string;
  }): Promise<ObjectStorageReference> {
    const parts: Buffer[] = [];
    for await (const chunk of params.chunks) {
      parts.push(Buffer.from(chunk));
    }
    return this.putObjectBytes({
      objectKey: params.objectKey,
      data: Buffer.concat(parts),
      contentType: params.contentType,
    });
  }

  async readObjectStream(params: {
    objectKey?: string | null;
    legacyFilePath?: string | null;
  }): Promise<{ stream: any; sizeBytes: number; filePath: string }> {
    // Route to S3/R2 for cloud providers
    if ((this.provider === 's3' || this.provider === 'r2') && params.objectKey) {
      const { S3StorageAdapter } = await import('./storage/s3Adapter.js');
      const adapter = new S3StorageAdapter();
      const result = await adapter.getObject(params.objectKey);
      return {
        stream: result.body,
        sizeBytes: result.sizeBytes,
        filePath: `s3://${this.bucketName}/${params.objectKey}`,
      };
    }

    const legacyFilePath = params.legacyFilePath || '';

    if (params.objectKey) {
      try {
        const objectPath = this.resolveFilesystemPath(params.objectKey);
        const objectStats = await fsPromises.stat(objectPath);
        return {
          stream: fs.createReadStream(objectPath),
          sizeBytes: objectStats.size,
          filePath: objectPath,
        };
      } catch {
        if (!legacyFilePath) {
          throw new Error(`Object not found at key: ${params.objectKey}`);
        }
      }
    }

    if (!legacyFilePath) {
      throw new Error('No object key or legacy file path available');
    }

    const legacyStats = await fsPromises.stat(legacyFilePath);
    return {
      stream: fs.createReadStream(legacyFilePath),
      sizeBytes: legacyStats.size,
      filePath: legacyFilePath,
    };
  }

  async readObjectBuffer(params: { objectKey?: string | null; legacyFilePath?: string | null }): Promise<Buffer> {
    const legacyFilePath = params.legacyFilePath || '';

    if (params.objectKey) {
      try {
        const objectPath = this.resolveFilesystemPath(params.objectKey);
        return await fsPromises.readFile(objectPath);
      } catch {
        if (!legacyFilePath) {
          throw new Error(`Object not found at key: ${params.objectKey}`);
        }
      }
    }

    if (!legacyFilePath) {
      throw new Error('No object key or legacy file path available');
    }

    return fsPromises.readFile(legacyFilePath);
  }

  async getObjectBytes(objectKey: string): Promise<Buffer> {
    return this.readObjectBuffer({ objectKey, legacyFilePath: null });
  }

  private resolveFilesystemPath(objectKey: string): string {
    const normalizedKey = normalizeObjectKey(objectKey);
    const resolved = path.resolve(this.basePath, normalizedKey);
    const root = path.resolve(this.basePath);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) {
      throw new Error('Resolved object path escapes storage root');
    }
    return resolved;
  }
}

export default ObjectStorageService;
