# Unified Production Monitor — Design Spec

**Date:** 2026-03-14
**Scope:** Replace the existing print production monitor with a unified pipeline view for all technologies (aqueous, solvent, sublimation) with job detail drawer and contextual actions
**Status:** Draft
**Series:** Sublimation RIP (Phase 4 of 5)

---

## Overview

Replace the existing `/print` production monitor page in the Eagle Production portal with a unified pipeline view showing jobs from ALL print technologies (aqueous, solvent, sublimation) flowing through state-based columns. Click any job to open a detail drawer with full production timeline, job specs, sensor data, event log, and contextual action buttons. The monitor becomes the single command center for production.

**Key features:**
- Horizontal pipeline columns representing production states
- Jobs color-coded by technology (aqueous=blue, solvent=green, sublimation=orange)
- 10-second polling with animated state transitions
- Slide-in detail drawer (~40% width) with full job control
- Contextual actions per state (cancel, retry, pass/fail QC, reprint, etc.)

---

## Pipeline Columns

Horizontal flow, left to right:

| Column | Technologies | Description |
|--------|-------------|-------------|
| Queued | All | Jobs waiting to start |
| Printing | Aqueous/Solvent | Standard print in progress |
| Transfer Printing | Sublimation | Printing to transfer paper |
| Heat Press | Sublimation | Transfer being pressed to substrate |
| Cooling | Sublimation | Post-press cooling period |
| QC / Inspection | All | Quality check pending |
| Authentication | Sublimation | EPCV watermark verification |
| Complete | All | Finished jobs (last 24h, capped at 50) |
| Failed | All | Failed jobs needing attention |

Aqueous/solvent jobs flow: Queued → Printing → QC → Complete (skip sublimation-specific columns).
Sublimation jobs flow: Queued → Transfer Printing → Heat Press → Cooling → Inspection → Authentication → Complete.
Columns with no jobs still render (empty state) to maintain consistent layout.

---

## Job Cards

Each job in a pipeline column renders as a compact card:

- **Job ID** (first 8 chars) + **title** (truncated to 24 chars)
- **Technology badge:** color-coded pill
  - Aqueous: `bg-blue-500/10 text-blue-400 border-blue-500/20`
  - Solvent: `bg-emerald-500/10 text-emerald-400 border-emerald-500/20`
  - Sublimation: `bg-[#f77f00]/10 text-[#f77f00] border-[#f77f00]/20`
- **Product type:** e.g., "ChromaLuxe Gloss White", "20oz Tumbler", "T-Shirt M", "24×36 Lustre"
- **Time in current state:** live counter "2m 34s" (computed from `state_changed_at`)
- **Printer name** (truncated)
- Click → opens detail drawer

Card styling: `rounded-lg border border-arc-border-1 bg-arc-bg-1 p-3 cursor-pointer hover:border-arc-gold-border transition-all`

---

## Top Bar

- **Technology filter pills:** All / Aqueous / Solvent / Sublimation — toggle buttons, multiple can be active. Default: All.
- **Status summary:** "12 queued · 3 printing · 2 pressing · 1 cooling · 45 complete today"
- **Search:** input field for job ID or title (client-side filter)
- **Refresh indicator:** "Updated 3s ago" text + manual refresh button
- **Auto-refresh:** 10-second polling interval

---

## State Transition Animations

On each 10-second poll:
1. Diff previous job list against new list
2. For each job whose state changed:
   - Animate the card sliding horizontally from the old column to the new column (CSS `transition: transform 0.6s ease-in-out`)
   - New state card appears with a brief highlight glow
3. For jobs that moved to Failed:
   - Card gets a red flash animation before appearing in the Failed column
4. For newly created jobs:
   - Card fades in to the Queued column

Implementation: each job card has a `key={job_id}` and `style={{ transform: translateX(columnOffset) }}`. When the column changes, React re-renders with the new offset and the CSS transition handles the animation.

---

## Job Detail Drawer

Slides in from the right, ~40% screen width. Pipeline view remains visible on the left (dims to 60% opacity).

### Section 1: Header

- Job ID (full) + title
- Technology badge (large)
- Product type + material
- Current state: large color-coded badge
  - queued: gray
  - printing/transfer_printing: blue
  - heat_press: orange
  - cooling: cyan
  - inspection: yellow
  - authentication: purple
  - complete: green
  - failed: red
- Close button (X)

### Section 2: Production Timeline

Vertical timeline showing every state the job has passed through:

```
● Queued                    14:32:05   —
● Transfer Printing         14:32:18   13s
● Heat Press                14:33:42   1m 24s
◉ Cooling (current)         14:34:52   1m 10s  [pulsing]
○ Inspection                —          —        [gray, future]
○ Authentication            —          —        [gray, future]
○ Complete                  —          —        [gray, future]
```

- Past states: filled circle + timestamp + duration
- Current state: pulsing filled circle + elapsed timer (live)
- Future states: empty circle + dashes
- For aqueous/solvent: shows only their applicable states

### Section 3: Job Details

Two-column grid:

| Field | Value |
|-------|-------|
| Source File | artwork_final.tif |
| Dimensions | 7200 × 5400 px |
| DPI | 360 |
| Material | ChromaLuxe Gloss White |
| Print Size | 16 × 20" |
| Printer | Epson F9470 |
| Mirror | ON |
| STCC | Active (ΔR+0.3 ΔG-0.1 ΔB+0.2) |
| Ink Limit | 330% total |
| Press | 400°F / 60s / medium |
| Quantity | 3 |

Sublimation-only fields (mirror, STCC, press) hidden for aqueous/solvent jobs.

### Section 4: Sensor Data (Sublimation)

For sublimation jobs, if sensor data is available:
- Press temp actual vs target (bar comparison)
- Press time actual vs target
- ΔE measured (with pass/fail indicator against threshold 2.0)

For Phase 4: shows placeholder text "Sensor data available when FSMA hardware is connected" with a muted icon. Will be wired to real sensor data when FSMA Phase 3+ hardware integration is complete.

### Section 5: Action Buttons

Contextual by current state:

| State | Actions |
|-------|---------|
| Queued | Cancel, Prioritize (bump to top of queue), Reassign Printer |
| Printing / Transfer Printing | Cancel |
| Heat Press | — (automated) |
| Cooling | Skip Cooling (emergency override with confirmation dialog) |
| Inspection | Pass (advance to auth/complete), Fail (move to failed with reason input) |
| Authentication | — (automated) |
| Complete | Reprint (creates new job with identical config) |
| Failed | Retry (requeue with retry_count increment), Cancel, View Error |

Action buttons styled: primary actions in orange `#f77f00`, destructive actions (cancel) in red, secondary actions in gray border.

Confirmation dialog for destructive actions (cancel, skip cooling): "Are you sure? This cannot be undone."

### Section 6: Event Log

Scrollable list of production events:
- Timestamp + event type + details
- Color-coded: info=`text-arc-text-3`, warning=`text-[#f77f00]`, error=`text-red-400`, success=`text-emerald-400`
- Most recent at top
- Loaded from manufacturing event log for the job

---

## Backend API

### New Route File: `src/routes/eagleProduction.ts`

Unified production API for all technologies.

#### `GET /v1/eagle/production/jobs`

Query params:
- `technology`: `aqueous` | `solvent` | `sublimation` (optional, repeatable for multiple)
- `status`: filter by production state (optional)
- `search`: job ID or title substring (optional)
- `limit`: default 200
- `offset`: default 0

Joins `efos_print_jobs` with `efos_sublimation_jobs` (LEFT JOIN — null for non-sublimation). Returns unified job list with technology field derived from presence of sublimation record.

Response:
```json
{
  "ok": true,
  "jobs": [
    {
      "job_id": "...",
      "title": "artwork_final.tif",
      "technology": "sublimation",
      "status": "heat_press",
      "product_type": "ChromaLuxe Gloss White",
      "printer": "Epson F9470",
      "created_at": "...",
      "state_changed_at": "...",
      "sublimation": {
        "sublimation_job_id": "...",
        "material_id": "...",
        "press_profile_id": "...",
        "mirror_applied": true,
        "thermal_compensation_applied": true,
        "production_state": "heat_press"
      }
    }
  ],
  "total": 156
}
```

#### `GET /v1/eagle/production/jobs/:id`

Full job detail with:
- All job fields
- Production timeline (state history with timestamps)
- Sublimation-specific fields if applicable
- Manufacturing events (last 50)

#### `POST /v1/eagle/production/jobs/:id/advance`

Body: `{ nextState: string, reason?: string }`
- Validates state transition via `SublimationPipelineService.advanceProductionState()` for sublimation jobs
- For aqueous/solvent: updates `efos_print_jobs.status` with simpler validation
- Logs event to manufacturing event logger

#### `POST /v1/eagle/production/jobs/:id/retry`

- Only valid for failed jobs
- Resets state to `queued`, increments `retry_count`
- Logs retry event

#### `POST /v1/eagle/production/jobs/:id/cancel`

- Valid for any non-complete state
- Sets state to `cancelled` (or `failed` with reason "Operator cancelled")
- Logs cancellation event

#### `POST /v1/eagle/production/jobs/:id/reprint`

- Only valid for completed jobs
- Creates a new job with identical configuration
- Returns new job ID

---

## Polling Hook: `useProductionJobs`

```typescript
interface UseProductionJobsResult {
  jobs: ProductionJob[];
  summary: { queued: number; printing: number; pressing: number; cooling: number; inspection: number; complete: number; failed: number };
  isLoading: boolean;
  lastUpdated: Date | null;
  refresh: () => void;
  transitions: Map<string, { fromState: string; toState: string }>; // for animation
}
```

- Polls `GET /v1/eagle/production/jobs` every 10 seconds
- On each poll, diffs previous job states against new states
- Populates `transitions` map with jobs that changed state (consumed by PipelineView for animation)
- Clears transitions after animation completes (600ms)

---

## Files

### New Files (6)

| File | Purpose |
|------|---------|
| `src/routes/eagleProduction.ts` | Unified production API (list, detail, advance, retry, cancel, reprint) |
| `web/eagle-portal/components/production/PipelineView.tsx` | Horizontal state columns with job cards + animation |
| `web/eagle-portal/components/production/JobCard.tsx` | Individual job card (tech badge, product, timer) |
| `web/eagle-portal/components/production/JobDrawer.tsx` | Slide-in detail drawer with all 6 sections |
| `web/eagle-portal/components/production/ProductionTimeline.tsx` | Vertical state timeline with past/current/future states |
| `web/eagle-portal/hooks/useProductionJobs.ts` | Polling hook with state diff + animation transitions |

### Modified Files (3)

| File | Change |
|------|--------|
| `web/eagle-portal/app/print/page.tsx` | Replace existing production monitor with unified PipelineView |
| `web/eagle-portal/components/EagleNav.tsx` | Rename "Production Monitor" to "Production Monitor" (keep same, or update label) |
| `src/server.ts` | Register eagleProduction routes |

---

## What We're NOT Building

- No SSE real-time updates (polling only — can add later)
- No drag-and-drop job reordering
- No printer utilization charts or analytics
- No batch actions (select multiple jobs)
- No print queue priority management beyond single-job prioritize
- No live sensor data (placeholder until FSMA hardware integration)
- No job scheduling / time slot reservation
- No cost tracking per job

---

## Testing Strategy

**Backend:**
- Unit test: `GET /production/jobs` returns jobs from all technologies
- Unit test: technology filter returns only matching jobs
- Unit test: `POST /advance` validates state transitions
- Unit test: `POST /retry` only works on failed jobs
- Unit test: `POST /cancel` logs cancellation event
- Unit test: `POST /reprint` creates new job with same config

**Frontend:**
- Pipeline columns render with correct headers
- Job cards display in correct columns based on state
- Technology filter pills filter the visible jobs
- Clicking a job card opens the detail drawer
- Production timeline shows correct state progression
- Action buttons are contextual to current state
- State transition animation plays when jobs change state between polls
