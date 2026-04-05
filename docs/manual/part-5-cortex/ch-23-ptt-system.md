---
chapter: 23
title: "PTT System"
part: "5 — Cortex"
cluster: "Cortex"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 23 — PTT System

**Part:** 5 — Cortex | **Cluster:** Cortex | **Last updated:** 2026-04-05

---

## 1. Overview

PTT (Planck Threshold Theory) is the routing and classification layer that sits beneath the Cortex AI agent stack. Where the agent modes (listen / draft / execute) control whether Cortex takes actions, PTT governs how Cortex schedules and prioritizes those actions by computing a continuous regime from a physics-derived energy scale.

At its core, PTT models the platform's computational workload as a field-theoretic coupling family. Three coupling parameters — α_Q (quantum/compute), α_EM (electromagnetic/network), and α_D (substrate/biological) — are computed from a continuous energy scale λ (measured in eV). Their relative strengths determine which processing channel dominates, producing a regime class that governs Cortex's routing priorities. The Constellation visualization responds to the active regime by emphasizing the domain-colored neurons most relevant to the current operating mode.

In practice, PTT adds three operator-facing capabilities: a live diagnostics display (channel fractions and routing order), a signed checkpoint store (immutable snapshots of runtime state), and session rollback (restore to any prior checkpoint by ID). These are surfaced in the Cortex Dashboard's right diagnostics rail.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Operator** | Read — live regime state | Sees regime class in Cortex Dashboard; Constellation responds automatically |
| **Administrator** | Read + Write — checkpoints and rollback | Can create, inspect, and restore checkpoints; can call rollback |
| **Platform Admin** | Full | Controls λ energy scale for advanced tuning |

**Required capabilities:**

| Capability | Used For |
|-----------|---------|
| `cap:ops.admin_api.read` | Read regime state, routing, threshold, checkpoints |
| `cap:ops.admin_api.write` | Create checkpoints, trigger rollback, send commands |

---

## 3. Architecture

```
Backend (src/cortex/)
  regimeService.ts         — PTT math kernel: α couplings, Ω matrix, 7-regime classifier
  runtimePayloadService.ts — Assembles full RuntimePayload; polled by frontend every 3 s
  checkpointService.ts     — SHA-256 signed, grade-stratified immutable snapshot store
  cortex.runtime.routes.ts — REST + SSE routes under /api/runtime/* and /api/checkpoints/*

DB tables
  ptt_checkpoints          — signed runtime snapshots (5 immutability grades)
  ptt_regime_history       — audit trail of regime transitions per session

Frontend (web/cortex-dashboard/)
  CortexShell.tsx          — polls /api/runtime/payload every 3 s
  RightDiagnosticsRail.tsx — live channel fractions, routing order, threshold state
  Constellation (BrainRenderer.ts) — regime class → domain-selective glow emphasis
```

**PTT is compute-only on the backend.** The `RegimeService.computeRegime(λ)` function is a pure math function — it takes an energy scale in eV and returns a full `RegimeState` with no I/O. Regime transitions are logged to `ptt_regime_history` via `getRegimeState()`, which also tracks the previous regime per session to detect transitions. Everything else is read-only observation.

---

## 4. Interface Walkthrough

### Live regime state (Cortex Dashboard, port 3950)

The Cortex Dashboard's right diagnostics rail (`RightDiagnosticsRail`) displays the current PTT state in three collapsible cards:

**Mode State card** — Current regime class, mode ID, mode name, dominant channel, and whether hysteresis is active (true for regimes C and X, which sit at transition boundaries).

| Regime | Mode ID | Mode name |
|--------|---------|-----------|
| D | MODE_1_D_LED_BIO | D-led biological / substrate mode |
| Q | MODE_3_CENTRAL_QEM_BAND | Central Q/EM-led operating band |
| X | MODE_3_CENTRAL_QEM_BAND | Central Q/EM-led operating band |
| C | MODE_2_LOW_ENERGY_TRANSITION | Low-energy transition mode |
| A | MODE_5_DEEP_UV_D_HEAVY | Deep UV D-heavy mode |
| T | MODE_5_DEEP_UV_D_HEAVY | Deep UV D-heavy mode |
| T_core | MODE_6_PLANCK_HANDOFF | Planck threshold / handoff mode |

**Routing Weights panel** — Live channel fractions f_Q, f_EM, f_D, f_QD, f_ED shown as progress bars. The route ordering (which channel is dominant, second, etc.) is displayed below the bars. Dominance gap (difference between top two fractions) indicates how clearly a single channel is leading.

**Threshold State card** — The three threshold indicators:
- `planckTrigger` — true when all three coupling constants are within 1% of 1/3 (equal coupling — the theoretical unification point)
- `detGNearZero` — true when the minimum eigenvalue μ < 0.001 (Ω matrix is near-singular — system is at a regime boundary)
- `handoffReady` — true when regime is T or T_core

**Node state list** — Each backend node in the network (if multiple nodes are registered) is shown with health status and emphasis level. Emphasis level reflects how strongly the current regime's domain affinity boosts that node's processing priority.

### Constellation response to regime

When a regime class is active, `BrainRenderer.ts` applies the `REGIME_DOMAIN_AFFINITY` table to elevate glow on module neurons in the matching domains:

| Regime | Elevated domains |
|--------|-----------------|
| D | Infrastructure, Governance |
| Q, X | Intelligence, Production |
| C | Intelligence, Infrastructure |
| A | Infrastructure, Governance, Intelligence |
| T, T_core | All — full constellation glow |

In `T_core`, an additional animated lock ring appears around the brain mesh, signaling that the system has reached the theoretical threshold / handoff state.

### Checkpoints

A checkpoint is a SHA-256 signed snapshot of the full PTT runtime state at a moment in time. Each checkpoint stores: session ID, timestamp, mode ID, λ energy scale, all five coupling constants, routing weights, Planck trigger state, and a reason string.

**Immutability grades (ascending permanence):**

| Grade | Description |
|-------|-------------|
| `lightweight` | Temporary marker; can be overwritten |
| `medium` | Standard operational checkpoint |
| `high` | Major state milestone |
| `threshold_grade` | Created automatically at regime transitions |
| `canonical_immutable` | Permanent — cannot be deleted or modified |

Checkpoints are indexed by session ID and ordered by timestamp. The most recent checkpoint for a session is used if no specific checkpoint ID is provided in a rollback request.

---

## 5. Key Workflows

### Workflow 1 — Reading the Current Regime

1. Open the Cortex Dashboard at `http://localhost:3950`.
2. The right diagnostics rail shows the active regime class and mode name.
3. Read the routing weights panel: which channel fraction is dominant?
   - f_Q high (>0.5) → compute-intensive workload; Q/EM channels prioritized
   - f_D high (>0.4) → substrate/persistence mode; infrastructure and governance emphasized
   - f_QD + f_ED high (bridge load >0.15) → hybrid transition — system is between regimes
4. Check the threshold state: if `planckTrigger` is true, all three couplings are within 1% of equal strength — this is the theoretical unification point (T_core regime).

### Workflow 2 — Creating a Checkpoint

```http
POST /api/checkpoints
Authorization: Bearer <token>
Content-Type: application/json

{
  "sessionId": "sess-abc123",
  "reason": "Before major batch print run",
  "immutability": "high",
  "lambdaEV": 13.6
}
```

Response:

```json
{
  "ok": true,
  "checkpoint": {
    "id": "cp-uuid",
    "sessionId": "sess-abc123",
    "timestamp": "2026-04-05T10:30:00.000Z",
    "modeId": "MODE_3_CENTRAL_QEM_BAND",
    "reason": "Before major batch print run",
    "hash": "sha256:...",
    "immutability": "high"
  }
}
```

### Workflow 3 — Rolling Back to a Checkpoint

```http
POST /api/runtime/rollback
Authorization: Bearer <token>
Content-Type: application/json

{
  "sessionId": "sess-abc123",
  "checkpointId": "cp-uuid"
}
```

If no `checkpointId` is provided, the most recent checkpoint for the session is used. The response includes the restored mode state and checkpoint details.

### Workflow 4 — Querying Routing Weights for a Specific Energy Scale

```http
GET /api/runtime/routing?lambdaEV=1000
Authorization: Bearer <token>
```

This returns the channel fractions and route ordering for λ = 1000 eV (X-ray band). Compare against the default 13.6 eV (biological substrate band) to understand how routing shifts at different scales.

### Workflow 5 — Reading the Full Runtime Payload

The Cortex Dashboard shell calls this every 3 seconds. Operators can also query it directly:

```http
GET /api/runtime/payload?sessionId=sess-abc123
Authorization: Bearer <token>
```

The response contains the complete `RuntimePayload`: session state, workspace state, mode state, routing state, threshold state, node states, recent checkpoints, and event records.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| Default energy scale | `regimeService.ts — DEFAULT_LAMBDA_EV` | `13.6` eV | Hydrogen ionization energy — the biological substrate band. Change for different operating regimes. |
| Regime thresholds | `DEFAULT_THRESHOLDS` in `regimeService.ts` | See below | Classification boundaries; not configurable at runtime |
| Poll interval | `CortexShell.tsx` (hardcoded) | 3 s | How often the Cortex Dashboard fetches `/api/runtime/payload` |
| Ping interval | `cortex.runtime.routes.ts` (hardcoded) | 25 s | SSE keep-alive ping interval for `/api/events` |

**Default classification thresholds:**

| Parameter | Value | Meaning |
|-----------|-------|---------|
| `thresholdCore` | 0.8 | R_Θ ≥ 0.8 → T_core |
| `thresholdTrue` | 0.5 | R_Θ ≥ 0.5 → T |
| `thresholdApproach` | 0.1 | R_Θ ≥ 0.1 → A |
| `muBoundary` | 0.0 | μ < 0 AND bridge high → C |
| `deltaMixed` | 0.15 | Δ ≤ 0.15 → mixed (X or C) |
| `bridgeHigh` | 0.15 | Bridge load ≥ 0.15 triggers C classification |
| `deltaOwned` | 0.5 | Δ > 0.5 with dominant Q → Q regime |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `500 — PTT: degenerate weights (W_tot=NaN)` | The energy scale λ produced a NaN or zero total weight | Check the `lambdaEV` value. Must be a positive finite number (typical range: 0.001 eV – 1e28 eV). |
| `404 — checkpoint not found` | Provided `checkpointId` does not exist in `ptt_checkpoints` | List checkpoints first: `GET /api/checkpoints?sessionId=<id>` |
| `404 — no checkpoints for session` | Rollback requested but session has no checkpoints | Create a checkpoint first before calling rollback. |
| `400 — sessionId required` | Checkpoint or rollback request missing `sessionId` body field | Include `"sessionId": "sess-..."` in the request body. |
| `403 Forbidden` on checkpoint create | Actor lacks `cap:ops.admin_api.write` | Grant capability via Admin Console → Roles. |
| Right diagnostics rail shows `---` for all values | `/api/runtime/payload` is returning an error | Check that the Cortex Dashboard's backend target is correct (`NEXT_PUBLIC_API_URL`). Confirm the backend is running. |
| All module neurons same brightness in Constellation | Regime class not being passed to `BrainRenderer` | Check `CortexBrainViz` props — `regimeClass` must be forwarded from the runtime payload polling. |

---

## 8. Troubleshooting

**Problem:** Right diagnostics rail shows stale data (clock-frozen values)
**Check:** Is the `/api/runtime/payload` polling working? Open browser devtools → Network and look for requests to the endpoint every ~3 s.
**Fix:** If requests are failing, check the backend URL in `NEXT_PUBLIC_API_URL`. If the backend is returning 401, the JWT has expired — re-login to the Cortex Dashboard.

---

**Problem:** Regime is always `D` regardless of workload
**Check:** Is `lambdaEV` being passed to the API? The default is 13.6 eV (biological substrate), which almost always produces regime D at low activity.
**Fix:** This is expected behavior. Regime D means the substrate/persistence channel is dominant — common during low-activity periods. Higher λ values (e.g., 1e9 for the GeV band) produce Q and X regimes. The actual operating λ reflects the platform's current computational intensity.

---

**Problem:** `planckTrigger` is never true
**Check:** Is λ near 1.22×10²⁸ eV (Planck scale)?
**Fix:** The Planck trigger fires only when all three coupling constants converge to 1/3. This requires an extremely high energy scale (near the Planck mass). It is not expected to trigger in normal operation — it is a theoretical threshold indicator, not an operational alert.

---

**Problem:** Checkpoint list is empty after creating checkpoints
**Check:** Is the `sessionId` in the `GET /api/checkpoints?sessionId=...` query matching the `sessionId` used when creating the checkpoint?
**Fix:** Session IDs are case-sensitive UUIDs. Confirm you are passing the exact same value used in the checkpoint creation request.

---

**Problem:** SSE event stream at `/api/events` connects but fires no events
**Check:** Is the Cortex event bus wired? Check `(fastify as any).cortexEventBus` — if it's undefined, events are not being published.
**Fix:** The Cortex event bus (`cortexEventBus`) must be decorated onto the Fastify instance before `cortex.runtime.routes.ts` is registered. Check `src/server.ts` for the decoration order.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **PTT** | Planck Threshold Theory — the routing and classification layer beneath the Cortex agent stack. Computes a regime class from physics-derived coupling constants. |
| **Energy scale (λ)** | The input to the PTT math kernel, in eV. Default: 13.6 eV (hydrogen ionization / biological substrate). Determines coupling strengths and thus the regime class. |
| **Coupling constant** | One of α_Q (quantum/compute), α_EM (electromagnetic/network), α_D (substrate/biological). Each is computed as a function of λ using piecewise log-linear interpolation over a fixed anchor set. |
| **Operating channel** | One of five computational routing channels: Q (quantum), EM (electromagnetic), D (substrate), QD (quantum-substrate bridge), ED (EM-substrate bridge). |
| **Channel fraction (f_i)** | The normalized weight of an operating channel. All five fractions sum to 1.0. The routing order is determined by sorting fractions descending. |
| **Ω matrix** | The 3×3 symmetric coupling control matrix assembled from f_Q, f_EM, f_D, f_QD, f_ED. Its minimum eigenvalue (μ) measures system stability at the current energy scale. |
| **Minimum eigenvalue (μ)** | The smallest eigenvalue of the Ω matrix. μ < 0 signals the matrix is near a boundary condition; combined with high bridge load, this triggers the C regime. |
| **Dominance gap (Δ)** | The difference between the top two channel fractions. High Δ (> 0.5) means one channel clearly dominates; low Δ means the system is in a mixed state. |
| **Bridge load** | f_QD + f_ED. High bridge load (> 0.15) signals the hybrid bridge channels are active — the system is in a transition between pure Q/EM and substrate modes. |
| **Readiness functional (R_Θ)** | A score from 0–1 measuring how close the system is to the theoretical Planck unification point. R_Θ ≥ 0.8 triggers T_core. |
| **Regime class** | One of D, Q, X, C, A, T, T_core (ascending priority). Determines the mode ID, mode name, and which Constellation domains are emphasized. |
| **T_core** | The highest regime class — Planck threshold / handoff mode. All coupling constants are approximately equal (≈ 1/3). Triggers the lock ring animation in the Constellation. |
| **Checkpoint** | A SHA-256 signed, immutable snapshot of the full PTT runtime state. Stored in `ptt_checkpoints`. Can be restored to roll back session state. |
| **Immutability grade** | A 5-level permanence classification for checkpoints: lightweight → medium → high → threshold_grade → canonical_immutable. |
| **RuntimePayload** | The root data structure returned by `GET /api/runtime/payload`. Contains session, workspace, mode, routing, threshold, node states, checkpoints, and events. Polled every 3 s by the Cortex Dashboard. |
| **RegimeService** | The TypeScript class in `src/cortex/services/regimeService.ts` that implements the full PTT math kernel and logs regime transitions to `ptt_regime_history`. |
