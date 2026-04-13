# PTT Runtime Integration Plan
**Branch:** `feature/ptt-runtime-integration`
**Worktree:** `~/.config/superpowers/worktrees/arc-core/ptt-runtime-integration`
**Date:** 2026-04-01

## Overview

Integrate the PTT (Planck Threshold Theory) runtime classification system into the arc-core Cortex shell. PTT sits beneath the existing agent/memory/governance stack as the routing/classification layer that governs how those systems are scheduled and prioritized.

### What PTT adds
- 7-regime classifier 𝔑(λ) driven by continuous physics math (replaces/augments the 3-mode listen/draft/execute)
- Regime derived from λ → α couplings → Ω matrix → μ, Δ, R_Θ diagnostics
- Signed, grade-stratified checkpoint store (ptt_checkpoints)
- Session carries λ, routing weights, regime state
- Constellation emphasis responds to dominant channel per regime
- Right diagnostics rail: live f_Q, f_EM, f_D, f_QD, f_ED + route ordering
- Single runtime payload endpoint as root of shell state

## Source Files (already built, located in ptt OS folder)
- `ptt_mode_policy_config.json` — frozen policy config (7 regimes)
- `runtime_mode_hooks.ts` — TypeScript classifier + hook functions (doc 16)
- Python runtime engine stub — reference implementation
- All specs in docs/superpowers/specs/ (to be created)

## Phase 1 — Math kernel packages (no touch to existing code)
**Directory:** `web/packages/ptt-runtime-core/` and `web/packages/ptt-operating-kernel/`

### Task 1.1 — Create ptt-runtime-core package
Create `web/packages/ptt-runtime-core/` with:
- `package.json` (name: `@arc/ptt-runtime-core`)
- `src/couplingFamily.ts` — piecewise log-linear α_Q(λ) and α_EM(λ) with anchor sets; α_D(λ) formula
- `src/accessibilityLaw.ts` — ρ_bio, ρ_uv, ρ_D formulas
- `src/operatingWeights.ts` — W_i computation, W_tot, f_i normalization
- `src/controlPlane.ts` — Ω matrix (3×3), min-eigenvalue solver (analytical, no deps)
- `src/diagnostics.ts` — Δ dominance gap, B_bridge, S_reg entropy
- `src/readinessFunctional.ts` — R_eq^P, R_det, R_Θ^(metric)
- `src/index.ts` — exports all

**Verification:** All functions return correct types; no import errors.

### Task 1.2 — Create ptt-operating-kernel package
Create `web/packages/ptt-operating-kernel/` with:
- `package.json` (name: `@arc/ptt-operating-kernel`, deps: `@arc/ptt-runtime-core`)
- `src/regimeClassifier.ts` — full classifyRegime() taking RuntimeDiagnostics + ModeThresholds
- `src/policyResolver.ts` — applyAllModeHooks(), getModePolicy(), resolveRuntimeMode()
- `src/ptt_mode_policy_config.json` — copy from ptt OS folder (the frozen config)
- `src/index.ts` — exports RegimeClass, RuntimeDiagnostics, ModePolicyConfig, FullHookResult, applyAllModeHooks, classifyRegime
- `tsconfig.json`

**Verification:** `classifyRegime({ mu: -0.04, delta: 0.0, bridgeLoad: 0.18, entropy: 1.16, readiness: 0.00033, dominantChannel: 'Q' }, DEFAULT_THRESHOLDS)` returns `'C'`.

## Phase 2 — Shared types (extend web/shared)
**Directory:** `web/shared/src/types/`

### Task 2.1 — Add PTT types to shared package
Add `web/shared/src/types/ptt.ts` with all types from the engineering handoff:
- Enums: `RegimeClass`, `ChannelName`, `ModeId`, `ShellViewMode`, `BackendType`, `EventSeverity`
- Runtime state: `ModeState`, `RoutingState`, `ThresholdState`, `BackendState`
- Workspace/session/task: `WorkspaceSummary`, `SessionSummary`, `TaskSummary`
- Checkpoint/event/node: `CheckpointSummary`, `CheckpointDetail`, `EventRecord`, `NodeState`
- Root: `RuntimePayload`
- API contracts: all request/response interfaces from the handoff doc

Update `web/shared/src/index.ts` to export from `./types/ptt`.

**Verification:** TypeScript compiles with no errors in web/shared.

## Phase 3 — Backend services (upgrade + new in src/)

### Task 3.1 — DB migration: ptt_checkpoints + ptt_regime_history
Create `db/migrations/442_ptt_runtime.sql`:
```sql
-- Extend sessions with PTT state (if cortex_sessions exists, add columns)
-- ptt_checkpoints: signed immutable snapshots
CREATE TABLE IF NOT EXISTS ptt_checkpoints (
  checkpoint_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  mode_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  immutability TEXT NOT NULL CHECK(immutability IN ('lightweight','medium','high','threshold_grade','canonical_immutable')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ptt_checkpoints_session ON ptt_checkpoints(session_id);

-- ptt_regime_history: audit trail of regime transitions
CREATE TABLE IF NOT EXISTS ptt_regime_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  from_regime TEXT,
  to_regime TEXT NOT NULL,
  lambda_ev REAL,
  readiness REAL,
  mu REAL,
  delta_gap REAL,
  timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ptt_regime_session ON ptt_regime_history(session_id);
```

**Verification:** Migration file parses without SQL errors; tables create cleanly in test DB.

### Task 3.2 — RuntimePayloadService
Create `src/cortex/services/runtimePayloadService.ts`:
- `getRuntimePayload(sessionId?: string, workspaceId?: string): Promise<RuntimePayload>`
- Assembles from: mode service, routing weights, threshold state, backend state, checkpoints, events, nodes
- Initially returns sensible defaults/stubs for fields that don't exist yet
- Registered as a Fastify decorator

**Verification:** Returns a valid RuntimePayload object with correct TypeScript types.

### Task 3.3 — New runtime routes
Create `src/cortex/routes/runtimeRoutes.ts`:
```
GET  /api/runtime/payload     → runtimePayloadService.getRuntimePayload()
GET  /api/runtime/mode        → current regime state
GET  /api/runtime/routing     → routing weights + ordering
GET  /api/runtime/threshold   → threshold state
POST /api/runtime/rollback    → rollback transaction
POST /api/checkpoints         → create checkpoint
POST /api/checkpoints/:id/restore → restore checkpoint
POST /api/commands            → command dispatcher (stub)
GET  /api/events              → SSE stream (wire to existing event bus)
```
Register routes in `src/cortex/routes/index.ts`.

**Verification:** `GET /api/runtime/payload` returns 200 with valid JSON matching RuntimePayload shape.

### Task 3.4 — CheckpointService
Create `src/cortex/services/checkpointService.ts`:
- `createCheckpoint(sessionId, reason, immutability, payload): Promise<CheckpointSummary>`
  - SHA-256 hash of JSON payload
  - Store in ptt_checkpoints
- `listCheckpoints(sessionId): Promise<CheckpointSummary[]>`
- `getCheckpoint(checkpointId): Promise<CheckpointDetail>`
- `restoreCheckpoint(checkpointId): Promise<{ restored: boolean }>`

**Verification:** Create → list → get → restore cycle works in test.

### Task 3.5 — Augment ModeService with regime
Update `src/cortex/services/ModeService.ts` (or create `src/cortex/services/regimeService.ts`):
- `getRegimeState(sessionId): Promise<{ regime: RegimeClass, routing: RoutingState, threshold: ThresholdState }>`
- Reads session's lambda_ev, alpha_Q, alpha_EM from session store (or uses defaults if not set)
- Runs through ptt-operating-kernel: computeWeights → classifyRegime → applyAllModeHooks
- Logs regime transitions to ptt_regime_history

**Verification:** Returns valid regime state; transitions are recorded in DB.

## Phase 4 — Frontend

### Task 4.1 — useRuntimePayload hook
Create `web/cortex-dashboard/hooks/useRuntimePayload.ts`:
- Polls `GET /api/runtime/payload` on 3s interval
- Returns `{ payload: RuntimePayload | null, loading: boolean, error: Error | null }`
- On command result with `payloadRefreshRequired: true`, triggers immediate refresh

**Verification:** Hook returns data in Storybook/test render.

### Task 4.2 — RoutingWeightsPanel component
Create `web/cortex-dashboard/components/runtime/RoutingWeightsPanel.tsx`:
- Props: `{ routingState: RoutingState }`
- Renders 5 horizontal bars: f_Q, f_EM, f_D, f_QD, f_ED
- Each bar: channel name, percentage, color coded by channel (Q=blue, EM=amber, D=green, QD=purple, ED=orange)
- RouteOrderingCard below: ordered channel list with dominance gap Δ displayed

**Verification:** Component renders without errors; bars sum to ~100%.

### Task 4.3 — ThresholdStateCard + ModeStateCard
Create `web/cortex-dashboard/components/runtime/ThresholdStateCard.tsx`:
- Props: `{ thresholdState: ThresholdState }`
- Shows: R_Θ readiness score as circular progress, planck_trigger flag, det_g_near_zero flag, handoff_ready badge

Create `web/cortex-dashboard/components/runtime/ModeStateCard.tsx`:
- Props: `{ modeState: ModeState }`
- Shows: regime label, primary objective text, dominant channels, hysteresis indicator

**Verification:** Both components render with mock data.

### Task 4.4 — RightDiagnosticsRail
Create `web/cortex-dashboard/components/shell/RightDiagnosticsRail.tsx`:
- Props: `{ routingState: RoutingState, thresholdState: ThresholdState, modeState: ModeState, selectedNode?: NodeState }`
- Composes: ModeStateCard + RoutingWeightsPanel + ThresholdStateCard + selected node detail
- Collapsible, fixed width (280px), dark panel styling matching existing dashboard

**Verification:** Rail renders and collapses correctly.

### Task 4.5 — Wire RightDiagnosticsRail into cortex-dashboard
Update `web/cortex-dashboard/components/shell/ShellFrame.tsx` (or equivalent layout):
- Import and render `<RightDiagnosticsRail>` using `useRuntimePayload` data
- Add to right side of layout alongside existing content

**Verification:** Dashboard loads with rail visible, showing live data from API.

### Task 4.6 — Regime-aware BrainRenderer
Update `web/cortex/lib/tesseract/BrainRenderer.ts`:
- Add `regimeClass?: RegimeClass` parameter to the render function signature
- D regime: increase glow intensity on storage/memory domain vertices
- Q regime: increase glow on reasoning/compute domain vertices
- T_core regime: freeze rotation, lock center ring, slow ambient particles
- Default: existing behavior unchanged

**Verification:** Renderer accepts regime param without errors; visual change is visible for each regime.

### Task 4.7 — Shell view mode switcher
Update `web/cortex-dashboard/app/page.tsx` (or ShellFrame):
- Add view mode state: `'workspace' | 'runtime' | 'diagnostic'`
- Add tab/toggle switcher in top bar
- Workspace: existing content (agents, tasks, goals)
- Runtime: show constellation + RightDiagnosticsRail prominently
- Diagnostic: event log, regime history table, rollback controls

**Verification:** Switching between modes updates visible content.

## Phase 5 — Checkpoint/Rollback UI

### Task 5.1 — CheckpointBrowser + RollbackPanel
Create `web/cortex-dashboard/components/checkpoint/CheckpointBrowser.tsx`:
- Lists checkpoints from `GET /api/checkpoints`
- Shows: id (truncated), timestamp, mode, reason, immutability grade, hash (truncated)
- Restore button → calls `POST /api/checkpoints/:id/restore`

Create `web/cortex-dashboard/components/checkpoint/RollbackPanel.tsx`:
- Posts to `POST /api/runtime/rollback`
- Shows rollback preview (from checkpoint), confirm/cancel buttons
- Post-rollback: refreshes runtime payload

**Verification:** Both components render and make correct API calls.

### Task 5.2 — Add checkpoints page
Create `web/cortex-dashboard/app/checkpoints/page.tsx`:
- Renders CheckpointBrowser + RollbackPanel
- Pulls checkpoint list from API

## Verification Strategy
- Backend: run subset of existing tests after each task to confirm no regressions
- Frontend: TypeScript compilation check (`npm run type-check` in web/)
- Integration: `GET /api/runtime/payload` returns valid payload
- Baseline: 6 pre-existing test failures in auth tests are expected and not a regression

## Build Order
1. Task 1.1 (ptt-runtime-core)
2. Task 1.2 (ptt-operating-kernel)
3. Task 2.1 (shared types)
4. Task 3.1 (DB migration)
5. Task 3.2 (RuntimePayloadService)
6. Task 3.3 (runtime routes)
7. Task 3.4 (CheckpointService)
8. Task 3.5 (ModeService augmentation)
9. Task 4.1 (useRuntimePayload hook)
10. Task 4.2 (RoutingWeightsPanel)
11. Task 4.3 (ThresholdStateCard + ModeStateCard)
12. Task 4.4 (RightDiagnosticsRail)
13. Task 4.5 (wire rail into dashboard)
14. Task 4.6 (BrainRenderer regime awareness)
15. Task 4.7 (shell view mode switcher)
16. Task 5.1 (CheckpointBrowser + RollbackPanel)
17. Task 5.2 (checkpoints page)
