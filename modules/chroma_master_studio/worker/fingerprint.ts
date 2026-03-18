import crypto from 'node:crypto';

export function sha256HexUtf8(value: string): string {
  return crypto.createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

export function stableJson(obj: unknown): string {
  // v1: deterministic enough for controlled object construction.
  return JSON.stringify(obj);
}

export function getRenderExecutionIdentity(): { engine_build_id: string; worker_version: string } {
  const engine_build_id = (
    process.env.CMS_ENGINE_BUILD_ID
    || process.env.GIT_SHA
    || process.env.BUILD_SHA
    || 'dev'
  ).trim();

  const worker_version = (process.env.CMS_WORKER_VERSION || 'v1').trim();

  return {
    engine_build_id: engine_build_id || 'dev',
    worker_version: worker_version || 'v1',
  };
}

export function buildRenderFingerprint(args: {
  input_sha256: string;
  graph_sha256: string;
  cpc_snapshot_sha256: string;
  kind: 'preview' | 'master' | 'proof';
  preview_size?: number | null;
  export_spec_sha256?: string | null;
  engine_build_id: string;
  worker_version: string;
}): string {
  const payload = {
    schema: 'cms.render_fingerprint.v1',
    input_sha256: String(args.input_sha256).toLowerCase(),
    graph_sha256: String(args.graph_sha256).toLowerCase(),
    cpc_snapshot_sha256: String(args.cpc_snapshot_sha256).toLowerCase(),
    kind: args.kind,
    preview_size: args.preview_size ?? null,
    export_spec_sha256: args.export_spec_sha256 ? String(args.export_spec_sha256).toLowerCase() : null,
    engine_build_id: args.engine_build_id,
    worker_version: args.worker_version,
  };

  return sha256HexUtf8(stableJson(payload));
}
