"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, ApiError } from "../../../lib/api";

type Rec = {
  recommendation_id: string;
  kind: string;
  status: string;
  severity: string;
  confidence: number;
  title: string;
  summary: string;
  source: string;
  model_name: string | null;
  created_at: string;
  updated_at: string;
  /** Server-computed: true if recommendation_json.proposed_change is present */
  has_proposed_change: boolean;
};

// ── Inner (uses useSearchParams) ─────────────────────────────────────────────

function RecommendationsInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const status = sp.get("status") ?? "open";
  const kind = sp.get("kind") ?? "";

  const [rows, setRows] = useState<Rec[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set(k, v);
    else u.searchParams.delete(k);
    router.push(u.pathname + "?" + u.searchParams.toString());
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams({ status, limit: "50" });
      if (kind) qs.set("kind", kind);
      const data = await apiFetch<{ rows: Rec[] }>(`/v1/efos/recommendations?${qs}`);
      setRows(data.rows ?? []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [status, kind]);

  async function dismiss(id: string) {
    setBusyId(id);
    setErr(null);
    try {
      await apiFetch(`/v1/efos/recommendations/${encodeURIComponent(id)}/dismiss`, { method: "POST" });
      showToast("Recommendation dismissed.");
      await load();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Dismiss failed");
    } finally {
      setBusyId(null);
    }
  }

  async function createCR(rec: Rec) {
    setBusyId(rec.recommendation_id);
    setErr(null);
    try {
      // Pull the full recommendation to get its recommendation_json payload
      const detail = await apiFetch<{ recommendation: Rec & { recommendation_json: string } }>(
        `/v1/efos/recommendations/${encodeURIComponent(rec.recommendation_id)}`
      );
      let proposedChange: object;
      try {
        const recJson = JSON.parse(detail.recommendation.recommendation_json ?? "{}");
        proposedChange = recJson.proposed_change ?? {
          schema_version: 1,
          kind: "policy_bundle_update",
          apply_strategy: "atomic",
          patch: [
            { op: "replace", path: "/ops/recommendations/last_accepted_id", value: rec.recommendation_id }
          ],
          guardrails: {
            allowed_paths_prefixes: ["/color", "/screening", "/transport", "/ops"],
            deny_paths: ["/secrets", "/keys", "/auth"],
            requires_operator_confirm: true
          }
        };
      } catch {
        proposedChange = {
          schema_version: 1,
          kind: "policy_bundle_update",
          apply_strategy: "atomic",
          patch: [
            { op: "replace", path: "/ops/recommendations/last_accepted_id", value: rec.recommendation_id }
          ],
          guardrails: {
            allowed_paths_prefixes: ["/color", "/screening", "/transport", "/ops"],
            deny_paths: ["/secrets", "/keys", "/auth"],
            requires_operator_confirm: true
          }
        };
      }

      const result = await apiFetch<{ change_request_id: string }>(`/v1/efos/change-requests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recommendation_id: rec.recommendation_id,
          kind: "policy_bundle_update",
          title: `Apply: ${rec.title}`,
          rationale: `Created from recommendation ${rec.recommendation_id}. Source: ${rec.source}.`,
          proposed_by: "user:admin",
          proposed_change: proposedChange,
        }),
      });

      router.push(`/efos/change-requests/${encodeURIComponent(result.change_request_id)}`);
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        setErr(`${e.message} (${e.code ?? e.status})`);
      } else {
        setErr(e instanceof Error ? e.message : "Create CR failed");
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>Recommendations</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            Advisory outputs (AI / rules / operator). Convert to Change Requests to apply safely.
          </div>
        </div>
        <Link href="/efos/change-requests" style={linkBtn()}>Change Requests ↗</Link>
      </div>

      {/* Filters */}
      <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Select
          label="Status"
          value={status}
          onChange={(v) => setParam("status", v)}
          options={["open", "accepted", "dismissed", "superseded"]}
        />
        <input
          value={kind}
          onChange={(e) => setParam("kind", e.target.value)}
          placeholder="kind filter (optional)"
          style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff" }}
        />
        <button onClick={load} style={btn()}>Refresh</button>
      </div>

      {/* Toast */}
      {toast && (
        <div style={{ marginTop: 10, padding: "8px 14px", borderRadius: 10, background: "#0f1a0f", border: "1px solid #2a4a2a", fontSize: 13 }}>
          {toast}
        </div>
      )}

      {/* Error */}
      {err && <div style={errBox()}>{err}</div>}
      {loading && <div style={{ marginTop: 14, opacity: 0.8 }}>Loading…</div>}

      {/* Table */}
      <div style={{ marginTop: 14, border: "1px solid #1f1f1f", borderRadius: 14, overflow: "hidden", background: "#0f0f0f" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 12, opacity: 0.85 }}>
              <th style={th()}>Created</th>
              <th style={th()}>Kind</th>
              <th style={th()}>Severity</th>
              <th style={th()}>Confidence</th>
              <th style={th()}>Title / Summary</th>
              <th style={th()}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.recommendation_id} style={{ borderTop: "1px solid #1f1f1f" }}>
                <td style={td()}>
                  <div style={{ fontFamily: "monospace", fontSize: 12 }}>{r.created_at.slice(0, 16).replace("T", " ")}</div>
                  <div style={{ fontSize: 11, opacity: 0.7, marginTop: 2 }}>
                    {r.source}{r.model_name ? ` / ${r.model_name}` : ""}
                  </div>
                </td>
                <td style={td()}><Badge tone="neutral">{r.kind}</Badge></td>
                <td style={td()}>
                  <Badge tone={r.severity === "critical" ? "bad" : r.severity === "warning" ? "warn" : "good"}>
                    {r.severity}
                  </Badge>
                </td>
                <td style={td()}>
                  <span style={{ fontFamily: "monospace", fontSize: 12 }}>{(r.confidence ?? 0).toFixed(2)}</span>
                  <div style={{ marginTop: 4 }}>
                    {r.has_proposed_change
                      ? <Badge tone="good">ACTIONABLE</Badge>
                      : <Badge tone="neutral">RUNBOOK</Badge>}
                  </div>
                </td>
                <td style={td()}>
                  <div style={{ fontWeight: 800 }}>{r.title}</div>
                  <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>{r.summary}</div>
                  <div style={{ fontFamily: "monospace", fontSize: 11, opacity: 0.55, marginTop: 4 }}>
                    {r.recommendation_id}
                  </div>
                </td>
                <td style={td()}>
                  {r.status === "open" || r.status === "accepted" ? (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        onClick={() => createCR(r)}
                        style={{
                          ...btnPrimary(),
                          opacity: r.has_proposed_change ? 1 : 0.45,
                          cursor: r.has_proposed_change ? "pointer" : "not-allowed",
                        }}
                        disabled={busyId === r.recommendation_id || !r.has_proposed_change}
                        title={r.has_proposed_change
                          ? "Create Change Request from proposed_change"
                          : "No proposed_change in recommendation_json"}
                      >
                        {busyId === r.recommendation_id ? "…" : "Create CR"}
                      </button>
                      {r.status === "open" && (
                        <button
                          onClick={() => dismiss(r.recommendation_id)}
                          style={btn()}
                          disabled={busyId === r.recommendation_id}
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  ) : (
                    <Badge tone="neutral">{r.status}</Badge>
                  )}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: 16, opacity: 0.6, fontSize: 13 }}>
                  No recommendations with status="{status}".
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Suspense shell ────────────────────────────────────────────────────────────

export default function RecommendationsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, opacity: 0.7 }}>Loading…</div>}>
      <RecommendationsInner />
    </Suspense>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Badge({ tone, children }: { tone: "good" | "bad" | "warn" | "neutral"; children: React.ReactNode }) {
  const bg = tone === "good" ? "#0f1a0f" : tone === "bad" ? "#2a0f0f" : tone === "warn" ? "#1a1500" : "#111";
  const border = tone === "good" ? "#2a4a2a" : tone === "bad" ? "#4a2a2a" : tone === "warn" ? "#3a3000" : "#333";
  return (
    <span style={{ padding: "2px 10px", borderRadius: 999, border: `1px solid ${border}`, background: bg, fontSize: 12, fontWeight: 800 }}>
      {children}
    </span>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, opacity: 0.9 }}>
      <span style={{ opacity: 0.75 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff" }}
      >
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

function btn() { return { padding: "8px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", cursor: "pointer", fontSize: 13 } as const; }
function btnPrimary() { return { padding: "8px 14px", borderRadius: 10, border: "1px solid #2a4a2a", background: "#0f1a0f", color: "#fff", cursor: "pointer", fontWeight: 900, fontSize: 13 } as const; }
function linkBtn() { return { display: "inline-block", padding: "6px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", textDecoration: "none", fontSize: 12 } as const; }
function th() { return { padding: 10, borderBottom: "1px solid #1f1f1f" } as const; }
function td() { return { padding: 10, verticalAlign: "top" as const } as const; }
function errBox() { return { marginTop: 14, padding: 12, borderRadius: 12, border: "1px solid #4a2a2a", background: "#1a0f0f", fontSize: 13 } as const; }
