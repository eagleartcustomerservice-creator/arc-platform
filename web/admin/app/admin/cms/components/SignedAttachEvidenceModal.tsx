'use client';

import { useState } from 'react';
import { apiFetch } from '../../../../lib/api';

type Props = {
  open: boolean;
  onClose: () => void;
  linkType: string;
  linkId: string;
  evidenceId: string | null;
  onExecuted?: (result: { action_id?: string; approval_request_id?: string }) => void;
};

export function SignedAttachEvidenceModal({ open, onClose, linkType, linkId, evidenceId, onExecuted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ action_id?: string; approval_request_id?: string } | null>(null);

  if (!open) return null;

  async function handleAttach() {
    if (!evidenceId || !linkId) return;
    setBusy(true);
    setError(null);
    try {
      const raw = await apiFetch<any>(`/v1/admin/cms/evidence/${encodeURIComponent(evidenceId!)}/attach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          link_type: linkType,
          link_id: linkId,
        }),
      });
      const res = raw?.data ?? raw;
      setResult(res);
      onExecuted?.(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Attach failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl border shadow-lg p-6 w-full max-w-md space-y-4">
        <div className="text-sm font-semibold">Attach Evidence (Signed Action)</div>

        <div className="space-y-1 text-xs font-mono text-gray-600">
          <div>link_type: {linkType}</div>
          <div>link_id: {linkId}</div>
          <div>evidence_id: {evidenceId ?? '—'}</div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {result ? (
          <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700 space-y-1">
            <div>Evidence attached successfully.</div>
            {result.action_id && <div className="font-mono text-xs">action_id: {result.action_id}</div>}
            {result.approval_request_id && (
              <div className="font-mono text-xs">approval_request_id: {result.approval_request_id}</div>
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-600">
            This will attach the verify bundle as signed evidence on the incident.
            {linkType === 'incident' && ' Critical incidents require approval before the attachment is finalized.'}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button className="rounded-xl border px-4 py-2 text-sm" onClick={onClose}>
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && (
            <button
              className="rounded-xl border px-4 py-2 text-sm bg-blue-600 text-white disabled:opacity-50"
              onClick={handleAttach}
              disabled={busy || !evidenceId}
            >
              {busy ? 'Attaching\u2026' : 'Attach evidence'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
