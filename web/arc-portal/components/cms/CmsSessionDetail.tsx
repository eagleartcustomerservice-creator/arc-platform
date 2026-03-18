'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { request } from '../../lib/api-client';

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
  graph_json: string;
  graph_sha256: string;
  created_by: string;
  created_at: string;
  graph: unknown;
};

type CmsRender = {
  id: string;
  kind: 'preview' | 'master';
  status: string;
  graph_sha256: string;
  created_at: string;
  error_code: string | null;
  error_message: string | null;
};

type CmsManifest = {
  id: string;
  graph_sha256: string;
  manifest_sha256: string;
  attestation_id: string | null;
  created_at: string;
  manifest: unknown;
};

type SessionDetailResponse = {
  ok: boolean;
  data: {
    session: CmsSession;
    graphs: CmsGraph[];
    renders: CmsRender[];
    manifests: CmsManifest[];
  };
};

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

function shortSha(v: string): string {
  if (!v) return '—';
  return v.length > 16 ? `${v.slice(0, 12)}...` : v;
}

export default function CmsSessionDetail({ sessionId }: { sessionId: string }) {
  const [detail, setDetail] = useState<SessionDetailResponse['data'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [previewSize, setPreviewSize] = useState<'1024' | '2048'>('1024');
  const [workingSpace, setWorkingSpace] = useState<'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB'>('AdobeRGB1998');
  const [iccSha, setIccSha] = useState('');

  const graphSha = useMemo(() => detail?.graphs?.[0]?.graph_sha256 ?? '', [detail]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await request<SessionDetailResponse>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}`);
      setDetail(res.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load CMS session');
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    load();
  }, [load]);

  const queuePreview = useCallback(async () => {
    if (!graphSha) return;
    setNotice(null);
    try {
      const res = await request<{ ok: boolean; data: { render_id: string; queued: boolean } }>(
        `/v1/cms/sessions/${encodeURIComponent(sessionId)}/render/preview`,
        {
          method: 'POST',
          body: { graph_sha256: graphSha, size: previewSize },
        },
      );
      setNotice(`Preview render ${res.data.render_id} ${res.data.queued ? 'queued' : 'already exists'}.`);
      await load();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to queue preview render');
    }
  }, [graphSha, load, previewSize, sessionId]);

  const queueExport = useCallback(async () => {
    if (!graphSha) return;
    setNotice(null);

    const profileSha = iccSha.trim();
    if (!/^[a-fA-F0-9]{64}$/.test(profileSha)) {
      setNotice('ICC profile sha256 must be a 64-char hex value.');
      return;
    }

    try {
      const res = await request<{ ok: boolean; data: { render_id: string; queued: boolean } }>(
        `/v1/cms/sessions/${encodeURIComponent(sessionId)}/export`,
        {
          method: 'POST',
          body: {
            graph_sha256: graphSha,
            export_spec: {
              schema: 'cms.export_spec.v1',
              format: 'tiff',
              bit_depth: 16,
              color_space: workingSpace,
              embed_icc_profile_sha256: profileSha,
              dpi: { x: 300, y: 300 },
              resample: { enabled: false },
              no_stretch: true,
            },
          },
        },
      );
      setNotice(`Master export ${res.data.render_id} ${res.data.queued ? 'queued' : 'already exists'}.`);
      await load();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to queue master export');
    }
  }, [graphSha, iccSha, load, sessionId, workingSpace]);

  if (loading) {
    return <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6 text-arc-text-3">Loading session...</div>;
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-red-700/70 bg-red-900/30 p-6 text-red-300">
          {error || 'Session not found'}
        </div>
        <button onClick={load} className="px-4 py-2 rounded-lg border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-blue-700/70 bg-blue-900/30 p-4 text-blue-200 text-sm">
          {notice}
        </div>
      )}

      <section className="rounded-2xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-3">Session Summary</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <Kv label="Session ID" value={detail.session.id} mono />
          <Kv label="Asset ID" value={detail.session.asset_id} mono />
          <Kv label="Status" value={detail.session.status} />
          <Kv label="Policy ID" value={detail.session.policy_id} mono />
          <Kv label="Input MIME" value={detail.session.input_mime} />
          <Kv label="Created By" value={detail.session.created_by} mono />
          <Kv label="Input Object Key" value={detail.session.input_object_key} mono />
          <Kv label="Input SHA256" value={detail.session.input_sha256} mono />
          <Kv label="Created" value={fmtDate(detail.session.created_at)} />
          <Kv label="Updated" value={fmtDate(detail.session.updated_at)} />
        </div>
      </section>

      <section className="rounded-2xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
        <h2 className="text-lg font-semibold text-arc-text-1">Preview + Export Queue</h2>
        {!graphSha && <p className="text-sm text-arc-text-3">Create a graph version first to queue preview/export jobs.</p>}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-arc-border-1 p-4 space-y-3">
            <div className="text-sm text-arc-text-2">Preview Render</div>
            <div className="text-xs font-mono text-arc-text-3">graph_sha256: {graphSha ? shortSha(graphSha) : '—'}</div>
            <select
              value={previewSize}
              onChange={(e) => setPreviewSize(e.target.value as '1024' | '2048')}
              className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-lg px-3 py-2 text-arc-text-1"
            >
              <option value="1024">1024</option>
              <option value="2048">2048</option>
            </select>
            <button
              onClick={queuePreview}
              disabled={!graphSha}
              className="w-full px-4 py-2 rounded-lg border border-arc-border-1 text-arc-text-1 disabled:opacity-50"
            >
              Queue Preview
            </button>
          </div>

          <div className="rounded-xl border border-arc-border-1 p-4 space-y-3">
            <div className="text-sm text-arc-text-2">Master Export (TIFF16)</div>
            <select
              value={workingSpace}
              onChange={(e) => setWorkingSpace(e.target.value as 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB')}
              className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-lg px-3 py-2 text-arc-text-1"
            >
              <option value="AdobeRGB1998">AdobeRGB1998</option>
              <option value="sRGB">sRGB</option>
              <option value="ProPhotoRGB">ProPhotoRGB</option>
            </select>
            <input
              value={iccSha}
              onChange={(e) => setIccSha(e.target.value)}
              placeholder="embedded ICC sha256"
              className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-lg px-3 py-2 text-arc-text-1 font-mono"
            />
            <button
              onClick={queueExport}
              disabled={!graphSha}
              className="w-full px-4 py-2 rounded-lg border border-arc-border-1 text-arc-text-1 disabled:opacity-50"
            >
              Queue Master Export
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-3">Graph Versions</h2>
        {detail.graphs.length === 0 ? (
          <p className="text-sm text-arc-text-3">No graph versions yet.</p>
        ) : (
          <div className="space-y-3">
            {detail.graphs.map((g) => (
              <details key={g.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3">
                <summary className="cursor-pointer flex items-center justify-between gap-2">
                  <span className="text-sm text-arc-text-1">v{g.version} · {shortSha(g.graph_sha256)}</span>
                  <span className="text-xs text-arc-text-3">{fmtDate(g.created_at)}</span>
                </summary>
                <pre className="mt-3 text-xs text-arc-text-2 overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(g.graph, null, 2)}
                </pre>
              </details>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-3">Renders</h2>
        {detail.renders.length === 0 ? (
          <p className="text-sm text-arc-text-3">No render records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left border-b border-arc-border-1 text-arc-text-3 uppercase text-xs tracking-wider">
                  <th className="py-2 pr-4">Render ID</th>
                  <th className="py-2 pr-4">Kind</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Graph</th>
                  <th className="py-2 pr-4">Created</th>
                </tr>
              </thead>
              <tbody>
                {detail.renders.map((r) => (
                  <tr key={r.id} className="border-b border-arc-border-1/60">
                    <td className="py-2 pr-4 font-mono text-arc-text-1">{r.id}</td>
                    <td className="py-2 pr-4 text-arc-text-2">{r.kind}</td>
                    <td className="py-2 pr-4 text-arc-text-2">{r.status}</td>
                    <td className="py-2 pr-4 font-mono text-arc-text-3">{shortSha(r.graph_sha256)}</td>
                    <td className="py-2 pr-4 text-arc-text-3">{fmtDate(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-3">Manifests</h2>
        {detail.manifests.length === 0 ? (
          <p className="text-sm text-arc-text-3">No manifests yet.</p>
        ) : (
          <div className="space-y-3">
            {detail.manifests.map((m) => (
              <details key={m.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3">
                <summary className="cursor-pointer flex items-center justify-between gap-2">
                  <span className="text-sm text-arc-text-1">{m.id} · {shortSha(m.manifest_sha256)}</span>
                  <span className="text-xs text-arc-text-3">{fmtDate(m.created_at)}</span>
                </summary>
                <pre className="mt-3 text-xs text-arc-text-2 overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(m.manifest, null, 2)}
                </pre>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Kv({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 p-3">
      <div className="text-xs uppercase tracking-wider text-arc-text-3">{label}</div>
      <div className={`mt-1 text-sm text-arc-text-1 ${mono ? 'font-mono break-all' : ''}`}>{value || '—'}</div>
    </div>
  );
}
