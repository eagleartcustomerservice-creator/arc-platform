import { createHash } from 'node:crypto';
import ObjectStorageService from '../../services/objectStorage.js';

function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export class ChromaObjectStorage {
  constructor(private readonly storage: ObjectStorageService = ObjectStorageService.fromEnv()) {}

  async getBytes(storageKey: string): Promise<Buffer> {
    return this.storage.readObjectBuffer({ objectKey: storageKey });
  }

  async putBytes(args: {
    bytes: Buffer;
    contentType: string;
    namespace?: 'masters' | 'derivatives' | 'media';
    originalFilename?: string;
  }): Promise<string> {
    const digest = sha256Hex(args.bytes);
    const namespace = args.namespace ?? 'derivatives';
    const objectKey = this.storage.buildContentAddressedKey(
      digest,
      args.originalFilename ?? `artifact.${args.contentType === 'image/jpeg' ? 'jpg' : 'tiff'}`,
      args.contentType,
      namespace,
    );

    const stored = await this.storage.putImmutableBuffer({
      objectKey,
      data: args.bytes,
      expectedSha256: digest,
      contentType: args.contentType,
    });

    return stored.objectKey;
  }
}

export default ChromaObjectStorage;

