# CMS Proof Engine Panel — Design Spec

## Goal

Integrate the EFOS RIP engine directly into Chroma Master Studio as a slide-out sidebar panel, enabling technicians to send the current image to a proofing printer during artist capture sessions without leaving the editor.

## Architecture

A ~520px wide slide-out panel on the right side of the studio, replacing the EditSidebar when open. The panel chains the existing CMS server render pipeline with the EFOS RIP job pipeline — no new backend routes required. Only available for backend CMS sessions (disabled for local/demo tabs). The existing "Commit for Proof" toolbar button is unaffected — it serves a separate validation purpose.

Eagle Fulfillment Portal remains completely untouched.

## Theme

Chroma cyan accent (#00b4d8) throughout the panel — matching the Chroma portal identity. Cyan left border, cyan header text, cyan toggle/button highlights. Dark ARC background system (arc-bg-1, arc-bg-2, arc-bg-3) for the panel body.

---

## New Files

### `web/chroma-portal/components/studio/ProofEnginePanel.tsx`

The main panel component (~500-600 lines). Single-image proof workflow with full printer telemetry.

**UI Sections (top to bottom):**

1. **Header bar** — "PROOF ENGINE" in cyan (#00b4d8), close (X) button on the right. Cyan left border on the entire panel.

2. **Printer Telemetry** (polled every 5s from `/v1/eagle/config/printers/status`):
   - Connection status dot (green/red) + printer model name + "Connected"/"Offline" label
   - Ink level bars — vertical bars per channel (C, M, Y, K, LC, LM, etc.), percentage labels below each bar, color-coded: red pulsing <20%, amber 20-40%, normal otherwise
   - Maintenance tank — horizontal progress bar with percentage, color: emerald normal, amber >60%, red pulsing >80%
   - Printer messages — severity-coded list (error=red, warning=amber, info=gray) with timestamps

3. **Print Settings** (two-column CSS grid):
   - **ICC Profile** — dropdown, fetched from `api.efosRip.listIccProfiles({ role: 'device', approval_status: 'approved' })`. Shows MK/PK ink mode badge inferred from profile name (matte keywords → MK, otherwise → PK).
   - **Printer** — dropdown or read-only if single printer. Fetched from `api.efosRip.listTransportProfiles({ status: 'active' })`, deduplicated by printer model. Shows connection status dot.
   - **DPI** — toggle buttons: 300 (Light), 360 (Normal, default), 600 (Heavy)
   - **Roll Width** — toggle buttons: 17", 24", 36", 44" (default)
   - **Border Size** — number input, 0-4 inches, step 0.125"
   - **Border Color** — toggle: White (default) / Black
   - **Crop Marks** — toggle: On / Off
   - **Cut Mode** — full-width toggle below grid: "Cut Sheet" (default, auto-cut after print) / "No Cut (Roll)"

4. **Roll Preview:**
   - Visual representation of the single image placed on the roll (bordered rectangle showing image dimensions relative to roll width)
   - Metrics line below: roll width, feed length, efficiency percentage

5. **Image Info** (read-only, from current CMS session):
   - Filename, pixel dimensions (w x h px), embedded ICC profile name, working space

6. **Submit Footer** (sticky bottom):
   - Image metadata summary line (filename, dimensions, color space)
   - "Send to Proofer" button — full width, cyan background (#00b4d8), black text, font-weight 700. Disabled when: no printer selected, no ICC profile selected, job in progress, or session has no image.
   - Progress indicator when pipeline is running (spinner + stage label)
   - Status badge when complete: green "Proof Sent" with job ID, or red with error message + "Retry" button

---

## Modified Files

### `web/chroma-portal/components/studio/StudioToolbar.tsx`

- Add "Generate Proof" button in the right action group, positioned between "Create Derivative" and "Transfer Assets"
- Cyan styling: `bg-[#00b4d8] text-arc-black hover:bg-[#48cae4]`
- New props: `onGenerateProof: () => void`, `proofPanelOpen: boolean`
- Button shows active state (cyan border + dim background) when panel is open
- Disabled when `isLocalSession` (local/demo tabs) — tooltip explains "Requires backend session"

### `web/chroma-portal/components/studio/StudioShell.tsx`

- Add `proofPanelOpen` boolean state (default false)
- Toggle handler: `handleToggleProofPanel` — flips state
- When `proofPanelOpen === true`: hide EditSidebar, render ProofEnginePanel in its place
- Pass to ProofEnginePanel: `sessionId`, `editGraph`, current `toActiveGraph()` output, `onClose` callback
- Pass to StudioToolbar: `onGenerateProof={handleToggleProofPanel}`, `proofPanelOpen`

### `web/shared/lib/api-client.ts`

- Verify that `api.efosRip.listIccProfiles`, `api.efosRip.listTransportProfiles`, `api.efosRip.createJob`, `api.efosRip.claimJob`, `api.efosRip.processJob` are available
- Verify that `api.cms.submitRender` or equivalent render trigger exists
- Add any missing method stubs if needed (the Eagle portal already uses these, so they likely exist)

---

## Pipeline Orchestration

When the technician clicks "Send to Proofer":

### Stage 1 — Server Render
- Submit current edit graph via `api.cms.submitRender(sessionId, { kind: 'proof' })` (or equivalent endpoint that triggers a proof render)
- Poll render status until `succeeded` or `failed`
- Panel progress: "Rendering proof..." with spinner

### Stage 2 — RIP Job Creation
- Call `api.efosRip.createJob()` with:
  - `sourceFilePath`: the render's `output_object_key`
  - `dpiX` / `dpiY`: selected DPI value
  - `transportProfileId`: selected printer transport profile ID
  - `mediaIccProfileId`: selected ICC profile ID
  - `widthIn` / `heightIn`: computed from source pixel dimensions at selected DPI
  - `fitMode: 'fit'`
  - `normalizationIntent: 'relative_colorimetric'`
  - `outputIntent: 'relative_colorimetric'`
  - `borderSizeIn`, `borderColor`, `cropMarks`, `rollWidthIn`, `cutMode`: from panel settings
  - `title`: `"Proof - {filename or sessionId}"`
  - `engineBuildId: 'chroma-proof-v1.0'`
- Panel progress: "Creating print job..."

### Stage 3 — RIP Processing
- `api.efosRip.claimJob(jobId)`
- `api.efosRip.processJob(jobId, { copies: 1 })`
- Poll job status through state machine: decoding → geometry → color → screening → packing → spooling → completed
- Panel progress: shows current RIP stage name with spinner

### Stage 4 — Complete
- **Success:** Green badge "Proof Sent" with job ID. Panel stays open.
- **Failure:** Red badge with error message from the failed stage. "Retry" button.
- Retry logic: if render succeeded, skip to Stage 2 on retry. If RIP job was created, skip to Stage 3.

### Error Handling
- Each stage can fail independently
- Panel displays which stage failed and the error reason
- Network errors: "Connection lost — check network" with retry
- Render failure: shows CMS render error message
- RIP failure: shows EFOS error code + message

---

## State Model

```typescript
interface ProofPanelState {
  // Settings
  selectedMediaProfile: string;
  selectedTransportProfile: string;
  selectedDpi: 300 | 360 | 600;
  rollWidthIn: 17 | 24 | 36 | 44;
  borderSizeIn: number;
  borderColor: 'white' | 'black';
  cropMarks: boolean;
  cutMode: 'cut' | 'roll';

  // Printer telemetry
  printerStatus: {
    model: string;
    connected: boolean;
    status: 'idle' | 'printing' | 'error' | 'maintenance';
    inkLevels: { channel: string; percent: number; color: string }[];
    maintenanceTank: { percent: number };
    messages: { severity: string; text: string; timestamp: string }[];
  } | null;

  // Pipeline progress
  pipelineStage: 'idle' | 'rendering' | 'creating_job' | 'processing' | 'complete' | 'failed';
  pipelineError: string | null;
  ripJobId: string | null;
  ripStage: string | null; // current RIP sub-stage (decoding, geometry, etc.)
  renderId: string | null; // CMS render ID for retry logic

  // Fetched data
  mediaProfiles: IccProfile[];
  transportProfiles: TransportProfile[];
}
```

---

## Interaction with Existing Features

- **EditSidebar:** Hidden when proof panel is open. Restored when panel closes.
- **Commit for Proof (toolbar button):** Unchanged. Independent workflow for server render validation without printing.
- **Tool Palette:** Remains visible (left side). Technician can still use tools while proof panel is open.
- **Canvas Area:** Still visible and interactive, just narrower (~520px less width).
- **Tab switching:** Closing the proof panel before switching tabs is not enforced, but the panel state resets on tab switch (panel is per-session, not global).
- **Eagle Fulfillment Portal:** Zero changes. Completely separate codebase path.

---

## API Endpoints Used (all existing)

| Endpoint | Method | Purpose |
|---|---|---|
| `/v1/eagle/config/printers/status` | GET | Printer telemetry (5s poll) |
| `/v1/efos/rip/icc-profiles` | GET | List ICC profiles for dropdown |
| `/v1/efos/rip/transport-profiles` | GET | List printer transport profiles |
| `/v1/cms/sessions/:id/renders` | POST | Trigger proof render |
| `/v1/cms/sessions/:id/renders/:rid` | GET | Poll render status |
| `/v1/efos/rip/jobs` | POST | Create RIP job |
| `/v1/efos/rip/jobs/:id/claim` | POST | Claim job |
| `/v1/efos/rip/jobs/:id/process` | POST | Run RIP pipeline |
| `/v1/efos/rip/jobs/:id` | GET | Poll job status |
