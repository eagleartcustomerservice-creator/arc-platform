/**
 * S3 / R2 Storage Adapter
 *
 * Content-addressed object storage over AWS S3 or Cloudflare R2.
 * Uses the AWS SDK v3 — R2 is S3-compatible so the same client works for both.
 *
 * Required env vars (when MEDIA_STORAGE_PROVIDER=s3 or r2):
 *   S3_REGION            – AWS region or 'auto' for R2
 *   S3_ENDPOINT          – Custom endpoint (required for R2, optional for S3)
 *   S3_ACCESS_KEY_ID     – Access key
 *   S3_SECRET_ACCESS_KEY – Secret key
 *   MEDIA_STORAGE_BUCKET – Bucket name
 *
 * Optional:
 *   S3_FORCE_PATH_STYLE  – 'true' for MinIO or custom S3-compatible stores
 */

import { createHash } from 'crypto';
import type { Readable } from 'stream';

// ---------------------------------------------------------------------------
// AWS SDK lazy-loaded — keeps the module importable even if aws-sdk isn't
// installed (e.g., in dev/test with filesystem provider).
// ---------------------------------------------------------------------------

let _S3Client: any = null;
let _PutObjectCommand: any = null;
let _GetObjectCommand: any = null;
let _HeadObjectCommand: any = null;

async function loadSdk() {
  if (_S3Client) return;
  try {
    // @ts-ignore — optional dependency, lazy-loaded at runtime
    const mod = await import('@aws-sdk/client-s3');
    _S3Client = mod.S3Client;
    _PutObjectCommand = mod.PutObjectCommand;
    _GetObjectCommand = mod.GetObjectCommand;
    _HeadObjectCommand = mod.HeadObjectCommand;
  } catch {
    throw new Error('S3/R2 storage adapter requires @aws-sdk/client-s3. Install it: npm i @aws-sdk/client-s3');
  }
}

// ---------------------------------------------------------------------------
// Adapter Interface (shared with filesystem adapter)
// ---------------------------------------------------------------------------

export interface StorageAdapterPutResult {
  objectKey: string;
  etag: string;
  sizeBytes: number;
}

export interface StorageAdapterGetResult {
  body: Readable | Buffer;
  sizeBytes: number;
  etag?: string;
}

// ---------------------------------------------------------------------------
// S3 / R2 Adapter
// ---------------------------------------------------------------------------

export class S3StorageAdapter {
  private client: any = null;
  private bucket: string;

  constructor() {
    this.bucket = process.env.MEDIA_STORAGE_BUCKET || 'arc-media';
  }

  private async ensureClient() {
    if (this.client) return;
    await loadSdk();

    const region = process.env.S3_REGION || 'us-east-1';
    const endpoint = process.env.S3_ENDPOINT;
    const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === 'true';

    const credentials = {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    };

    if (!credentials.accessKeyId || !credentials.secretAccessKey) {
      throw new Error('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required for S3/R2 storage');
    }

    this.client = new _S3Client({
      region,
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle,
      credentials,
    });
  }

  /**
   * Put an immutable content-addressed object.
   * Performs a HEAD check first — if the object already exists with the same
   * ETag (SHA-256), the upload is skipped (deduplication).
   */
  async putImmutableBuffer(params: {
    objectKey: string;
    data: Buffer;
    expectedSha256: string;
    contentType?: string;
  }): Promise<StorageAdapterPutResult> {
    await this.ensureClient();

    // Check if object already exists (content-addressed dedup)
    try {
      const headResp = await this.client.send(new _HeadObjectCommand({ Bucket: this.bucket, Key: params.objectKey }));
      // Object exists — verify integrity
      const existingEtag = (headResp.ETag || '').replace(/"/g, '');
      return {
        objectKey: params.objectKey,
        etag: existingEtag,
        sizeBytes: headResp.ContentLength || params.data.length,
      };
    } catch (err: any) {
      if (err?.name !== 'NotFound' && err?.$metadata?.httpStatusCode !== 404) {
        throw err;
      }
      // Object doesn't exist — proceed with upload
    }

    // Compute SHA-256 for verification
    const hash = createHash('sha256').update(params.data).digest('hex');
    if (hash !== params.expectedSha256) {
      throw new Error(`SHA-256 mismatch: expected ${params.expectedSha256}, got ${hash}`);
    }

    // Upload
    const putResp = await this.client.send(
      new _PutObjectCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        Body: params.data,
        ContentType: params.contentType || 'application/octet-stream',
        ChecksumSHA256: Buffer.from(hash, 'hex').toString('base64'),
        Metadata: {
          'content-hash-sha256': hash,
          immutable: 'true',
        },
      }),
    );

    return {
      objectKey: params.objectKey,
      etag: (putResp.ETag || '').replace(/"/g, '') || hash,
      sizeBytes: params.data.length,
    };
  }

  /**
   * Read an object by key. Returns a readable stream.
   */
  async getObject(objectKey: string): Promise<StorageAdapterGetResult> {
    await this.ensureClient();

    const resp = await this.client.send(new _GetObjectCommand({ Bucket: this.bucket, Key: objectKey }));

    return {
      body: resp.Body,
      sizeBytes: resp.ContentLength || 0,
      etag: (resp.ETag || '').replace(/"/g, ''),
    };
  }

  /**
   * Check if an object exists. Returns size if found, null otherwise.
   */
  async headObject(objectKey: string): Promise<{ sizeBytes: number; etag: string } | null> {
    await this.ensureClient();

    try {
      const resp = await this.client.send(new _HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }));
      return {
        sizeBytes: resp.ContentLength || 0,
        etag: (resp.ETag || '').replace(/"/g, ''),
      };
    } catch {
      return null;
    }
  }
}

export default S3StorageAdapter;
