# PTT Live Wiring Plan
**Branch:** `feature/ptt-live-wiring`
**Worktree:** `~/.config/superpowers/worktrees/arc-core/ptt-live-wiring`
**Date:** 2026-04-01

## Overview

Wire the PTT regime classifier into the actual Cortex AI execution path so that
regime state governs action scheduling, policy evaluation, and run auditing.
The Phase 1 PTT build added all the math + API surface but nothing in the AI
stack read from it. This plan closes that gap.

## Architecture after this plan

```
runTextCommand()
  └─ RegimeService.computeRegime(λ)  ← NEW: regime stamped on every run
       └─ PolicyEngine.evaluate({ ..., regimeClass })  ← NEW: regime-gated policy
            └─ CortexRepo.createRun({ ..., regimeClass })  ← NEW: persisted in DB
  └─ setMode() transition  ← NEW: auto-checkpoint on every mode change
```

## Task 1 — DB migration + CortexRunRow regime stamp

### Files to create/modify
- `db/migrations/444_ptt_run_regime.sql` (new)
- `src/cortex/storage/cortexRepo.ts` (modify)

### Migration
```sql
-- Add regime_class column to cortex_runs audit trail
ALTER TABLE cortex_runs ADD COLUMN regime_class TEXT;
```

### CortexRunRow changes
1. Add `regimeClass?: string` to `CortexRunRow` interface
2. Add optional `regimeClass?: string` to `createRun()` input (the structured overload only)
3. Update the `INSERT` in `createRun()` (structured overload) to include `regime_class`
4. Update `SELECT *` mapping in `getRun()` and `getLastRun()` to surface `regime_class` as `regimeClass`

**Verification:** TypeScript compiles; `createRun({ ..., regimeClass: 'Q' })` stores and retrieves correctly.

## Task 2 — PolicyEngine regime-aware gates

### Files to modify
- `src/cortex/domain/policy.ts`
- `src/cortex/services/PolicyEngine.ts`

### policy.ts change
Add `regimeClass?: string` to `PolicyEvaluationInput`.

### PolicyEngine rules (insert BEFORE the existing mode/riskTier logic)
Add a new `evaluateRegimeGates(regimeClass, riskTier)` helper that returns a
`PolicyDecision | null`. If it returns non-null, return that early.

Rules:
- `T_core`: deny tier2 (`REGIME_TCORE_NO_DESTRUCTIVE`). Tier1 needs_confirmation (`REGIME_TCORE_TIER1_CONFIRM`).
- `T`: tier2 needs_confirmation with visual confirmation required (`REGIME_T_TIER2_CONFIRM`).
- `A`: tier2 needs_confirmation (`REGIME_A_TIER2_CONFIRM`).
- `D`: tier2 deny (`REGIME_D_TIER2_DENY`).
- `Q`, `X`, `C`: pass through (no extra regime gate).
- Unknown/undefined: pass through.

**Verification:** TypeScript compiles; `evaluate({ actionId:'gmail.send_draft', riskTier:2, mode:'execute', regimeClass:'T_core', voiceConfirmed:true, visualConfirmed:true, uiConfirmed:false })` returns deny.

## Task 3 — CortexOrchestrator + index.ts live wiring

### Files to modify
- `src/cortex/services/CortexOrchestrator.ts`
- `src/cortex/index.ts`

### CortexOrchestrator changes

1. **Import** `RegimeService` and `DEFAULT_LAMBDA_EV` from `./regimeService.js`; import `CheckpointService` from `./checkpointService.js`.

2. **Constructor**: add `private readonly regimeService: RegimeService` and `private readonly checkpointService: CheckpointService` as the last two constructor parameters (after `logger`; before `efosAdapter`).

3. **`runTextCommand()`**: After computing `currentModeState`, compute regime:
   ```typescript
   const regimeState = this.regimeService.computeRegime(DEFAULT_LAMBDA_EV);
   const regimeClass = regimeState.regime;
   ```
   - Pass `regimeClass` to `createRun()` call.
   - Pass `regimeClass` into `executePlan()` options so PolicyEngine receives it.

4. **`executePlan()`**: Add `regimeClass?: string` to the options parameter. Pass it to `policyEngine.evaluate()`.

5. **`setMode()`**: After calling `this.modeService.setMode(mode, ttlMinutes)`, create a lightweight checkpoint:
   ```typescript
   try {
     this.checkpointService.createCheckpoint(
       'system',
       'mode.set',
       'lightweight',
       { mode, ttlMinutes, timestamp: new Date().toISOString() }
     );
   } catch { /* non-fatal */ }
   ```

### index.ts changes
In the cortex subsystem factory (where `new CortexOrchestrator(...)` is called):
- Instantiate `RegimeService` with the cortex DB.
- Instantiate `CheckpointService` with the cortex DB.
- Pass both as the new constructor arguments (before `efosAdapter`).

**Verification:** TypeScript compiles with 0 errors (`npx tsc -p tsconfig.app.json --noEmit`).

## Build Order
1. Task 1 (DB migration + CortexRunRow)
2. Task 2 (PolicyEngine regime gates)
3. Task 3 (Orchestrator + index wiring)

## Verification Strategy
- After each task: `npx tsc -p tsconfig.app.json --noEmit` in the worktree root — 0 errors
- After Task 3: the status endpoint (`GET /api/cortex/status`) still returns 200 (no constructor crash)
- Baseline: pre-existing native addon test failures are expected (not regressions)
