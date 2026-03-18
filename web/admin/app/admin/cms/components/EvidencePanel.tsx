'use client';

import { useEffect, useImperativeHandle, useState, forwardRef } from 'react';
import { apiFetch } from '../../../../lib/api';

type EvidenceItem = {
  link_row_id: string;
  evidence_id: string;
  kind: string;
  evidence_sha256: string;
  attestation_id: string | null;
  action_id: string | null;
  created_by: string;
  created_at: string;
};

export type EvidencePanelApi = { refresh: () => Promise<void> };

type Props = {
  linkType: string;
  linkId: string;
};

export const EvidencePanel = forwardRef<EvidencePanelApi, Props>(function EvidencePanel({ linkType, linkId }, ref) {
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchEvidence() {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<any>(
        `/v1/admin/cms/evidence/by-link?link_type=${encodeURIComponent(linkType)}&link_id=${encodeURIComponent(linkId)}`,
      );
      const data = raw?.data ?? raw;
      setItems(data?.items ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load evidence');
    } finally {
      setLoading(false);
    }
  }

  useImperativeHandle(ref, () => ({ refresh: fetchEvidence }), [linkType, linkId]);

  useEffect(() => {
    if (linkType && linkId) {
      fetchEvidence();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkType, linkId]);

  return (
    <div className="rounded-2xl border p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold">Evidence</div>
        <button
          className="rounded-xl border px-3 py-1 text-xs"
          onClick={fetchEvidence}
          disabled={loading}
        >
          {loading ? 'Loading\u2026' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="text-xs text-red-600">{error}</div>
      )}

      {items.length === 0 && !loading && (
        <div className="text-sm text-gray-600">No evidence attached.</div>
      )}

      {items.length > 0 && (
        <div className="rounded-2xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-3">evidence_id</th>
                <th className="text-left p-3">kind</th>
                <th className="text-left p-3">sha256</th>
                <th className="text-left p-3">attestation</th>
                <th className="text-left p-3">created</th>
                <th className="text-left p-3">by</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.link_row_id} className="border-t">
                  <td className="p-3 font-mono text-xs">{item.evidence_id}</td>
                  <td className="p-3 text-xs">{item.kind}</td>
                  <td className="p-3 font-mono text-xs" title={item.evidence_sha256}>
                    {item.evidence_sha256.slice(0, 12)}\u2026
                  </td>
                  <td className="p-3 font-mono text-xs">
                    {item.attestation_id ?? '\u2014'}
                  </td>
                  <td className="p-3 font-mono text-xs">{item.created_at}</td>
                  <td className="p-3 text-xs">{item.created_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
});
