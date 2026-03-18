import crypto from 'node:crypto';

export function sha256HexUtf8(s: string): string {
  return crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');
}

export function canonicalJsonString(obj: unknown): string {
  // v1: deterministic enough when object construction is controlled.
  // Upgrade to strict canonical JSON serializer in later phases.
  return JSON.stringify(obj);
}
