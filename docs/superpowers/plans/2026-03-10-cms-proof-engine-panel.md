# CMS Proof Engine Panel Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a slide-out proof engine panel to Chroma Master Studio that lets technicians send the current image to a proofing printer via the EFOS RIP pipeline during capture sessions.

**Architecture:** A ~520px right-side panel in StudioShell that replaces canvas width when open, with the left EditSidebar hidden to maximize space. The panel chains the existing CMS proof render API with EFOS RIP job creation — no new backend routes. Uses Chroma cyan (#00b4d8) theme throughout.

**Tech Stack:** React 19, Next.js 15, TypeScript, existing `api.efosRip.*` and `api.cms.*` client methods, Tailwind CSS with ARC design tokens.

**Spec:** `docs/superpowers/specs/2026-03-10-cms-proof-engine-panel-design.md`

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `web/chroma-portal/components/studio/ProofEnginePanel.tsx` | Create | Main panel: telemetry, settings, roll preview, pipeline orchestration |
| `web/chroma-portal/components/studio/StudioToolbar.tsx` | Modify | Add "Generate Proof" button with cyan styling |
| `web/chroma-portal/components/studio/StudioShell.tsx` | Modify | Wire panel state, layout toggle, props |

---

## Chunk 1: Toolbar + Panel Component

### Task 1: Add "Generate Proof" button to StudioToolbar

**Files:**
- Modify: `web/chroma-portal/components/studio/StudioToolbar.tsx`

- [ ] **Step 1: Add new props to StudioToolbarProps interface**

In `StudioToolbar.tsx`, add these props to the `StudioToolbarProps` interface (after line 41, the `onOpenFile` prop):

```typescript
  /** Toggle proof engine panel */
  onGenerateProof?: () => void;
  /** Whether proof panel is open */
  proofPanelOpen?: boolean;
```

- [ ] **Step 2: Destructure new props in component**

Add to the destructured props in the function signature (after `workingSpace = 'AdobeRGB1998'`):

```typescript
  onGenerateProof,
  proofPanelOpen = false,
```

- [ ] **Step 3: Add the "Generate Proof" button in the right action group**

In the JSX, find the right actions `<div>` (the one containing "AI Edit", "Create Derivative", "Commit for Proof", and "Transfer Assets" buttons — starts around line 198). Insert the "Generate Proof" button BEFORE the "Create Derivative" button.

```tsx
        {/* Generate Proof — requires backend session */}
        {!isDemo && onGenerateProof && (
          <button
            type="button"
            onClick={onGenerateProof}
            className={[
              'flex items-center gap-1.5 rounded-[var(--arc-radius-button)] px-3 py-1.5 text-xs font-semibold transition-colors',
              proofPanelOpen
                ? 'border border-[#00b4d8] bg-[#00b4d8]/10 text-[#00b4d8]'
                : 'bg-[#00b4d8] text-arc-black hover:bg-[#48cae4]',
            ].join(' ')}
            title="Open proof engine panel"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z" />
            </svg>
            Generate Proof
          </button>
        )}
```

Note: `isDemo` is already available — it's destructured from `useStudioMode()` as `isLocalSession` is passed via the `isDemo` prop. The button uses `!isDemo` to only show for backend sessions. The printer icon SVG is from Heroicons (printer outline).

- [ ] **Step 4: Verify the toolbar renders correctly**

Run the dev server and check:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npm run dev
```
Open CMS, verify the toolbar shows "Generate Proof" in cyan between the action buttons. For now it won't do anything (no handler wired yet).

- [ ] **Step 5: Commit**

```bash
git add web/chroma-portal/components/studio/StudioToolbar.tsx
git commit -m "feat(cms): add Generate Proof button to studio toolbar"
```

---

### Task 2: Create ProofEnginePanel — skeleton, telemetry, and settings

**Files:**
- Create: `web/chroma-portal/components/studio/ProofEnginePanel.tsx`

This is the largest task. The panel includes: header, printer telemetry (ink bars, maintenance tank, messages), and all print settings (ICC profile, printer, DPI, roll width, border, crop marks, cut mode).

- [ ] **Step 1: Create the ProofEnginePanel component file**

Create `web/chroma-portal/components/studio/ProofEnginePanel.tsx` with the full component:

```tsx
'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '@arc/shared/lib/api-client';
import type { EfosTransportProfile } from '@arc/shared/lib/types';

/* ── Types ────────────────────────────────────────────────── */

interface IccProfile {
  profile_id: string;
  name: string;
  role: string;
  approval_status: string;
}

interface PrinterTelemetry {
  model: string;
  connected: boolean;
  status: string;
  messages: { severity: string; text: string; timestamp?: string }[];
  inkLevels: { name: string; level: number }[];
  maintenanceTank: { level: number; capacity?: number };
}

type PipelineStage =
  | 'idle'
  | 'rendering'
  | 'creating_job'
  | 'claiming'
  | 'processing'
  | 'complete'
  | 'failed';

interface ProofEnginePanelProps {
  sessionId: string;
  onClose: () => void;
  /** Source image pixel dimensions */
  imageWidth: number;
  imageHeight: number;
  /** Source filename for display */
  imageFilename?: string;
  /** Working space label */
  workingSpace?: string;
}

/* ── Ink color mapping ────────────────────────────────────── */

const INK_COLORS: Record<string, string> = {
  C: '#00b4d8', M: '#e040a0', Y: '#d6d620', K: '#555',
  LC: '#68d0e8', LM: '#e890c0', LK: '#888', LLK: '#aaa',
  PK: '#333', MK: '#444', R: '#e04040', O: '#f77f00',
  G: '#40b040', B: '#4060e0', V: '#8040c0',
};

function inkColor(name: string): string {
  const key = name.replace(/\s+/g, '').toUpperCase();
  return INK_COLORS[key] ?? '#888';
}

/** Infer MK vs PK from ICC profile name */
const MATTE_KEYWORDS = [
  'matte', 'rag', 'fine art', 'canvas', 'watercolor', 'velvet',
  'german etching', 'photo rag', 'william turner', 'torchon',
  'museum etching', 'bamboo',
];

function inferInkMode(profileName: string): 'MK' | 'PK' {
  const lower = profileName.toLowerCase();
  return MATTE_KEYWORDS.some((kw) => lower.includes(kw)) ? 'MK' : 'PK';
}

/* ── Component ────────────────────────────────────────────── */

export function ProofEnginePanel({
  sessionId,
  onClose,
  imageWidth,
  imageHeight,
  imageFilename,
  workingSpace = 'AdobeRGB1998',
}: ProofEnginePanelProps) {
  /* ── Print settings state ─────────────────────────────── */
  const [mediaProfiles, setMediaProfiles] = useState<IccProfile[]>([]);
  const [transportProfiles, setTransportProfiles] = useState<EfosTransportProfile[]>([]);
  const [selectedMediaProfile, setSelectedMediaProfile] = useState('');
  const [selectedTransportProfile, setSelectedTransportProfile] = useState('');
  const [selectedDpi, setSelectedDpi] = useState<300 | 360 | 600>(360);
  const [rollWidthIn, setRollWidthIn] = useState<17 | 24 | 36 | 44>(44);
  const [borderSizeIn, setBorderSizeIn] = useState(0);
  const [borderColor, setBorderColor] = useState<'white' | 'black'>('white');
  const [cropMarks, setCropMarks] = useState(false);
  const [cutMode, setCutMode] = useState<'cut' | 'roll'>('cut');

  /* ── Printer telemetry state ──────────────────────────── */
  const [printerStatus, setPrinterStatus] = useState<PrinterTelemetry | null>(null);
  const mountedRef = useRef(true);

  /* ── Pipeline state ───────────────────────────────────── */
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>('idle');
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [ripJobId, setRipJobId] = useState<string | null>(null);
  const [ripStage, setRipStage] = useState<string | null>(null);
  const [renderId, setRenderId] = useState<string | null>(null);

  /* ── Fetch profiles on mount ──────────────────────────── */
  useEffect(() => {
    mountedRef.current = true;
    // ICC profiles
    api.efosRip
      .listIccProfiles({ role: 'device', approval_status: 'approved' })
      .then((res) => {
        if (!mountedRef.current) return;
        setMediaProfiles(res.profiles ?? []);
      })
      .catch(() => {});

    // Transport profiles
    api.efosRip
      .listTransportProfiles({ status: 'active' })
      .then((res) => {
        if (!mountedRef.current) return;
        const profiles = res.profiles ?? [];
        setTransportProfiles(profiles);
        if (profiles.length === 1) {
          setSelectedTransportProfile(profiles[0].transport_profile_id);
        }
      })
      .catch(() => {});

    return () => { mountedRef.current = false; };
  }, []);

  /* ── Poll printer telemetry every 5s ──────────────────── */
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
        const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch(`${baseUrl}/v1/eagle/config/printers/status`, { headers });
        if (!res.ok || !mountedRef.current) return;
        const json = await res.json();
        const printers = json?.data?.printers ?? json?.printers ?? [];
        if (printers.length > 0) {
          const p = printers[0];
          setPrinterStatus({
            model: p.model ?? 'Unknown Printer',
            connected: !!p.connected,
            status: p.status ?? 'unknown',
            messages: Array.isArray(p.messages)
              ? p.messages.map((m: any) =>
                  typeof m === 'string' ? { severity: 'info', text: m } : m,
                )
              : [],
            inkLevels: Array.isArray(p.inkLevels) ? p.inkLevels : [],
            maintenanceTank: p.maintenanceTank ?? { level: 0 },
          });
        }
      } catch { /* network error — keep last known state */ }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  /* ── Deduplicate transport profiles by printer model ─── */
  const printerModels = Array.from(
    new Map(transportProfiles.map((tp) => [tp.printer_model, tp])).values(),
  );

  /* ── Computed print dimensions ────────────────────────── */
  const printWidthIn = imageWidth / selectedDpi;
  const printHeightIn = imageHeight / selectedDpi;
  const totalWidthIn = printWidthIn + borderSizeIn * 2;
  const totalHeightIn = printHeightIn + borderSizeIn * 2;

  /* ── Roll preview metrics ─────────────────────────────── */
  const fitsNative = totalWidthIn <= rollWidthIn;
  const fitsRotated = totalHeightIn <= rollWidthIn;
  const rotated = !fitsNative && fitsRotated;
  const placedWidth = rotated ? totalHeightIn : totalWidthIn;
  const placedHeight = rotated ? totalWidthIn : totalHeightIn;
  const feedLength = placedHeight;
  const efficiency =
    placedWidth > 0 && feedLength > 0
      ? Math.round(((placedWidth * placedHeight) / (rollWidthIn * feedLength)) * 100)
      : 0;

  /* ── Pipeline orchestration ───────────────────────────── */
  const handleSendToProofer = useCallback(async () => {
    if (pipelineStage !== 'idle' && pipelineStage !== 'complete' && pipelineStage !== 'failed') return;
    setPipelineStage('rendering');
    setPipelineError(null);
    setRipJobId(null);
    setRipStage(null);

    try {
      // Stage 1: Trigger proof render via CMS
      // First, create an edit recipe for the current session state
      const recipe = await api.cms.createEditRecipe(sessionId);
      const committed = await api.cms.commitEditRecipe(recipe.id);

      // Queue proof render with committed recipe
      const renderRes = await api.cms.queueProofRender(sessionId, committed.id);
      const rid = renderRes.render.render_id ?? (renderRes.render as any).id;
      setRenderId(rid);

      // Poll render until complete
      let render = renderRes.render;
      while (render.status !== 'succeeded' && render.status !== 'failed') {
        if (!mountedRef.current) return;
        await new Promise((r) => setTimeout(r, 2000));
        const polled = await api.cms.getRender(rid);
        if (!polled) throw new Error('Render not found');
        render = polled;
      }
      if (render.status === 'failed') {
        throw new Error('Server proof render failed');
      }

      // Stage 2: Create RIP job
      if (!mountedRef.current) return;
      setPipelineStage('creating_job');

      const selectedTp = transportProfiles.find(
        (tp) => tp.transport_profile_id === selectedTransportProfile,
      );
      if (!selectedTp) throw new Error('No printer profile selected');

      const jobRes = await api.efosRip.createJob({
        sourceFilePath: render.output_object_key!,
        dpiX: selectedDpi,
        dpiY: selectedDpi,
        transportProfileId: selectedTp.transport_profile_id,
        engineBuildId: 'chroma-proof-v1.0',
        widthIn: totalWidthIn,
        heightIn: totalHeightIn,
        fitMode: 'fit',
        normalizationIntent: 'relative_colorimetric',
        outputIntent: 'relative_colorimetric',
        mediaIccProfileId: selectedMediaProfile || undefined,
        title: `Proof - ${imageFilename || sessionId}`,
        borderSizeIn,
        borderColor,
        cropMarks,
        rollWidthIn,
        cutMode,
      });

      const job = jobRes.job;
      if (!job) throw new Error('Failed to create RIP job');
      const jobId = job.job_id ?? (job as any).rip_job_id;
      setRipJobId(jobId);

      // Stage 3: Claim + Process
      if (!mountedRef.current) return;
      setPipelineStage('claiming');
      await api.efosRip.claimJob(jobId);

      if (!mountedRef.current) return;
      setPipelineStage('processing');
      await api.efosRip.processJob(jobId, { copies: 1 });

      // Poll RIP status until terminal
      let ripJob = (await api.efosRip.getJob(jobId))?.job;
      const terminalStatuses = new Set(['completed', 'failed', 'canceled']);
      while (ripJob && !terminalStatuses.has(ripJob.status)) {
        if (!mountedRef.current) return;
        setRipStage(ripJob.status);
        await new Promise((r) => setTimeout(r, 1500));
        ripJob = (await api.efosRip.getJob(jobId))?.job ?? null;
      }

      if (!mountedRef.current) return;
      if (ripJob?.status === 'completed') {
        setPipelineStage('complete');
        setRipStage(null);
      } else {
        throw new Error(
          ripJob?.error_message || `RIP job ${ripJob?.status ?? 'lost'}`,
        );
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setPipelineStage('failed');
      setPipelineError(
        err instanceof Error ? err.message : 'Unknown error',
      );
    }
  }, [
    pipelineStage, sessionId, selectedTransportProfile, transportProfiles,
    selectedDpi, selectedMediaProfile, totalWidthIn, totalHeightIn,
    borderSizeIn, borderColor, cropMarks, rollWidthIn, cutMode,
    imageFilename,
  ]);

  const canSubmit =
    selectedTransportProfile !== '' &&
    (pipelineStage === 'idle' || pipelineStage === 'complete' || pipelineStage === 'failed') &&
    printerStatus?.connected !== false;

  /* ── Render ───────────────────────────────────────────── */
  return (
    <div className="flex h-full w-[520px] shrink-0 flex-col border-l border-[#00b4d8] bg-arc-bg-1">
      {/* Header */}
      <div className="flex h-11 items-center justify-between border-b border-arc-border-1 px-4">
        <span className="text-xs font-bold tracking-widest text-[#00b4d8]">
          PROOF ENGINE
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
          title="Close proof panel"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        {/* ── Printer Telemetry ─────────────────────────── */}
        <div className="border-b border-arc-border-1 px-4 py-3">
          {printerStatus ? (
            <>
              <div className="mb-2 flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    printerStatus.connected ? 'bg-emerald-400' : 'bg-red-400'
                  }`}
                />
                <span className="text-xs font-semibold text-arc-text-1">
                  {printerStatus.model}
                </span>
                <span
                  className={`ml-auto text-[10px] font-medium ${
                    printerStatus.connected ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {printerStatus.connected ? 'Connected' : 'Offline'}
                </span>
              </div>

              {/* Ink Levels */}
              {printerStatus.inkLevels.length > 0 && (
                <div className="mb-3">
                  <span className="mb-1.5 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                    Ink Levels
                  </span>
                  <div className="flex gap-1.5">
                    {printerStatus.inkLevels.map((ink) => {
                      const low = ink.level < 20;
                      const warn = ink.level >= 20 && ink.level < 40;
                      return (
                        <div key={ink.name} className="flex flex-1 flex-col items-center">
                          <div className="relative h-10 w-full overflow-hidden rounded-sm bg-arc-bg-3">
                            <div
                              className={`absolute bottom-0 w-full rounded-b-sm transition-all ${
                                low ? 'animate-pulse' : ''
                              }`}
                              style={{
                                height: `${ink.level}%`,
                                backgroundColor: low
                                  ? '#ef4444'
                                  : warn
                                  ? '#f59e0b'
                                  : inkColor(ink.name),
                              }}
                            />
                          </div>
                          <span className="mt-1 text-[8px] text-arc-text-3">
                            {ink.name}
                          </span>
                          <span
                            className={`text-[8px] font-medium ${
                              low ? 'text-red-400' : warn ? 'text-amber-400' : 'text-arc-text-3'
                            }`}
                          >
                            {ink.level}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Maintenance Tank */}
              <div className="mb-2">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                    Maintenance Tank
                  </span>
                  <span
                    className={`text-[9px] font-medium ${
                      printerStatus.maintenanceTank.level > 80
                        ? 'text-red-400'
                        : printerStatus.maintenanceTank.level > 60
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {printerStatus.maintenanceTank.level}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-arc-bg-3">
                  <div
                    className={`h-full rounded-full transition-all ${
                      printerStatus.maintenanceTank.level > 80
                        ? 'bg-red-400 animate-pulse'
                        : printerStatus.maintenanceTank.level > 60
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${printerStatus.maintenanceTank.level}%` }}
                  />
                </div>
              </div>

              {/* Printer Messages */}
              {printerStatus.messages.length > 0 && (
                <div className="mt-2 space-y-1">
                  {printerStatus.messages.slice(0, 3).map((msg, i) => (
                    <div
                      key={i}
                      className={`flex items-start gap-1.5 text-[10px] ${
                        msg.severity === 'error'
                          ? 'text-red-400'
                          : msg.severity === 'warning'
                          ? 'text-amber-400'
                          : 'text-arc-text-3'
                      }`}
                    >
                      <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                      <span>{msg.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2 py-2">
              <div className="h-3 w-3 animate-spin rounded-full border border-arc-text-3/30 border-t-arc-text-3" />
              <span className="text-xs text-arc-text-3">Connecting to printer...</span>
            </div>
          )}
        </div>

        {/* ── Print Settings ────────────────────────────── */}
        <div className="border-b border-arc-border-1 px-4 py-3">
          <span className="mb-3 block text-[9px] font-bold uppercase tracking-widest text-arc-text-3">
            Print Settings
          </span>

          <div className="grid grid-cols-2 gap-x-3 gap-y-3">
            {/* ICC Profile */}
            <div>
              <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                ICC Profile
              </label>
              <select
                value={selectedMediaProfile}
                onChange={(e) => setSelectedMediaProfile(e.target.value)}
                className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-[11px] text-arc-text-2 outline-none focus:border-[#00b4d8]"
              >
                <option value="">None</option>
                {mediaProfiles.map((p) => (
                  <option key={p.profile_id} value={p.profile_id}>
                    {p.name} ({inferInkMode(p.name)})
                  </option>
                ))}
              </select>
            </div>

            {/* Printer */}
            <div>
              <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                Printer
              </label>
              {printerModels.length <= 1 ? (
                <div className="flex items-center gap-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      printerStatus?.connected ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                  />
                  <span className="text-[11px] text-arc-text-2">
                    {printerModels[0]?.printer_model ?? 'No printer'}
                  </span>
                </div>
              ) : (
                <select
                  value={selectedTransportProfile}
                  onChange={(e) => setSelectedTransportProfile(e.target.value)}
                  className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-[11px] text-arc-text-2 outline-none focus:border-[#00b4d8]"
                >
                  <option value="">Select printer...</option>
                  {transportProfiles.map((tp) => (
                    <option key={tp.transport_profile_id} value={tp.transport_profile_id}>
                      {tp.printer_model} — {tp.media_key}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* DPI */}
            <div>
              <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                DPI
              </label>
              <div className="flex gap-1">
                {([300, 360, 600] as const).map((dpi) => (
                  <button
                    key={dpi}
                    type="button"
                    onClick={() => setSelectedDpi(dpi)}
                    className={`flex-1 rounded-[var(--arc-radius-button)] px-1 py-1 text-[10px] font-medium transition-colors ${
                      selectedDpi === dpi
                        ? 'bg-[#00b4d8] text-arc-black'
                        : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
                    }`}
                  >
                    {dpi}
                  </button>
                ))}
              </div>
            </div>

            {/* Roll Width */}
            <div>
              <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                Roll Width
              </label>
              <div className="flex gap-1">
                {([17, 24, 36, 44] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setRollWidthIn(w)}
                    className={`flex-1 rounded-[var(--arc-radius-button)] px-1 py-1 text-[10px] font-medium transition-colors ${
                      rollWidthIn === w
                        ? 'bg-[#00b4d8] text-arc-black'
                        : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
                    }`}
                  >
                    {w}"
                  </button>
                ))}
              </div>
            </div>

            {/* Border Size */}
            <div>
              <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                Border
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={4}
                  step={0.125}
                  value={borderSizeIn}
                  onChange={(e) => setBorderSizeIn(Number(e.target.value))}
                  className="w-16 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1 text-[11px] text-arc-text-2 outline-none focus:border-[#00b4d8]"
                />
                <div className="flex gap-1">
                  {(['white', 'black'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBorderColor(c)}
                      className={`rounded-[var(--arc-radius-button)] px-2 py-1 text-[10px] font-medium transition-colors ${
                        borderColor === c
                          ? c === 'white'
                            ? 'bg-white text-black'
                            : 'bg-arc-black text-white border border-arc-border-1'
                          : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
                      }`}
                    >
                      {c === 'white' ? 'W' : 'B'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Crop Marks */}
            <div>
              <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
                Crop Marks
              </label>
              <div className="flex gap-1">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    onClick={() => setCropMarks(v)}
                    className={`flex-1 rounded-[var(--arc-radius-button)] px-2 py-1 text-[10px] font-medium transition-colors ${
                      cropMarks === v
                        ? 'bg-[#00b4d8] text-arc-black'
                        : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
                    }`}
                  >
                    {v ? 'On' : 'Off'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Cut Mode — full width below grid */}
          <div className="mt-3">
            <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider text-arc-text-3">
              Cut Mode
            </label>
            <div className="flex gap-1.5">
              {([
                { value: 'cut' as const, label: 'Cut Sheet', desc: 'Auto-cut after print' },
                { value: 'roll' as const, label: 'No Cut (Roll)', desc: 'Continue on roll' },
              ]).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCutMode(opt.value)}
                  className={`flex-1 rounded-[var(--arc-radius-button)] px-3 py-2 text-left transition-colors ${
                    cutMode === opt.value
                      ? 'bg-[#00b4d8] text-arc-black'
                      : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1 border border-arc-border-1'
                  }`}
                >
                  <span className="block text-[10px] font-semibold">{opt.label}</span>
                  <span
                    className={`block text-[8px] mt-0.5 ${
                      cutMode === opt.value ? 'text-arc-black/60' : 'text-arc-text-3'
                    }`}
                  >
                    {opt.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Roll Preview ──────────────────────────────── */}
        <div className="border-b border-arc-border-1 px-4 py-3">
          <span className="mb-2 block text-[9px] font-bold uppercase tracking-widest text-arc-text-3">
            Roll Preview
          </span>
          <div className="relative overflow-hidden rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-3 p-3">
            {imageWidth > 0 && imageHeight > 0 ? (
              <div className="flex items-center justify-center" style={{ minHeight: 60 }}>
                {/* Roll visualization — scale to fit panel width */}
                <div
                  className="relative border border-dashed border-[#00b4d8]/50"
                  style={{
                    width: '100%',
                    aspectRatio: `${rollWidthIn} / ${Math.max(feedLength, rollWidthIn * 0.3)}`,
                    maxHeight: 120,
                  }}
                >
                  {/* Image placement */}
                  <div
                    className="absolute border border-[#00b4d8] bg-[#00b4d8]/10 rounded-sm flex items-center justify-center"
                    style={{
                      width: `${(placedWidth / rollWidthIn) * 100}%`,
                      height: `${(placedHeight / Math.max(feedLength, rollWidthIn * 0.3)) * 100}%`,
                      left: 0,
                      top: 0,
                    }}
                  >
                    <span className="text-[8px] text-[#00b4d8] font-medium">
                      {printWidthIn.toFixed(1)} x {printHeightIn.toFixed(1)}"
                      {rotated && ' (R)'}
                    </span>
                  </div>

                  {/* Cut line */}
                  {cutMode === 'cut' && (
                    <div
                      className="absolute left-0 right-0 border-t border-dashed border-red-400/60"
                      style={{
                        top: `${(placedHeight / Math.max(feedLength, rollWidthIn * 0.3)) * 100}%`,
                      }}
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center py-4">
                <span className="text-[10px] text-arc-text-3">No image loaded</span>
              </div>
            )}
          </div>
          {/* Metrics */}
          <div className="mt-1.5 flex items-center justify-between text-[9px] text-arc-text-3">
            <span>
              Roll: {rollWidthIn}" | Feed: {feedLength.toFixed(1)}" | {printWidthIn.toFixed(1)} x{' '}
              {printHeightIn.toFixed(1)}" @ {selectedDpi}dpi
            </span>
            <span className="font-medium text-emerald-400">Eff: {efficiency}%</span>
          </div>
        </div>

        {/* ── Rendering Intent (locked) ─────────────────── */}
        <div className="border-b border-arc-border-1 px-4 py-2">
          <div className="flex items-center gap-2">
            <svg className="h-3 w-3 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
            <span className="text-[10px] text-arc-text-3">
              Rendering Intent: <span className="font-medium text-arc-text-2">Relative Colorimetric</span>
            </span>
          </div>
        </div>
      </div>

      {/* ── Submit Footer ───────────────────────────────── */}
      <div className="shrink-0 border-t border-arc-border-1 px-4 py-3">
        {/* Image info */}
        <div className="mb-2 flex items-center gap-2 text-[10px] text-arc-text-3">
          <span className="font-medium text-arc-text-2">
            {imageFilename || sessionId.slice(0, 12)}
          </span>
          <span>
            {imageWidth}x{imageHeight}px
          </span>
          <span>{workingSpace}</span>
        </div>

        {/* Pipeline progress */}
        {pipelineStage !== 'idle' && pipelineStage !== 'complete' && pipelineStage !== 'failed' && (
          <div className="mb-2 flex items-center gap-2">
            <div className="h-3 w-3 animate-spin rounded-full border border-[#00b4d8]/30 border-t-[#00b4d8]" />
            <span className="text-[10px] font-medium text-[#00b4d8]">
              {pipelineStage === 'rendering' && 'Rendering proof...'}
              {pipelineStage === 'creating_job' && 'Creating print job...'}
              {pipelineStage === 'claiming' && 'Claiming job...'}
              {pipelineStage === 'processing' && `RIP: ${ripStage ?? 'processing'}...`}
            </span>
          </div>
        )}

        {/* Success badge */}
        {pipelineStage === 'complete' && (
          <div className="mb-2 flex items-center gap-2 rounded-[var(--arc-radius-button)] bg-emerald-500/15 px-3 py-1.5">
            <svg className="h-3.5 w-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
            <span className="text-[10px] font-semibold text-emerald-400">
              Proof Sent
            </span>
            {ripJobId && (
              <span className="ml-auto font-mono text-[9px] text-arc-text-3">
                {ripJobId.slice(0, 8)}
              </span>
            )}
          </div>
        )}

        {/* Error badge */}
        {pipelineStage === 'failed' && (
          <div className="mb-2 rounded-[var(--arc-radius-button)] bg-red-500/15 px-3 py-1.5">
            <div className="flex items-center gap-2">
              <svg className="h-3.5 w-3.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
              <span className="text-[10px] font-semibold text-red-400">Failed</span>
            </div>
            {pipelineError && (
              <p className="mt-1 text-[9px] text-red-400/80">{pipelineError}</p>
            )}
          </div>
        )}

        {/* Submit button */}
        <button
          type="button"
          onClick={handleSendToProofer}
          disabled={!canSubmit}
          className="w-full rounded-[var(--arc-radius-button)] bg-[#00b4d8] py-2.5 text-xs font-bold text-arc-black transition-colors hover:bg-[#48cae4] disabled:opacity-40"
        >
          {pipelineStage === 'failed' ? 'Retry' : 'Send to Proofer'}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify the component compiles**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project tsconfig.json 2>&1 | head -20
```

Fix any type errors. Common issues: `EfosTransportProfile` import path, `CmsRender` field names (`render_id` vs `id`).

- [ ] **Step 3: Commit**

```bash
git add web/chroma-portal/components/studio/ProofEnginePanel.tsx
git commit -m "feat(cms): create ProofEnginePanel with telemetry, settings, and pipeline"
```

---

### Task 3: Wire ProofEnginePanel into StudioShell

**Files:**
- Modify: `web/chroma-portal/components/studio/StudioShell.tsx`

- [ ] **Step 1: Add import for ProofEnginePanel**

At the top of `StudioShell.tsx`, add this import alongside the other component imports (around line 23):

```typescript
import { ProofEnginePanel } from './ProofEnginePanel';
```

- [ ] **Step 2: Add proof panel state**

Find the existing panel state declarations (around line 338 where `showNlBar` is declared). Add below it:

```typescript
const [showProofPanel, setShowProofPanel] = useState(false);
```

- [ ] **Step 3: Pass proof panel props to StudioToolbar**

Find where `<StudioToolbar` is rendered (around line 2640). Add these props:

```typescript
        onGenerateProof={isLocalSession ? undefined : () => setShowProofPanel((v) => !v)}
        proofPanelOpen={showProofPanel}
```

This passes `undefined` for local sessions (button won't render due to the `onGenerateProof &&` guard in the toolbar), and a toggle function for backend sessions.

- [ ] **Step 4: Modify the layout to show ProofEnginePanel on the right**

Find the main layout structure. The current structure is:

```tsx
<div className="flex flex-1 overflow-hidden">
  {/* Left sidebar */}
  <aside className="w-[300px] shrink-0 overflow-y-auto border-r border-arc-border-1 bg-arc-bg-1">
    {/* ScopesDock, EditSidebar, LayerPanel, History */}
  </aside>

  {/* Right content: tool palette + canvas */}
  <div className="flex flex-1 flex-col overflow-hidden">
    {/* NL bar, ToolPalette, CanvasArea */}
  </div>
</div>
```

**Modify the left sidebar** — hide it when proof panel is open:

Change the `<aside>` opening tag from:
```tsx
<aside className="w-[300px] shrink-0 overflow-y-auto border-r border-arc-border-1 bg-arc-bg-1">
```
to:
```tsx
<aside className={`w-[300px] shrink-0 overflow-y-auto border-r border-arc-border-1 bg-arc-bg-1 ${showProofPanel ? 'hidden' : ''}`}>
```

**Add ProofEnginePanel** at the end of the flex container, AFTER the canvas/tool area `<div>`:

```tsx
        {/* Proof Engine Panel — right side */}
        {showProofPanel && (
          <ProofEnginePanel
            sessionId={sessionId}
            onClose={() => setShowProofPanel(false)}
            imageWidth={engineRef.current?.sourceWidth ?? 0}
            imageHeight={engineRef.current?.sourceHeight ?? 0}
            imageFilename={localImageName ?? undefined}
            workingSpace={editGraph.working_space}
          />
        )}
```

Place this just before the closing `</div>` of the `flex flex-1 overflow-hidden` container.

- [ ] **Step 5: Verify the integration works**

Run the dev server:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npm run dev
```

Test:
1. Open CMS with a backend session
2. Verify "Generate Proof" button appears in cyan in the toolbar
3. Click it — proof panel should slide in from the right, left sidebar hides
4. Verify printer telemetry loads (or shows "Connecting..." spinner if no printer)
5. Verify ICC profiles and transport profiles populate dropdowns
6. Verify settings toggles work (DPI, roll width, border, crop marks, cut mode)
7. Verify roll preview updates when settings change
8. Click X to close — panel disappears, left sidebar returns
9. Open CMS in demo/local mode — "Generate Proof" button should NOT appear

- [ ] **Step 6: Commit**

```bash
git add web/chroma-portal/components/studio/StudioShell.tsx
git commit -m "feat(cms): wire ProofEnginePanel into StudioShell layout"
```

---

## Chunk 2: Polish and Edge Cases

### Task 4: Keyboard shortcut and panel behavior polish

**Files:**
- Modify: `web/chroma-portal/components/studio/StudioShell.tsx`

- [ ] **Step 1: Add keyboard shortcut to toggle proof panel**

Find the existing keyboard shortcut effects in StudioShell (near where the NL bar shortcut is defined). Add a similar effect:

```typescript
  // Proof panel keyboard shortcut (Cmd+Shift+P)
  useEffect(() => {
    if (isLocalSession) return; // no proof panel for local sessions
    const handleProofKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'p') {
        e.preventDefault();
        setShowProofPanel((v) => !v);
      }
    };
    window.addEventListener('keydown', handleProofKey);
    return () => window.removeEventListener('keydown', handleProofKey);
  }, [isLocalSession]);
```

Using `Cmd+Shift+P` to avoid conflicting with browser's `Cmd+P` (print dialog).

- [ ] **Step 2: Close proof panel on tab switch**

In StudioShell, when the session/tab changes, the component remounts (via `key={activeTabId}` in PersistentStudio). Since `showProofPanel` defaults to `false`, this is already handled automatically. No code needed — just verify.

- [ ] **Step 3: Commit**

```bash
git add web/chroma-portal/components/studio/StudioShell.tsx
git commit -m "feat(cms): add Cmd+Shift+P shortcut for proof panel"
```

---

### Task 5: Update toolbar title for proof shortcut

**Files:**
- Modify: `web/chroma-portal/components/studio/StudioToolbar.tsx`

- [ ] **Step 1: Add keyboard hint to Generate Proof button title**

In `StudioToolbar.tsx`, find the "Generate Proof" button added in Task 1. Update the `title` attribute:

```tsx
            title="Open proof engine panel (Cmd+Shift+P)"
```

- [ ] **Step 2: Commit**

```bash
git add web/chroma-portal/components/studio/StudioToolbar.tsx
git commit -m "fix(cms): add keyboard shortcut hint to Generate Proof tooltip"
```
