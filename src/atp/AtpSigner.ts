import { generateKeyPairSync, sign, verify, createPublicKey, createPrivateKey } from 'node:crypto';
import { randomUUID } from 'node:crypto';

const ATP_KID = 'arc-atp-ed25519-1';
const ATP_ORG = 'arc-core';

export interface SignedEnvelope {
  kid: string;
  alg: 'ed25519';
  signature: string; // base64url
  signed_at: string;
}

interface SignPayload {
  verification_id: string;
  request_type: string;
  artwork_id?: string;
  timestamp: string;
}

export class AtpSigner {
  private privateKey: ReturnType<typeof createPrivateKey> | null = null;
  private publicKeyPem: string | null = null;
  private kid: string = ATP_KID;
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger;
  }

  ensureKey(): void {
    if (this.privateKey) return;

    // Production: load from env var
    const envKey = process.env.ATP_SIGNING_KEY;
    if (envKey) {
      this.privateKey = createPrivateKey({
        key: Buffer.from(envKey, 'base64'),
        format: 'der',
        type: 'pkcs8',
      });
      const pub = createPublicKey(this.privateKey);
      this.publicKeyPem = pub.export({ type: 'spki', format: 'pem' }) as string;
      this.upsertSignerKey();
      return;
    }

    // Try to load from signer_keys table
    const row = this.db.prepare(
      `SELECT key_id, public_key FROM signer_keys WHERE kid = ? AND alg = 'ed25519' AND status = 'active'`,
    ).get(ATP_KID) as { key_id: string; public_key: string } | undefined;

    if (row) {
      // Key exists in DB but we need the private key — generate transient for dev/test
      this.logger?.warn?.({ kid: ATP_KID }, 'ATP: no ATP_SIGNING_KEY env var, generating transient keypair');
    }

    // Dev/test: generate transient keypair
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    this.privateKey = privateKey;
    this.publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    this.upsertSignerKey();
  }

  private upsertSignerKey(): void {
    try {
      const existing = this.db.prepare(
        `SELECT key_id FROM signer_keys WHERE kid = ? AND alg = 'ed25519'`,
      ).get(ATP_KID) as { key_id: string } | undefined;

      const publicKeyBase64 = Buffer.from(
        this.publicKeyPem!.replace(/-----[A-Z\s]+-----/g, '').replace(/\s/g, ''),
        'base64',
      ).toString('base64url');

      if (existing) {
        this.db.prepare(
          `UPDATE signer_keys SET public_key = ?, status = 'active' WHERE kid = ? AND alg = 'ed25519'`,
        ).run(publicKeyBase64, ATP_KID);
      } else {
        this.db.prepare(
          `INSERT INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
           VALUES (?, ?, ?, 'ed25519', ?, 'active', datetime('now'))`,
        ).run(randomUUID(), ATP_ORG, ATP_KID, publicKeyBase64);
      }
    } catch (err) {
      this.logger?.warn?.({ err }, 'ATP: failed to upsert signer key');
    }
  }

  signResponse(payload: SignPayload): SignedEnvelope {
    this.ensureKey();
    const message = [
      payload.verification_id,
      payload.request_type,
      payload.artwork_id ?? '',
      payload.timestamp,
    ].join('|');

    const sig = sign(null, Buffer.from(message), this.privateKey!);

    return {
      kid: this.kid,
      alg: 'ed25519',
      signature: sig.toString('base64url'),
      signed_at: payload.timestamp,
    };
  }

  verifySignature(envelope: SignedEnvelope, payload: SignPayload): boolean {
    this.ensureKey();
    const message = [
      payload.verification_id,
      payload.request_type,
      payload.artwork_id ?? '',
      payload.timestamp,
    ].join('|');

    const pub = createPublicKey({
      key: Buffer.from(this.publicKeyPem!, 'utf8'),
      format: 'pem',
      type: 'spki',
    });

    return verify(null, Buffer.from(message), pub, Buffer.from(envelope.signature, 'base64url'));
  }

  getPublicKey(): string {
    this.ensureKey();
    return this.publicKeyPem!;
  }
}
