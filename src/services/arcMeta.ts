import { createHash } from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { randomUUID } from 'crypto';
import { findCaptureSessionEligibleForCertification } from './capturePrereqs.js';

type Sha256Integrity = `sha256:${string}`;

type ArcMetaAsset = {
  asset_id: string;
  asset_digest?: Sha256Integrity;
  asset_kind?: string;
};

type ArcMetaSource = {
  source_type:
    | 'camera_capture'
    | 'scan_capture'
    | 'file_upload'
    | 'user_submission'
    | 'marketplace_import'
    | 'web_crawl'
    | 'system_migration'
    | 'ai_inference';
  source_ref: string;
  source_digest: Sha256Integrity;
  captured_at?: string;
  operator?: {
    operator_id?: string;
    operator_role?: string;
    org_id?: string;
  };
  chain_of_custody?: ArcMetaCustodyEvent[];
};

type ArcMetaCustodyEvent = {
  event_type: 'created' | 'received' | 'transferred' | 'processed' | 'stored' | 'exported' | 'archived';
  event_at: string;
  actor_id?: string;
  notes?: string;
};

type ArcMetaTransform = {
  engine: string;
  engine_version: string;
  transform_id: string;
  run_id?: string;
  inputs_digest: Sha256Integrity;
  parameters?: Record<string, string | number | boolean | null>;
  model?: {
    provider?: string;
    model_id?: string;
    model_version?: string;
    weights_digest?: Sha256Integrity;
  };
  c14n: {
    c14n_id: string;
    method: string;
    notes?: string;
  };
};

type ArcMetaPayload = {
  facts: {
    title?: string;
    creator?: { creator_id?: string; display_name?: string };
    medium?: string;
    dimensions?: { width?: number; height?: number; depth?: number; unit?: 'in' | 'cm' | 'mm' };
    creation_date?: string;
    location?: string;
    keywords?: string[];
  };
  inferences: Record<string, unknown>;
  rights: {
    copyright_owner: { owner_id?: string; owner_name?: string };
    license_state: 'unknown' | 'cleared' | 'restricted' | 'disputed' | 'expired';
    license_terms_ref?: string;
    allowed_uses?: string[];
    territory?: string;
    expires_at?: string;
  };
  commercial: Record<string, unknown>;
  payload_digest: Sha256Integrity;
  schema_digest: Sha256Integrity;
};

type ArcMetaIntegrity = {
  digest_alg: 'sha256';
  content_digest: Sha256Integrity;
  signing: {
    signed: boolean;
    signature?: string;
    sig_alg?: string;
    key_id: string;
    signed_at?: string;
  };
  registry_link?: {
    registry_id?: string;
    registry_digest?: Sha256Integrity;
    entry_id?: string;
  };
};

export type ArcMetaV1Document = {
  asset: ArcMetaAsset;
  source: ArcMetaSource;
  transform: ArcMetaTransform;
  payload: ArcMetaPayload;
  integrity: ArcMetaIntegrity;
  audit?: unknown;
};

const VERSION = 'v1';

let cachedSchema: any | null = null;
let cachedSchemaDigest: Sha256Integrity | null = null;
let cachedValidate: ((obj: unknown) => boolean) | null = null;
let cachedAjvErrors: any[] | null = null;

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function sha256Integrity(data: string | Buffer): Sha256Integrity {
  return `sha256:${sha256Hex(data)}`;
}

function resolveSchemaPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'arc-trust/schemas/arc-meta-v1.json'),
    path.resolve(process.cwd(), 'schemas/arc-meta-v1.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`ARC-META schema not found. Tried:\n- ${candidates.join('\n- ')}`);
}

function loadSchema() {
  if (cachedSchema) return cachedSchema;
  const schemaPath = resolveSchemaPath();
  const raw = fs.readFileSync(schemaPath, 'utf-8');
  cachedSchema = JSON.parse(raw);
  return cachedSchema;
}

function getSchemaDigest(): Sha256Integrity {
  if (cachedSchemaDigest) return cachedSchemaDigest;
  const schema = loadSchema();
  const canonicalSchema = canonicalizeJson(schema);
  // Match jq canonicalization semantics: jq prints a trailing newline.
  cachedSchemaDigest = sha256Integrity(`${canonicalSchema}\n`);
  return cachedSchemaDigest;
}

function getValidator() {
  if (cachedValidate) return cachedValidate;
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: true, allowUnionTypes: true });
  addFormats(ajv);
  const schema = loadSchema();
  cachedValidate = ajv.compile(schema);
  (cachedValidate as any).errors = null;
  return cachedValidate;
}

function validateAgainstSchema(doc: unknown): { ok: boolean; errors: string[] } {
  const validate = getValidator();
  const ok = validate(doc) as boolean;
  cachedAjvErrors = (validate as any).errors ?? null;
  if (ok) return { ok: true, errors: [] };
  const errors = (cachedAjvErrors ?? []).map((e: any) => `${e.instancePath || '/'} ${e.message ?? ''}`.trim());
  return { ok: false, errors };
}

function canonicalizeJson(value: any): string {
  if (value === undefined) return 'null';
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'number' || t === 'boolean' || t === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  if (t !== 'object') return JSON.stringify(value);

  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  const parts = keys.map((key) => `${JSON.stringify(key)}:${canonicalizeJson(value[key])}`);
  return `{${parts.join(',')}}`;
}

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function computePayloadDigest(payload: any): Sha256Integrity {
  const copy = deepClone(payload);
  delete copy?.payload_digest;
  delete copy?.schema_digest;
  const canonical = canonicalizeJson(copy);
  // Match jq canonicalization semantics: jq prints a trailing newline.
  return sha256Integrity(`${canonical}\n`);
}

function computeContentDigest(meta: ArcMetaV1Document): Sha256Integrity {
  const copy: any = deepClone(meta);
  if (copy.integrity) {
    delete copy.integrity.content_digest;
    if (copy.integrity.signing) {
      delete copy.integrity.signing.signature;
      delete copy.integrity.signing.signed_at;
    }
  }
  const canonical = canonicalizeJson(copy);
  // Match jq canonicalization semantics: jq prints a trailing newline.
  return sha256Integrity(`${canonical}\n`);
}

function normalizeMetadataValue(value: string, valueType: string): any {
  try {
    if (valueType === 'json') return JSON.parse(value);
  } catch {
    return value;
  }
  if (valueType === 'number') return Number(value);
  return value;
}

function pickSourceType(sessionType: string | undefined): ArcMetaSource['source_type'] {
  if (sessionType === 'quick_scan') return 'scan_capture';
  if (sessionType === 'museum_grade' || sessionType === 'standard') return 'camera_capture';
  return 'file_upload';
}

function mapCustodyEventType(eventType: string): ArcMetaCustodyEvent['event_type'] | null {
  switch (eventType) {
    case 'creation':
      return 'created';
    case 'acquisition':
      return 'received';
    case 'transfer':
    case 'sale':
    case 'loan':
      return 'transferred';
    case 'restoration':
      return 'processed';
    case 'exhibition':
      return 'stored';
    case 'publication':
      return 'exported';
    default:
      return null;
  }
}

function compactNotes(parts: Array<string | undefined | null>): string | undefined {
  const note = parts
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter((p) => p.length > 0)
    .join(' | ');
  if (note.length === 0) return undefined;
  if (note.length <= 2048) return note;
  return note.slice(0, 2045) + '...';
}

function readArcCoreVersion(): string {
  const env = process.env.ARC_CORE_VERSION?.trim();
  if (env) return env.slice(0, 64);
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf-8');
    const pkg = JSON.parse(raw);
    const version = typeof pkg?.version === 'string' ? pkg.version : 'dev';
    return version.slice(0, 64);
  } catch {
    return 'dev';
  }
}

const ARC_CORE_VERSION = readArcCoreVersion();

export class ARCMetaService {
  private db: any;

  constructor(db: any) {
    this.db = db;
  }

  async generateARCMeta(masterId: string): Promise<ArcMetaV1Document> {
    const db = this.db;

    const masterAsset: any = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId);
    if (!masterAsset) {
      throw { statusCode: 404, error: 'NOT_FOUND', reason: `Master asset '${masterId}' not found` };
    }

    const creator: any = db.prepare('SELECT * FROM people WHERE person_id = ?').get(masterAsset.creator_person_id);
    if (!creator) {
      throw {
        statusCode: 404,
        error: 'CREATOR_NOT_FOUND',
        reason: `Creator '${masterAsset.creator_person_id}' not found`,
      };
    }

    const eligibleSession = findCaptureSessionEligibleForCertification(db, masterId);
    if (!eligibleSession) {
      throw {
        statusCode: 400,
        error: 'META_PREREQS_REQUIRED',
        reason: 'ARC-META generation requires an approved capture session with QC passed and at least one file',
      };
    }

    const session: any = db
      .prepare('SELECT * FROM capture_sessions_v2 WHERE session_id = ?')
      .get(eligibleSession.session_id);
    if (!session) {
      throw {
        statusCode: 404,
        error: 'SESSION_NOT_FOUND',
        reason: `Capture session '${eligibleSession.session_id}' not found`,
      };
    }

    const sourceFile: any = db
      .prepare(
        `
        SELECT *
        FROM asset_files
        WHERE session_id = ? AND is_deprecated = 0
        ORDER BY
          CASE file_role
            WHEN 'tiff_master' THEN 0
            WHEN 'raw_source' THEN 1
            WHEN 'jpeg_preview' THEN 2
            WHEN 'thumbnail' THEN 3
            WHEN 'proof' THEN 4
            WHEN 'metadata_sidecar' THEN 5
            ELSE 99
          END ASC,
          uploaded_at ASC,
          file_id ASC
        LIMIT 1
      `,
      )
      .get(eligibleSession.session_id);

    if (!sourceFile) {
      throw {
        statusCode: 400,
        error: 'META_PREREQS_REQUIRED',
        reason: 'ARC-META generation requires at least one file for the approved capture session',
      };
    }

    const metadataRows: any[] = db
      .prepare('SELECT * FROM asset_metadata WHERE master_id = ? ORDER BY created_at ASC')
      .all(masterId);
    const provenanceRows: any[] = db
      .prepare(
        `
        SELECT *
        FROM provenance_events
        WHERE master_id = ?
        ORDER BY event_date ASC, event_id ASC
      `,
      )
      .all(masterId);

    const schemaDigest = getSchemaDigest();

    const facts: ArcMetaPayload['facts'] = {
      title: masterAsset.title,
      creator: {
        creator_id: masterAsset.creator_person_id,
        display_name: creator?.full_name || masterAsset.creator_person_id,
      },
    };

    // Allow selective mapping of metadata rows into schema-allowed fields only
    for (const row of metadataRows) {
      const value = normalizeMetadataValue(row.value, row.value_type);
      const type = row.metadata_type;
      const key = String(row.key);

      if (type === 'descriptive' || type === 'technical') {
        if (key === 'medium' && typeof value === 'string') facts.medium = value;
        if (key === 'creation_date' && typeof value === 'string') facts.creation_date = value;
        if (key === 'location' && typeof value === 'string') facts.location = value;
        if (key === 'keywords') {
          if (Array.isArray(value))
            facts.keywords = value
              .map((v) => String(v))
              .filter((v) => v.length > 0)
              .slice(0, 256);
          if (typeof value === 'string') {
            facts.keywords = value
              .split(',')
              .map((v) => v.trim())
              .filter((v) => v.length > 0)
              .slice(0, 256);
          }
        }
        if (key === 'dimensions' && value && typeof value === 'object' && !Array.isArray(value)) {
          const unit = value.unit;
          if (unit === 'in' || unit === 'cm' || unit === 'mm') {
            facts.dimensions = {
              width: typeof value.width === 'number' ? value.width : undefined,
              height: typeof value.height === 'number' ? value.height : undefined,
              depth: typeof value.depth === 'number' ? value.depth : undefined,
              unit,
            };
          }
        }
      }
    }

    const rights: ArcMetaPayload['rights'] = {
      copyright_owner: {
        owner_id: masterAsset.creator_person_id,
        owner_name: creator?.full_name || masterAsset.creator_person_id,
      },
      license_state: 'unknown',
    };

    for (const row of metadataRows) {
      if (row.metadata_type !== 'rights') continue;
      const value = normalizeMetadataValue(row.value, row.value_type);
      const key = String(row.key);

      if (key === 'license_state' && typeof value === 'string') {
        const v = value.toLowerCase().trim();
        if (v === 'unknown' || v === 'cleared' || v === 'restricted' || v === 'disputed' || v === 'expired') {
          rights.license_state = v;
        }
      } else if (key === 'license_terms_ref' && typeof value === 'string') {
        rights.license_terms_ref = value.slice(0, 512);
      } else if (key === 'territory' && typeof value === 'string') {
        rights.territory = value.slice(0, 128);
      } else if (key === 'expires_at' && typeof value === 'string') {
        rights.expires_at = value;
      } else if (key === 'allowed_uses') {
        if (Array.isArray(value))
          rights.allowed_uses = value
            .map((v) => String(v))
            .filter(Boolean)
            .slice(0, 64);
        else if (typeof value === 'string') {
          rights.allowed_uses = value
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
            .slice(0, 64);
        }
      } else if (key === 'owner_id' && typeof value === 'string') {
        rights.copyright_owner.owner_id = value.slice(0, 128);
      } else if (key === 'owner_name' && typeof value === 'string') {
        rights.copyright_owner.owner_name = value.slice(0, 256);
      }
    }

    const payloadBase = {
      facts,
      inferences: {},
      rights,
      commercial: {},
      payload_digest: 'sha256:'.padEnd(71, '0') as Sha256Integrity,
      schema_digest: schemaDigest,
    };
    const payloadDigest = computePayloadDigest(payloadBase);

    const payload: ArcMetaPayload = {
      ...payloadBase,
      payload_digest: payloadDigest,
      schema_digest: schemaDigest,
    };

    const assetId: string = masterAsset.asset_id || `urn:arc:master:${masterId}`;
    const assetDigestHex: string | undefined = masterAsset.asset_digest || sourceFile.content_hash_sha256 || undefined;
    const asset: ArcMetaAsset = {
      asset_id: assetId,
      asset_digest: assetDigestHex ? (`sha256:${String(assetDigestHex)}` as Sha256Integrity) : undefined,
      asset_kind: masterAsset.asset_kind || undefined,
    };

    const custody: ArcMetaCustodyEvent[] = provenanceRows
      .map((event) => {
        const mapped = mapCustodyEventType(event.event_type);
        if (!mapped) return null;
        const actorId =
          typeof event.recorded_by === 'string' && event.recorded_by.length > 0 ? event.recorded_by : undefined;
        const notes = compactNotes([
          mapped !== event.event_type ? `src=${event.event_type}` : undefined,
          event.location ? `loc=${event.location}` : undefined,
          event.documentation ? `doc=${event.documentation}` : undefined,
        ]);
        const result: ArcMetaCustodyEvent = {
          event_type: mapped,
          event_at: event.event_date,
          ...(actorId ? { actor_id: actorId } : {}),
          ...(notes ? { notes } : {}),
        };
        return result;
      })
      .filter((v): v is ArcMetaCustodyEvent => v !== null)
      .slice(0, 256);

    const source: ArcMetaSource = {
      source_type: pickSourceType(session?.session_type),
      source_ref: `capture_session:${eligibleSession.session_id};file:${sourceFile.file_id};role:${sourceFile.file_role}`,
      source_digest: `sha256:${String(sourceFile.content_hash_sha256)}` as Sha256Integrity,
      captured_at: session?.started_at || undefined,
      operator: session?.photographer_person_id
        ? {
            operator_id: session.photographer_person_id,
            operator_role: 'photographer',
          }
        : undefined,
      chain_of_custody: custody.length > 0 ? custody : undefined,
    };

    const inputsDigest = sha256Integrity(
      canonicalizeJson({
        master_id: masterId,
        asset_id: assetId,
        asset_digest: asset.asset_digest,
        source_digest: source.source_digest,
        capture_session_id: eligibleSession.session_id,
        metadata: metadataRows.map((m) => ({
          metadata_type: m.metadata_type,
          key: m.key,
          value: m.value,
          value_type: m.value_type,
          source: m.source,
          confidence: m.confidence,
          created_at: m.created_at,
        })),
        provenance_events: provenanceRows.map((p) => ({
          event_type: p.event_type,
          event_date: p.event_date,
          location: p.location,
          parties_involved: p.parties_involved,
          documentation: p.documentation,
          recorded_by: p.recorded_by,
          recorded_at: p.recorded_at,
        })),
      }),
    );

    const keyId = (process.env.ARC_META_KEY_ID?.trim() || 'arc-core:unsigned').slice(0, 128);

    const metaBase: ArcMetaV1Document = {
      asset,
      source,
      transform: {
        engine: 'arc-core',
        engine_version: ARC_CORE_VERSION,
        transform_id: 'arc-meta-v1-generate',
        run_id: inputsDigest,
        inputs_digest: inputsDigest,
        c14n: {
          c14n_id: 'jq-c14n-meta-v1',
          method: 'jq -c -S -f tools/c14n-meta.jq',
          notes: 'Removes derived integrity fields before hashing',
        },
      },
      payload,
      integrity: {
        digest_alg: 'sha256',
        content_digest: 'sha256:'.padEnd(71, '0') as Sha256Integrity,
        signing: {
          signed: false,
          key_id: keyId,
        },
      },
    };

    const contentDigest = computeContentDigest(metaBase);
    const meta: ArcMetaV1Document = {
      ...metaBase,
      integrity: {
        ...metaBase.integrity,
        content_digest: contentDigest,
      },
    };

    const normalized = deepClone(meta);
    const schemaValidation = validateAgainstSchema(normalized);
    if (!schemaValidation.ok) {
      throw {
        statusCode: 500,
        error: 'ARC_META_INVALID',
        reason: `Generated ARC-META failed schema validation: ${schemaValidation.errors.join('; ')}`,
      };
    }

    return normalized;
  }

  async storeARCMeta(masterId: string, document: ArcMetaV1Document): Promise<string> {
    const documentId = randomUUID();
    const now = new Date().toISOString();

    const signed = Boolean(document.integrity.signing?.signed);
    const signature = signed ? (document.integrity.signing.signature ?? null) : null;
    const sigAlg = signed ? (document.integrity.signing.sig_alg ?? null) : null;
    const keyId = document.integrity.signing?.key_id ?? null;

    this.db
      .prepare(
        `
          INSERT INTO arc_meta_documents (
            document_id, master_id, version, content_json,
            content_digest, payload_digest, schema_digest,
            signed, signature, key_id, sig_alg, published_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        documentId,
        masterId,
        VERSION,
        JSON.stringify(document, null, 2),
        document.integrity.content_digest,
        document.payload.payload_digest,
        document.payload.schema_digest,
        signed ? 1 : 0,
        signature,
        keyId,
        sigAlg,
        now,
      );

    return documentId;
  }

  getARCMeta(masterId: string): ArcMetaV1Document | null {
    const row = this.db
      .prepare(
        `
          SELECT content_json
          FROM arc_meta_documents
          WHERE master_id = ?
          ORDER BY published_at DESC
          LIMIT 1
        `,
      )
      .get(masterId);

    if (!row) return null;
    return JSON.parse(row.content_json);
  }

  verifyARCMeta(document: ArcMetaV1Document): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    const schemaValidation = validateAgainstSchema(document);
    if (!schemaValidation.ok) {
      errors.push(...schemaValidation.errors.map((e) => `SCHEMA: ${e}`));
      return { valid: false, errors };
    }

    const expectedSchemaDigest = getSchemaDigest();
    if (document.payload.schema_digest !== expectedSchemaDigest) {
      errors.push('Schema digest mismatch');
    }

    const computedPayloadDigest = computePayloadDigest(document.payload);
    if (computedPayloadDigest !== document.payload.payload_digest) {
      errors.push('Payload digest mismatch');
    }

    const computedContentDigest = computeContentDigest(document);
    if (computedContentDigest !== document.integrity.content_digest) {
      errors.push('Content digest mismatch');
    }

    return { valid: errors.length === 0, errors };
  }
}

export default ARCMetaService;
