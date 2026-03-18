import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { canonicalize } from 'json-canonicalize';

const require = createRequire(import.meta.url);

function sha256HexUtf8(value: string): string {
  return crypto.createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

function safeVersion(pkg: unknown): string | null {
  if (!pkg || typeof pkg !== 'object') return null;
  const version = (pkg as { version?: unknown }).version;
  return typeof version === 'string' ? version : null;
}

function readPackageVersion(pkgName: string): string | null {
  try {
    return safeVersion(require(`${pkgName}/package.json`));
  } catch {
    return null;
  }
}

export async function getEngineFingerprint(): Promise<{
  cms_engine_build_id: string;
  cms_worker_version: string;
  runtime: {
    node: string;
    sharp: string | null;
    lcms: string | null;
  };
}> {
  const cms_engine_build_id = (
    process.env.CMS_ENGINE_BUILD_ID
    || process.env.GIT_SHA
    || process.env.BUILD_SHA
    || 'dev'
  ).trim();

  const cms_worker_version = (process.env.CMS_WORKER_VERSION || 'v1').trim();

  return {
    cms_engine_build_id,
    cms_worker_version,
    runtime: {
      node: process.version,
      sharp: readPackageVersion('sharp'),
      lcms: process.env.LCMS_VERSION ?? null,
    },
  };
}

export async function buildMasterManifest(args: {
  session: any;
  graph_sha256: string;
  policy: {
    policy_id: string;
    working_space?: string | null;
    source_profile_sha256?: string | null;
  };
  output: {
    object_key: string;
    sha256: string;
    bytes: number;
    w: number;
    h: number;
    dpi_x: number;
    dpi_y: number;
    icc_profile_sha256: string;
  };
}) {
  const engine = await getEngineFingerprint();

  const manifest = {
    schema: 'cms.master_manifest.v1.1',
    engine,
    session_id: args.session.id,
    asset_id: args.session.asset_id,
    input: {
      object_key: args.session.input_object_key,
      sha256: args.session.input_sha256,
      mime: args.session.input_mime,
    },
    policy: {
      policy_id: args.policy.policy_id,
      working_space: args.policy.working_space ?? null,
      profiles: {
        source_profile_sha256: args.policy.source_profile_sha256 ?? null,
        device_link_sha256: null,
      },
    },
    edit_graph_sha256: args.graph_sha256,
    export: {
      object_key: args.output.object_key,
      sha256: args.output.sha256,
      bytes: args.output.bytes,
      w: args.output.w,
      h: args.output.h,
      dpi_x: args.output.dpi_x,
      dpi_y: args.output.dpi_y,
      icc_profile_sha256: args.output.icc_profile_sha256,
    },
    created_at: new Date().toISOString(),
  };

  const json = canonicalize(manifest as object);
  const manifest_sha256 = sha256HexUtf8(json);

  return { manifest, json, manifest_sha256 };
}
