'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getDraft, setDraft } from '../../lib/orderDraft';
import { OrderStepper } from '../../components/OrderStepper';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface Proof {
  id: string;
  order_item_id: string | null;
  asset_id: string;
  spec_id: string | null;
  crop_mode: string;
  status: string;
  version: number;
  render_url: string | null;
  dpi_effective: number | null;
  created_at: string;
}

function ProofStatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; text: string; label: string }> = {
    pending:   { bg: 'bg-arc-bg-3',       text: 'text-arc-text-2',    label: 'Pending' },
    rendering: { bg: 'bg-blue-500/20',    text: 'text-blue-400',      label: 'Rendering…' },
    ready:     { bg: 'bg-[#f77f00]/20',   text: 'text-[#f77f00]',     label: 'Ready for Review' },
    approved:  { bg: 'bg-emerald-500/20', text: 'text-emerald-400',   label: 'Approved' },
    rejected:  { bg: 'bg-red-500/20',     text: 'text-red-400',       label: 'Rejected' },
  };
  const s = map[status] ?? map.pending;
  return (
    <span className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

export default function ProofsPage() {
  const router = useRouter();
  const [draft] = useState(() => getDraft());
  const [proof, setProof] = useState<Proof | null>(null);
  const [pageStatus, setPageStatus] = useState<'triggering' | 'polling' | 'ready' | 'approved' | 'rejected' | 'error'>('triggering');
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!draft.asset_id) {
      setError('No file found. Please restart the workflow from Upload.');
      setPageStatus('error');
      return;
    }
    const customerId = sessionStorage.getItem('eagle_customer_id') ?? 'guest';
    (async () => {
      try {
        const res = await fetch(`${API}/v1/eagle/customer/proofs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            asset_id: draft.asset_id,
            order_item_id: draft.order_item_id ?? null,
            spec_id: draft.spec_id ?? null,
            crop_mode: draft.crop_mode ?? 'fit',
            customer_id: customerId,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error ?? 'Failed to create proof');
        const p: Proof = json?.data?.proof ?? json?.proof;
        setProof(p);
        setPageStatus('polling');
      } catch (e: any) {
        setError(e.message);
        setPageStatus('error');
      }
    })();

  }, []);

  useEffect(() => {
    if (pageStatus !== 'polling' || !proof) return;
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API}/v1/eagle/customer/proofs/${proof.id}`);
        const json = await res.json();
        const p: Proof = json?.data?.proof ?? json?.proof;
        if (!p) return;
        setProof(p);
        if (p.status === 'ready' || p.status === 'approved' || p.status === 'rejected') {
          setPageStatus(p.status as any);
          if (pollRef.current) clearInterval(pollRef.current);
        }
      } catch { /* ignore poll errors */ }
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [pageStatus, proof?.id]);

  const handleApprove = useCallback(async () => {
    if (!proof) return;
    setSubmitting(true);
    const customerId = sessionStorage.getItem('eagle_customer_id') ?? 'guest';
    try {
      const res = await fetch(`${API}/v1/eagle/customer/proofs/${proof.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor_id: customerId, actor_name: 'Customer' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? 'Approve failed');
      setDraft({ proof_id: proof.id });
      router.push('/checkout');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }, [proof, router]);

  const handleReject = useCallback(async () => {
    if (!proof || !rejectReason.trim()) return;
    setSubmitting(true);
    const customerId = sessionStorage.getItem('eagle_customer_id') ?? 'guest';
    try {
      const res = await fetch(`${API}/v1/eagle/customer/proofs/${proof.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor_id: customerId, reason: rejectReason, actor_name: 'Customer' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? 'Reject failed');
      router.push('/build');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
      setRejecting(false);
    }
  }, [proof, rejectReason, router]);

  const isReady = pageStatus === 'ready' || pageStatus === 'approved';
  const isPolling = pageStatus === 'triggering' || pageStatus === 'polling';

  return (
    <div className="space-y-6">
      <OrderStepper current="proofs" />
      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Proof Approval</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Review your print proof. Approve to proceed to checkout, or reject to adjust your configuration.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-400">
          {error} — <Link href="/upload" className="underline">Start over</Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 aspect-[4/3] flex items-center justify-center relative">
            {proof?.render_url ? (
              <img src={proof.render_url} alt="Proof render" className="w-full h-full object-contain rounded-xl" />
            ) : (
              <div className="text-center text-arc-text-3">
                <div className="text-6xl mb-3">🖨</div>
                {isPolling ? (
                  <div className="text-sm animate-pulse">Generating proof render…</div>
                ) : (
                  <div className="text-sm">Proof v{proof?.version ?? 1}</div>
                )}
                {proof && (
                  <div className="text-xs mt-1 text-arc-text-3">
                    {draft.spec_name ?? proof.spec_id}
                    {proof.dpi_effective ? ` · ${proof.dpi_effective} DPI` : ''}
                    {` · ${proof.crop_mode}`}
                  </div>
                )}
              </div>
            )}
            <div className="absolute bottom-4 right-4 flex gap-1">
              {['−', '+', '⤢'].map((icon) => (
                <button key={icon} className="w-8 h-8 rounded-lg border border-arc-border-2 text-arc-text-3 hover:text-arc-text-1 text-xs flex items-center justify-center">{icon}</button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 text-xs text-blue-300">
            <strong>Color Note:</strong> This digital proof is for layout and cropping verification only.
            Final print color is managed by our EFOS color pipeline with calibrated ICC profiles.
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Proof Status</h3>
            {proof ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-arc-text-3">Version</span>
                  <span className="text-xs text-arc-text-2">v{proof.version}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-arc-text-3">Status</span>
                  <ProofStatusBadge status={proof.status} />
                </div>
                {proof.dpi_effective != null && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-arc-text-3">Effective DPI</span>
                    <span className="text-xs text-arc-text-2">{proof.dpi_effective}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-arc-text-3">Crop mode</span>
                  <span className="text-xs text-arc-text-2 capitalize">{proof.crop_mode}</span>
                </div>
              </div>
            ) : (
              <div className="text-xs text-arc-text-3">{isPolling ? 'Creating proof…' : '—'}</div>
            )}
          </div>

          {isReady && !rejecting && (
            <div className="space-y-2">
              <button
                onClick={handleApprove}
                disabled={submitting}
                className="w-full px-4 py-3 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] disabled:opacity-50 text-black text-sm font-semibold transition-colors"
              >
                {submitting ? 'Approving…' : '✓ Approve — Proceed to Checkout →'}
              </button>
              <button
                onClick={() => setRejecting(true)}
                className="w-full px-4 py-2.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/5 text-sm transition-colors"
              >
                Request Changes
              </button>
            </div>
          )}

          {isReady && rejecting && (
            <div className="rounded-xl border border-red-500/20 bg-arc-bg-2 p-4 space-y-3">
              <h4 className="text-sm font-semibold text-arc-text-1">Describe the changes needed</h4>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. crop is too tight on the left side…"
                rows={3}
                className="w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-red-500/40 resize-none"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleReject}
                  disabled={submitting || !rejectReason.trim()}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                >
                  {submitting ? 'Sending…' : 'Submit'}
                </button>
                <button onClick={() => setRejecting(false)} className="px-4 py-2.5 rounded-lg border border-arc-border-2 text-arc-text-2 text-sm transition-colors">
                  Cancel
                </button>
              </div>
            </div>
          )}

          {isPolling && (
            <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 text-center">
              <div className="text-2xl mb-2">⏳</div>
              <div className="text-sm text-arc-text-2">Rendering proof…</div>
              <div className="text-xs text-arc-text-3 mt-1">Checking every 5 seconds</div>
            </div>
          )}

          <Link href="/build" className="block text-center text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">
            ← Back to configuration
          </Link>
        </div>
      </div>
    </div>
  );
}
