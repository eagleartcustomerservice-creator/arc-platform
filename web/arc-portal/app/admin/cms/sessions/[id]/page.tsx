'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '../../../../../lib/api';
import { ExportSpecForm, type CmsExportSpecV1 } from '../../components/ExportSpecForm';
import { JsonBox } from '../../components/JsonBox';
import { RenderBadge } from '../../components/RenderBadge';

type CmsSession = {
  id: string;
  asset_id: string;
  input_object_key: string;
  input_sha256: string;
  input_mime: string;
  status: string;
  policy_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type CmsGraph = {
  id: string;
  session_id: string;
  version: number;
  graph_sha256: string;
  graph_json: unknown;
  graph?: unknown;
  created_by: string;
  created_at: string;
};

type CmsRender = {
  id: string;
  session_id: string;
  graph_sha256: string;
  kind: 'preview' | 'master';
  status: string;
  out_sha256: string | null;
  created_at: string;
};

type CmsManifest = {
  id: string;
  session_id: string;
  graph_sha256: string;
  manifest_sha256: string;
  attestation_id: string | null;
  manifest_json: unknown;
  manifest?: unknown;
  created_at: string;
};

type CmsSessionDetail = {
  session: CmsSession;
  graphs: CmsGraph[];
  renders: CmsRender[];
  manifests?: CmsManifest[];
};

type CmsSessionDetailEnvelope = {
  ok: boolean;
  data: CmsSessionDetail;
};

type CmsEnqueueResponse = { render_id: string };
type CmsEnqueueEnvelope = { ok: boolean; data: CmsEnqueueResponse };

function unwrapDetail(response: CmsSessionDetail | CmsSessionDetailEnvelope): CmsSessionDetail {
  return 'data' in response ? response.data : response;
}

function unwrapEnqueue(response: CmsEnqueueResponse | CmsEnqueueEnvelope): CmsEnqueueResponse {
  return 'data' in response ? response.data : response;
}

function parsedJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export default function CmsSessionDetailPage() {
  const params = useParams<{ id: string }>();
  const sessionId = useMemo(() => {
    if (!params?.id) return '';
    return Array.isArray(params.id) ? params.id[0] : params.id;
  }, [params]);

  const [data, setData] = useState<CmsSessionDetail | null>(null);
  const [graphSha, setGraphSha] = useState('');
  const [previewSize, setPreviewSize] = useState<1024 | 2048>(1024);
  const [renderId, setRenderId] = useState<string | null>(null);
  const [exportSpec, setExportSpec] = useState<CmsExportSpecV1 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    if (!sessionId) return;

    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<CmsSessionDetail | CmsSessionDetailEnvelope>(
        `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}`,
      );
      const payload = unwrapDetail(raw);
      setData(payload);
      if (!graphSha && payload.graphs.length > 0) {
        setGraphSha(payload.graphs[0].graph_sha256);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load session');
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, [sessionId]);

  async function enqueuePreview() {
    if (!sessionId || !graphSha) return;

    try {
      const raw = await apiFetch<CmsEnqueueResponse | CmsEnqueueEnvelope>(
        `/v1/cms/sessions/${encodeURIComponent(sessionId)}/render/preview`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ graph_sha256: graphSha, size: previewSize }),
        },
      );
      const payload = unwrapEnqueue(raw);
      setRenderId(payload.render_id);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to enqueue preview');
    }
  }

  async function enqueueExport() {
    if (!sessionId || !graphSha || !exportSpec) return;

    try {
      const raw = await apiFetch<CmsEnqueueResponse | CmsEnqueueEnvelope>(
        `/v1/cms/sessions/${encodeURIComponent(sessionId)}/export`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ graph_sha256: graphSha, export_spec: exportSpec }),
        },
      );
      const payload = unwrapEnqueue(raw);
      setRenderId(payload.render_id);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to enqueue export');
    }
  }

  if (!sessionId) return <div className="p-6 text-gray-600">Missing session ID.</div>;
  if (loading && !data) return <div className="p-6 text-gray-600">Loading…</div>;
  if (!data) return <div className="p-6 text-red-700">Unable to load session.</div>;

  const latestGraph = data.graphs[0];

  return (
    <div className="p-6 space-y-4">
      <div>
        <div className="text-lg font-semibold">CMS Session</div>
        <div className="text-xs font-mono text-gray-600">{sessionId}</div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Session</div>
        <JsonBox value={data.session} />
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Graphs</div>
        <div className="text-xs text-gray-600">Pick a graph_sha256 to render/export.</div>

        <select
          className="w-full rounded-xl border p-2 font-mono text-sm"
          value={graphSha}
          onChange={(e) => setGraphSha(e.target.value)}
        >
          <option value="">-- select graph_sha256 --</option>
          {data.graphs.map((g) => (
            <option key={g.id} value={g.graph_sha256}>
              v{g.version} • {g.graph_sha256}
            </option>
          ))}
        </select>

        {latestGraph && (
          <div className="rounded-2xl border p-3 mt-2">
            <div className="text-xs font-mono text-gray-600">latest graph_json</div>
            <JsonBox value={parsedJson(latestGraph.graph ?? latestGraph.graph_json)} />
          </div>
        )}
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Preview</div>
        <div className="flex gap-2 items-center flex-wrap">
          <select
            className="rounded-xl border p-2 text-sm"
            value={previewSize}
            onChange={(e) => setPreviewSize(Number(e.target.value) as 1024 | 2048)}
          >
            <option value={1024}>1024</option>
            <option value={2048}>2048</option>
          </select>
          <button className="rounded-xl border px-3 py-2 text-sm" disabled={!graphSha} onClick={enqueuePreview}>
            Enqueue preview
          </button>
          {renderId && <span className="text-xs font-mono text-gray-600">last render_id: {renderId}</span>}
        </div>
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <ExportSpecForm onSubmit={(spec) => setExportSpec(spec)} />
        <button
          className="rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
          disabled={!graphSha || !exportSpec}
          onClick={enqueueExport}
        >
          Enqueue master export
        </button>
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Renders</div>
        <div className="rounded-2xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-3">created</th>
                <th className="text-left p-3">render</th>
                <th className="text-left p-3">kind</th>
                <th className="text-left p-3">status</th>
                <th className="text-left p-3">out_sha</th>
              </tr>
            </thead>
            <tbody>
              {data.renders.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3 font-mono text-xs">{r.created_at}</td>
                  <td className="p-3 font-mono">{r.id}</td>
                  <td className="p-3 font-mono text-xs">{r.kind}</td>
                  <td className="p-3">
                    <RenderBadge status={r.status} />
                  </td>
                  <td className="p-3 font-mono text-xs">{r.out_sha256 ? `${r.out_sha256.slice(0, 12)}…` : '—'}</td>
                </tr>
              ))}
              {data.renders.length === 0 && (
                <tr>
                  <td className="p-3 text-gray-600" colSpan={5}>
                    No renders yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Manifests</div>
        {(data.manifests ?? []).length === 0 && <div className="text-sm text-gray-600">No manifests yet.</div>}
        {(data.manifests ?? []).map((manifest) => (
          <details key={manifest.id} className="rounded-xl border p-3">
            <summary className="cursor-pointer font-mono text-xs">
              {manifest.id} • {manifest.manifest_sha256}
            </summary>
            <div className="mt-2">
              <JsonBox value={parsedJson(manifest.manifest ?? manifest.manifest_json)} />
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
