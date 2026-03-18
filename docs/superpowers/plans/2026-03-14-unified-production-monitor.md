# Unified Production Monitor — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the existing print production monitor with a unified pipeline view showing all technologies (aqueous, solvent, sublimation) with state-based columns, animated transitions, and a full job detail drawer with contextual actions.

**Architecture:** New `eagleProduction.ts` route file serves unified job list (joins print + sublimation tables) with advance/retry/cancel/reprint actions. Frontend replaces `/print/page.tsx` with a component-based architecture: PipelineView (columns), JobCard (individual cards), JobDrawer (detail panel), ProductionTimeline (state history). A polling hook diffs state changes for animation.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite

**Spec:** `docs/superpowers/specs/2026-03-14-unified-production-monitor-design.md`

---

### Task 1: Create unified production API routes

**Files:**
- Create: `src/routes/eagleProduction.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Create the route file**

Create `src/routes/eagleProduction.ts` with these endpoints:

**`GET /eagle/production/jobs`** — unified job list

Query params: `technology` (optional, repeatable), `status` (optional), `search` (optional), `limit` (default 200), `offset` (default 0).

SQL joins `efos_print_jobs pj` LEFT JOIN `efos_sublimation_jobs sj ON sj.print_job_id = pj.job_id`. Derives `technology` field: if `sj.sublimation_job_id` exists → 'sublimation', else check job config for solvent/aqueous (default 'aqueous').

Returns: `{ ok: true, jobs: [...], total: number }` where each job has `job_id, title, technology, status, product_type, printer, created_at, state_changed_at, sublimation: { ... } | null`.

**`GET /eagle/production/jobs/:id`** — full detail

Same join + additionally fetches:
- State history from `efos_sublimation_jobs` state timestamps (or from manufacturing event log)
- Manufacturing events (last 50) from production event tables
- Full job spec fields (source file, dimensions, DPI, material, etc.)

**`POST /eagle/production/jobs/:id/advance`** — advance state

Body: `{ nextState: string, reason?: string }`. For sublimation jobs, calls pipeline service to validate transition. For print jobs, updates status directly. Logs event.

**`POST /eagle/production/jobs/:id/retry`** — retry failed job

Only for failed jobs. Resets state to queued. Logs retry event.

**`POST /eagle/production/jobs/:id/cancel`** — cancel job

Sets state to failed with reason "Operator cancelled". Logs event.

**`POST /eagle/production/jobs/:id/reprint`** — create new job from existing

Reads original job config, creates a new job with identical settings. Returns new job ID.

Register in `src/server.ts`:
```typescript
import eagleProductionRoutes from './routes/eagleProduction.js';
app.register(eagleProductionRoutes, { prefix: '/v1' });
```

- [ ] **Step 2: Commit**

```bash
git add src/routes/eagleProduction.ts src/server.ts
git commit -m "feat(eagle): unified production API — list, detail, advance, retry, cancel, reprint"
```

---

### Task 2: Add production API to client

**Files:**
- Modify: `web/shared/lib/api-client.ts`

- [ ] **Step 1: Add eagleProduction namespace**

```typescript
  eagleProduction: {
    listJobs: async (params?: { technology?: string[]; status?: string; search?: string; limit?: number; offset?: number }): Promise<any> => {
      const qs = new URLSearchParams();
      if (params?.technology) params.technology.forEach(t => qs.append('technology', t));
      if (params?.status) qs.set('status', params.status);
      if (params?.search) qs.set('search', params.search);
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.offset) qs.set('offset', String(params.offset));
      const q = qs.toString();
      return request(`/eagle/production/jobs${q ? `?${q}` : ''}`, { unwrapData: false });
    },
    getJob: async (jobId: string): Promise<any> => {
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}`, { unwrapData: false });
    },
    advanceJob: async (jobId: string, nextState: string, reason?: string): Promise<any> => {
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/advance`, { method: 'POST', body: { nextState, reason }, unwrapData: false });
    },
    retryJob: async (jobId: string): Promise<any> => {
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST', unwrapData: false });
    },
    cancelJob: async (jobId: string): Promise<any> => {
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST', unwrapData: false });
    },
    reprintJob: async (jobId: string): Promise<any> => {
      return request(`/eagle/production/jobs/${encodeURIComponent(jobId)}/reprint`, { method: 'POST', unwrapData: false });
    },
  },
```

- [ ] **Step 2: Commit**

```bash
git add web/shared/lib/api-client.ts
git commit -m "feat(shared): add eagleProduction API client namespace"
```

---

### Task 3: Create useProductionJobs polling hook

**Files:**
- Create: `web/eagle-portal/hooks/useProductionJobs.ts`

- [ ] **Step 1: Create the hook**

```typescript
'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '@arc/shared/lib/api-client';

export interface ProductionJob {
  job_id: string;
  title: string;
  technology: 'aqueous' | 'solvent' | 'sublimation';
  status: string;
  product_type: string;
  printer: string;
  created_at: string;
  state_changed_at: string;
  sublimation: any | null;
}

export interface StateTransition {
  fromState: string;
  toState: string;
}

export interface UseProductionJobsResult {
  jobs: ProductionJob[];
  summary: Record<string, number>;
  isLoading: boolean;
  lastUpdated: Date | null;
  refresh: () => void;
  transitions: Map<string, StateTransition>;
  technologyFilter: string[];
  setTechnologyFilter: (f: string[]) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}
```

The hook:
- Polls `api.eagleProduction.listJobs()` every 10 seconds
- Maintains previous job states in a ref
- On each poll, diffs previous vs new to detect state changes
- Populates `transitions` Map (jobId → { fromState, toState })
- Clears transitions after 700ms (animation duration)
- Computes `summary` counts by grouping jobs by status
- Supports `technologyFilter` and `searchQuery` state

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/hooks/useProductionJobs.ts
git commit -m "feat(eagle): useProductionJobs polling hook with state diff animation"
```

---

### Task 4: Create JobCard component

**Files:**
- Create: `web/eagle-portal/components/production/JobCard.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface JobCardProps {
  job: ProductionJob;
  isTransitioning: boolean;
  onClick: () => void;
}
```

Renders:
- Job ID (first 8 chars) + title (truncated 24)
- Technology badge (blue/green/orange pill)
- Product type text
- Time in current state (live counter computed from `state_changed_at`)
- Printer name
- Click handler
- If `isTransitioning`: add `animate-pulse` + `ring-2 ring-[#f77f00]` highlight

The time counter: compute `Date.now() - new Date(state_changed_at).getTime()`, format as "Xs" / "Xm Xs" / "Xh Xm". Update every second via a local `useState` + `setInterval`.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/production/JobCard.tsx
git commit -m "feat(eagle): JobCard component with technology badge and live timer"
```

---

### Task 5: Create ProductionTimeline component

**Files:**
- Create: `web/eagle-portal/components/production/ProductionTimeline.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface TimelineEntry {
  state: string;
  timestamp: string | null;
  duration: string | null;
  isCurrent: boolean;
  isFuture: boolean;
}

interface ProductionTimelineProps {
  entries: TimelineEntry[];
}
```

Renders a vertical timeline:
- Past states: filled circle (green) + state name + timestamp + duration
- Current state: pulsing circle (orange `animate-pulse`) + state name + "elapsed Xm Xs" live counter
- Future states: empty circle (gray) + state name + dashes

Styling: vertical line connecting dots via `border-l-2 border-arc-border-1`, dots positioned with `absolute -left-[9px]`.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/production/ProductionTimeline.tsx
git commit -m "feat(eagle): ProductionTimeline component with past/current/future states"
```

---

### Task 6: Create JobDrawer component

**Files:**
- Create: `web/eagle-portal/components/production/JobDrawer.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface JobDrawerProps {
  jobId: string;
  onClose: () => void;
  onAction: () => void; // refresh after action
}
```

The drawer:
1. Fetches full job detail via `api.eagleProduction.getJob(jobId)` on mount
2. Slides in from right: `fixed top-0 right-0 h-full w-[40%] z-50` with `translate-x` animation
3. Backdrop: `fixed inset-0 bg-black/40 z-40` (click to close)

**6 sections (scrollable):**

**Header:** job ID, title, technology badge, product type, current state (large colored badge), close button.

**Production Timeline:** renders `ProductionTimeline` component. Build entries from the job's state history. For sublimation: 8 states. For aqueous: Queued → Printing → QC → Complete.

**Job Details:** two-column grid of key fields. Sublimation-only fields (mirror, STCC, press) hidden for aqueous/solvent.

**Sensor Data:** placeholder card — "Sensor data available when FSMA hardware is connected" with muted icon.

**Action Buttons:** contextual based on `job.status`:
- Queued: Cancel, Prioritize
- Printing/Transfer Printing: Cancel
- Cooling: Skip Cooling (with confirm dialog)
- Inspection: Pass / Fail (fail requires reason input)
- Complete: Reprint
- Failed: Retry / Cancel

Each action calls the appropriate `api.eagleProduction.*` method, then calls `onAction()` to refresh the parent.

**Event Log:** scrollable list of manufacturing events. Each: timestamp + type + details, color-coded.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/production/JobDrawer.tsx
git commit -m "feat(eagle): JobDrawer — detail panel with timeline, specs, actions, event log"
```

---

### Task 7: Create PipelineView component

**Files:**
- Create: `web/eagle-portal/components/production/PipelineView.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface PipelineViewProps {
  jobs: ProductionJob[];
  transitions: Map<string, StateTransition>;
  onJobClick: (jobId: string) => void;
}
```

Renders 9 horizontal columns:

```typescript
const PIPELINE_COLUMNS = [
  { key: 'queued', label: 'Queued', states: ['queued'] },
  { key: 'printing', label: 'Printing', states: ['printing', 'claimed', 'decoding', 'geometry', 'color', 'rasterizing', 'spooling'] },
  { key: 'transfer_printing', label: 'Transfer Print', states: ['transfer_printing'] },
  { key: 'heat_press', label: 'Heat Press', states: ['heat_press'] },
  { key: 'cooling', label: 'Cooling', states: ['cooling'] },
  { key: 'inspection', label: 'QC / Inspection', states: ['inspection', 'QC'] },
  { key: 'authentication', label: 'Authentication', states: ['authentication'] },
  { key: 'complete', label: 'Complete', states: ['completed', 'CLOSED'] },
  { key: 'failed', label: 'Failed', states: ['failed', 'FAILED', 'CANCELED'] },
];
```

Each column:
- Header with column name + job count badge
- Scrollable list of `JobCard` components for jobs in that column
- Empty state: subtle "No jobs" text

Layout: `flex overflow-x-auto gap-3` with each column `min-w-[180px] flex-shrink-0`. Full height of the content area.

Jobs in the "Complete" column limited to last 24 hours, capped at 50.

Transition animation: jobs with entries in the `transitions` map get an `isTransitioning` prop for the highlight effect.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/production/PipelineView.tsx
git commit -m "feat(eagle): PipelineView — horizontal state columns with job cards"
```

---

### Task 8: Replace print page with unified monitor

**Files:**
- Modify: `web/eagle-portal/app/print/page.tsx`

- [ ] **Step 1: Replace the entire page**

Read the current 914-line page. Replace it entirely with the unified production monitor.

The new page:
1. Imports: `PipelineView`, `JobDrawer`, `useProductionJobs`, `configureApi`, `api`
2. State: `selectedJobId` for drawer, technology filter, search
3. Top bar: technology filter pills (All/Aqueous/Solvent/Sublimation), status summary, search input, refresh indicator
4. Main content: `PipelineView` component
5. Drawer: conditional `JobDrawer` when `selectedJobId` is set

The page should be ~150-200 lines (most logic is in the components).

```typescript
'use client';

import { useState, useCallback } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';
import { PipelineView } from '../../components/production/PipelineView';
import { JobDrawer } from '../../components/production/JobDrawer';
import { useProductionJobs } from '../../hooks/useProductionJobs';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function ProductionMonitorPage() {
  // ... state, handlers, render
}
```

- [ ] **Step 2: Verify build**

```bash
cd web/eagle-portal && npx next build 2>&1 | tail -10
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-portal/app/print/page.tsx
git commit -m "feat(eagle): replace print monitor with unified production pipeline view"
```

---

### Task 9: Final verification

- [ ] **Step 1: Visual smoke test**

Open Eagle portal → Production Monitor:
1. Verify 9 pipeline columns render (Queued through Failed)
2. Verify technology filter pills work (All/Aqueous/Solvent/Sublimation)
3. Verify status summary counts update
4. Click a job card → verify drawer slides in from right
5. Verify production timeline shows state progression
6. Verify job details grid shows all fields
7. Verify action buttons are contextual to job state
8. Close drawer → verify pipeline view returns to full width
9. Verify search filters jobs by ID/title
