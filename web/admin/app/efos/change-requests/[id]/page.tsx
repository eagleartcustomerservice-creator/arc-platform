"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiFetch, ApiError } from "../../../../lib/api";

type CR = {
  change_request_id: string;
  recommendation_id: string | null;
  kind: string;
  status: string;
  title: string;
  rationale: string;
  proposed_change_json: string;
  proposed_change_hash: string;
  policy_snapshot_version: number | null;
  policy_snapshot_hash: string | null;
  proposed_by: string;
  approved_by: string | null;
  applied_by: string | null;
  proposed_at: string;
  approved_at: string | null;
  applied_at: string | null;
  rejected_at: string | null;
  reject_reason: string | null;
};

type CREvent = {
  event_id: string;
  kind: string;
  actor: string;
  details_json: string;
  created_at: string;
};

export default function ChangeRequestDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [cr, setCr] = useState<CR | null>(null);
  const [events, setEvents] = useState<CREvent[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectInput, setShowRejectInput] = useState(false);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  }

  async function load() {
    setErr(null);
    try {
      const data = await apiFetch<{ change_request: CR; events: CREvent[] }>(
        `/v1/efos/change-requests/${encodeURIComponent(id)}`
      );
      setCr(data.change_request);
      setEvents(data.events ?? []);
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        setErr(`${e.message} (${e.status})`);
      } else {
        setErr(e instanceof Error ? e.message : "Failed to load.");
      }
    }
  }

  useEffect(() => { load(); }, [id]);

  async function approve() {
    if (!cr) return;
    setBusy("approve");
    setErr(null);
    try {
      await apiFetch(`/v1/efos/change-requests/${encodeURIComponent(id)}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: "user:admin" }),
      });
      showToast("✓ Change request approved.");
      await load();
    } catch (e: unknown) {
      if (e instanceof ApiError) setErr(`${e.message} (${e.code ?? e.status})`);
      else setErr(e instanceof Error ? e.message : "Approve failed.");
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!cr) return;
    setBusy("apply");
    setErr(null);
    try {
      const result = await apiFetch<{ policy_version: number; policy_hash: string }>(
        `/v1/efos/change-requests/${encodeURIComponent(id)}/apply`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ actor: "user:admin" }),
        }
      );
      showToast(`✓ Applied. Policy bundle now v${result.policy_version} (${result.policy_hash.slice(0, 12)}…).`);
      await load();
    } catch (e: unknown) {
      if (e instanceof ApiError) setErr(`${e.message} (${e.code ?? e.status})`);
      else setErr(e instanceof Error ? e.message : "Apply failed.");
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    if (!cr) return;
    setBusy("reject");
    setErr(null);
    try {
      await apiFetch(`/v1/efos/change-requests/${encodeURIComponent(id)}/reject`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: "user:admin", reason: rejectReason || null }),
      });
      showToast("Change request rejected.");
      setShowRejectInput(false);
      setRejectReason("");
      await load();
    } catch (e: unknown) {
      if (e instanceof ApiError) setErr(`${e.message} (${e.code ?? e.status})`);
      else setErr(e instanceof Error ? e.message : "Reject failed.");
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (!cr) return;
    if (!confirm("Cancel this change request?")) return;
    setBusy("cancel");
    setErr(null);
    try {
      await apiFetch(`/v1/efos/change-requests/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: "user:admin" }),
      });
      showToast("Change request cancelled.");
      await load();
    } catch (e: unknown) {
      if (e instanceof ApiError) setErr(`${e.message} (${e.code ?? e.status})`);
      else setErr(e instanceof Error ? e.message : "Cancel failed.");
    } finally {
      setBusy(null);
    }
  }

  const canApprove = cr?.status === "proposed";
  const canApply = cr?.status === "approved";
  const canReject = cr?.status === "proposed" || cr?.status === "approved";
  const canCancel = cr?.status === "proposed" || cr?.status === "approved";
  const isBusy = busy !== null;

  return (
    <div style={{ padding: 24 }}>
      {/* Nav */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>Change Request</div>
          <div style={{ fontFamily: "monospace", fontSize: 12, opacity: 0.7, marginTop: 2 }}>{id}</div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/efos/change-requests" style={linkBtn()}>← Back</Link>
          <button onClick={() => load().catch((e) => setErr(e.message))} style={btn()}>Refresh</button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div style={{ marginTop: 10, padding: "8px 14px", borderRadius: 10, background: "#0f1a0f", border: "1px solid #2a4a2a", fontSize: 13 }}>
          {toast}
        </div>
      )}

      {/* Error */}
      {err && <div style={errBox()}>{err}</div>}

      {!cr && !err && <div style={{ marginTop: 20, opacity: 0.7 }}>Loading…</div>}

      {cr && (
        <>
          {/* Status row */}
          <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <StatusBadge status={cr.status} />
            <Badge tone="neutral">{cr.kind}</Badge>
            <span style={{ fontSize: 12, opacity: 0.75 }}>proposed {cr.proposed_at.slice(0, 16).replace("T", " ")}</span>
            {cr.approved_at && (
              <span style={{ fontSize: 12, opacity: 0.75 }}>approved {cr.approved_at.slice(0, 16).replace("T", " ")}</span>
            )}
            {cr.applied_at && (
              <span style={{ fontSize: 12, opacity: 0.75 }}>applied {cr.applied_at.slice(0, 16).replace("T", " ")}</span>
            )}
          </div>

          {/* Detail card */}
          <div style={{ marginTop: 14, padding: 18, borderRadius: 14, border: "1px solid #2a2a2a", background: "#0f0f0f" }}>
            <div style={{ fontWeight: 900, fontSize: 16 }}>{cr.title}</div>
            <div style={{ marginTop: 6, fontSize: 13, opacity: 0.85 }}>{cr.rationale}</div>

            <div style={{ marginTop: 10, display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12, opacity: 0.7 }}>
              <span>proposed by: <code>{cr.proposed_by}</code></span>
              {cr.approved_by && <span>approved by: <code>{cr.approved_by}</code></span>}
              {cr.applied_by && <span>applied by: <code>{cr.applied_by}</code></span>}
            </div>

            {cr.recommendation_id && (
              <div style={{ marginTop: 8, fontSize: 12, opacity: 0.65 }}>
                from recommendation: <code>{cr.recommendation_id}</code>
              </div>
            )}

            {cr.policy_snapshot_version != null && (
              <div style={{ marginTop: 6, fontSize: 12, opacity: 0.65 }}>
                policy bundle v{cr.policy_snapshot_version}
                {cr.policy_snapshot_hash && (
                  <code style={{ marginLeft: 8 }}>{cr.policy_snapshot_hash.slice(0, 16)}…</code>
                )}
              </div>
            )}

            {cr.reject_reason && (
              <div style={{ marginTop: 8, padding: "6px 10px", borderRadius: 8, border: "1px solid #4a2a2a", background: "#1a0f0f", fontSize: 13 }}>
                Rejection reason: {cr.reject_reason}
              </div>
            )}

            {/* Actions */}
            <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
              {canApprove && (
                <button onClick={approve} style={btnPrimary()} disabled={isBusy}>
                  {busy === "approve" ? "Approving…" : "✓ Approve"}
                </button>
              )}
              {canApply && (
                <button onClick={apply} style={btnApply()} disabled={isBusy}>
                  {busy === "apply" ? "Applying…" : "⚡ Apply"}
                </button>
              )}
              {canReject && !showRejectInput && (
                <button onClick={() => setShowRejectInput(true)} style={btnDanger()} disabled={isBusy}>
                  Reject
                </button>
              )}
              {canCancel && !showRejectInput && (
                <button onClick={cancel} style={btn()} disabled={isBusy}>
                  {busy === "cancel" ? "Cancelling…" : "Cancel"}
                </button>
              )}
            </div>

            {/* Reject input */}
            {showRejectInput && (
              <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Rejection reason (optional)"
                  style={{ flex: 1, minWidth: 200, padding: "8px 12px", borderRadius: 10, border: "1px solid #4a2a2a", background: "#111", color: "#fff" }}
                />
                <button onClick={reject} style={btnDanger()} disabled={isBusy}>
                  {busy === "reject" ? "Rejecting…" : "Confirm Reject"}
                </button>
                <button onClick={() => setShowRejectInput(false)} style={btn()}>Cancel</button>
              </div>
            )}
          </div>

          {/* Proposed change JSON */}
          <div style={{ marginTop: 14, padding: 14, borderRadius: 14, border: "1px solid #2a2a2a", background: "#0f0f0f" }}>
            <div style={{ fontWeight: 900, marginBottom: 8, fontSize: 13, opacity: 0.9 }}>Proposed Change</div>
            <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 6, fontFamily: "monospace" }}>
              hash: {cr.proposed_change_hash}
            </div>
            <pre style={preStyle()}>
              {(() => {
                try { return JSON.stringify(JSON.parse(cr.proposed_change_json), null, 2); }
                catch { return cr.proposed_change_json; }
              })()}
            </pre>
          </div>

          {/* Event log */}
          {events.length > 0 && (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 14, border: "1px solid #2a2a2a", background: "#0f0f0f" }}>
              <div style={{ fontWeight: 900, marginBottom: 10, fontSize: 13, opacity: 0.9 }}>Event Timeline</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {events.map((ev) => {
                  let details: Record<string, unknown> = {};
                  try { details = JSON.parse(ev.details_json); } catch { /* ignore */ }
                  return (
                    <div key={ev.event_id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "8px 0", borderTop: "1px solid #1a1a1a" }}>
                      <div style={{ width: 10, height: 10, borderRadius: "50%", background: eventDotColor(ev.kind), marginTop: 3, flexShrink: 0 }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800 }}>{ev.kind}</div>
                        <div style={{ fontSize: 12, opacity: 0.7, marginTop: 1 }}>
                          {ev.actor} · {ev.created_at.slice(0, 16).replace("T", " ")}
                        </div>
                        {Object.keys(details).length > 0 && (
                          <pre style={{ ...preStyle(), marginTop: 4, fontSize: 11 }}>
                            {JSON.stringify(details, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function eventDotColor(kind: string): string {
  if (kind === "applied") return "#4ade80";
  if (kind === "approved") return "#facc15";
  if (kind === "rejected" || kind === "cancelled") return "#f87171";
  return "#666";
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const tone: "good" | "bad" | "warn" | "neutral" =
    status === "applied" ? "good" :
    status === "rejected" || status === "cancelled" ? "bad" :
    status === "approved" ? "warn" :
    "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

function Badge({ tone, children }: { tone: "good" | "bad" | "warn" | "neutral"; children: React.ReactNode }) {
  const bg = tone === "good" ? "#0f1a0f" : tone === "bad" ? "#2a0f0f" : tone === "warn" ? "#1a1500" : "#111";
  const border = tone === "good" ? "#2a4a2a" : tone === "bad" ? "#4a2a2a" : tone === "warn" ? "#3a3000" : "#333";
  return (
    <span style={{ padding: "2px 10px", borderRadius: 999, border: `1px solid ${border}`, background: bg, fontSize: 12, fontWeight: 800 }}>
      {children}
    </span>
  );
}

function btn() { return { padding: "8px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", cursor: "pointer", fontSize: 13 } as const; }
function btnPrimary() { return { padding: "8px 14px", borderRadius: 10, border: "1px solid #2a4a2a", background: "#0f1a0f", color: "#fff", cursor: "pointer", fontWeight: 900, fontSize: 13 } as const; }
function btnApply() { return { padding: "8px 14px", borderRadius: 10, border: "1px solid #3a3000", background: "#1a1500", color: "#fff", cursor: "pointer", fontWeight: 900, fontSize: 13 } as const; }
function btnDanger() { return { padding: "8px 14px", borderRadius: 10, border: "1px solid #4a2a2a", background: "#2a0f0f", color: "#fff", cursor: "pointer", fontWeight: 900, fontSize: 13 } as const; }
function linkBtn() { return { display: "inline-block", padding: "6px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", textDecoration: "none", fontSize: 12 } as const; }
function errBox() { return { marginTop: 14, padding: 12, borderRadius: 12, border: "1px solid #4a2a2a", background: "#1a0f0f", fontSize: 13 } as const; }
function preStyle() { return { margin: 0, padding: 10, borderRadius: 10, border: "1px solid #1f1f1f", background: "#0b0b0b", color: "#ccc", fontSize: 12, overflowX: "auto" as const, whiteSpace: "pre-wrap" as const } as const; }
