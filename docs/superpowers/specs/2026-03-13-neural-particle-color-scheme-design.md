# Neural Particle Color Scheme — Design Spec

**Date:** 2026-03-13
**Scope:** Role-based color scheme for neural particles in Cortex tesseract visualization
**Status:** Draft

---

## Overview

Replace the single gold color used by all neural particles with a soft pastel palette that maps to 4 subsystem categories. Particles spawn weighted by subsystem activity, and connection lines blend the colors of the two particles they connect. The swarm becomes a real-time visual census of what Cortex is doing.

---

## Subsystem Groups

The 16 tesseract subsystems are grouped into 4 categories, each with a soft pastel color:

| Group | Index | Subsystems | RGB | Hex |
|-------|-------|-----------|-----|-----|
| Cognitive | 0 | Memory (0), Knowledge (4), Learning (6), World Model (9) | `[147, 197, 253]` | `#93c5fd` |
| Execution | 1 | Tasks (3), Agents (2), Orchestration (8), Runtime (15) | `[253, 186, 116]` | `#fdba74` |
| Strategic | 2 | Goals (1), Strategy (5), Planning (10), Intent (7) | `[110, 231, 183]` | `#6ee7b7` |
| Governance | 3 | Governance (11), Audit (12), Simulation (13), Tools (14) | `[196, 181, 253]` | `#c4b5fd` |

Numbers in parentheses are the vertex indices from `SUBSYSTEMS` in `types.ts`.

### Static Lookup

```typescript
const SUBSYSTEM_GROUP: number[] = [
  0, // 0  Memory       → Cognitive
  2, // 1  Goals        → Strategic
  1, // 2  Agents       → Execution
  1, // 3  Tasks        → Execution
  0, // 4  Knowledge    → Cognitive
  2, // 5  Strategy     → Strategic
  0, // 6  Learning     → Cognitive
  2, // 7  Intent       → Strategic
  1, // 8  Orchestration→ Execution
  0, // 9  World Model  → Cognitive
  2, // 10 Planning     → Strategic
  3, // 11 Governance   → Governance
  3, // 12 Audit        → Governance
  3, // 13 Simulation   → Governance
  3, // 14 Tools        → Governance
  1, // 15 Runtime      → Execution
];

const GROUP_COLORS: [number, number, number][] = [
  [147, 197, 253], // Cognitive  — light blue
  [253, 186, 116], // Execution  — peach
  [110, 231, 183], // Strategic  — mint
  [196, 181, 253], // Governance — lavender
];
```

---

## Activity-Weighted Spawning

### Current Behavior

Particles spawn at random positions within a radius around the tesseract center. All particles are identical gold dots. Spawn rate: 3/frame active, 1/frame inactive. Max: 70 active, 30 inactive.

### New Behavior

Each particle is assigned a `group` (0–3) on spawn. The group determines its color.

**Subsystem selection (threshold + baseline):**

1. Collect all 16 subsystem intensities from the event bridge (via ref)
2. Filter to subsystems with intensity > 0.2 ("active" subsystems)
3. If any are active: pick one weighted by intensity → use its group
4. If none are active (idle): pick a random group (uniform)

This ensures the swarm stays alive during quiet periods while active subsystems visibly dominate the color mix during work.

**Weighted selection algorithm:**
```typescript
function pickGroup(intensities: Float32Array): number {
  let sum = 0;
  const active: number[] = [];
  for (let i = 0; i < 16; i++) {
    if (intensities[i] > 0.2) { active.push(i); sum += intensities[i]; }
  }
  if (active.length === 0) return Math.floor(Math.random() * 4); // baseline random
  let r = Math.random() * sum;
  for (const idx of active) {
    r -= intensities[idx];
    if (r <= 0) return SUBSYSTEM_GROUP[idx];
  }
  return SUBSYSTEM_GROUP[active[active.length - 1]];
}
```

**Spawn rate and max count remain unchanged** — only the color assignment changes. The spawn position logic (random within radius, soft boundary containment) is unchanged.

### Data Threading

`useParticles` currently has no access to subsystem intensities. The event bridge's `getIntensities()` returns a `Float32Array(16)` that's already computed each frame in `InteractiveTesseract`'s animation loop.

**Threading path:**
```
InteractiveTesseract
  └─ animation loop calls bridgeRef.current.getIntensities()
     └─ stores in intensitiesRef (new shared ref)

CortexBrainViz
  └─ passes intensitiesRef to useParticles
     └─ reads intensitiesRef.current on each spawn
```

`InteractiveTesseract` exposes the intensities via a new optional `intensitiesRef` prop:
```typescript
interface InteractiveTesseractProps {
  // ... existing
  intensitiesRef?: React.MutableRefObject<Float32Array>;
}
```

Each frame, after computing `merged` intensities (which floor at 0.15), write to the shared ref:
```typescript
if (intensitiesRef) intensitiesRef.current = merged;
```

**Note:** The shared ref carries the `merged` (floored at 0.15) intensities, not the raw bridge values. The 0.2 activity threshold in the particle spawner therefore distinguishes between "at floor" (0.15, recently decayed) and "actively stimulated" (> 0.2). This is intentional — the narrow 0.05 gap provides a clean on/off signal.

**Timing:** On the very first frame, `intensitiesRef` is initialized to `new Float32Array(16)` (all zeros). The particle spawner will see all-zeros, no subsystem passes the 0.2 threshold, and the idle-state random group selection fires. This is correct behavior — the first frame always produces a random baseline mix before real intensities arrive.

`CortexBrainViz` creates the ref and passes it to both `InteractiveTesseract` and `useParticles`:
```typescript
const intensitiesRef = useRef(new Float32Array(16));
```

---

## Particle Rendering

### Particle Type Extension

Add `group` field to the particle:

```typescript
// In useParticles, the particle type gains:
{
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; s: number;
  group: number;  // NEW: 0-3 index into GROUP_COLORS
}
```

This is an internal type in `useParticles`, not exported — no change to `types.ts` needed. (The `SUBSYSTEM_GROUP` and `GROUP_COLORS` constants will be added to `types.ts` since they're shared knowledge about the subsystem model.)

### Core and Glow

Replace the hardcoded gold `G = [214, 177, 94]` in particle rendering:

**Current:**
```typescript
ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${a*0.8})`;  // core
ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${a*0.08})`; // glow
```

**New:**
```typescript
const c = GROUP_COLORS[p.group];
ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a*0.8})`;  // core
ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a*0.08})`; // glow
```

### Connection Lines — Blended Colors

Connection lines between two particles blend their colors by averaging RGB:

**Current:**
```typescript
ctx.strokeStyle = `rgba(${G[0]},${G[1]},${G[2]},${(1-d/90)*0.2})`;
```

**New:**
```typescript
const ca = GROUP_COLORS[alive[i].group];
const cb = GROUP_COLORS[alive[j].group];
const mr = (ca[0] + cb[0]) >> 1;
const mg = (ca[1] + cb[1]) >> 1;
const mb = (ca[2] + cb[2]) >> 1;
ctx.strokeStyle = `rgba(${mr},${mg},${mb},${(1-d/90)*0.2})`;
```

The `>> 1` bitwise shift is equivalent to integer division by 2 — fast RGB averaging. Same-group connections produce the group's own color. Cross-group connections produce blended hues.

---

## Files Changed

| File | Change | Scope |
|------|--------|-------|
| `web/cortex/lib/tesseract/types.ts` | Add `SUBSYSTEM_GROUP` and `GROUP_COLORS` constants | ~20 lines |
| `web/cortex/components/CortexBrainViz.tsx` | Update `useParticles` — add group assignment, color rendering, blended connections, intensities param | ~25 lines changed |
| `web/cortex/components/tesseract/InteractiveTesseract.tsx` | Add `intensitiesRef` prop, write merged intensities to ref each frame | ~5 lines |

---

## What We're NOT Building

- No per-subsystem (16-color) palette — groups keep it to 4
- No particle labels or tooltips
- No particle-to-vertex anchoring (particles stay free-floating)
- No color animation/transitions on particles (they keep their birth color)
- No changes to particle physics, lifetime, or spawn position
- No changes to `cortex-lab` copy (note: `cortex-lab` has no event bridge or tesseract — data threading path does not exist there; porting this feature would require significant work)

---

## Testing Strategy

- Unit test: `SUBSYSTEM_GROUP` has 16 entries, all values 0–3
- Unit test: `GROUP_COLORS` has 4 entries, each is a valid RGB triple
- Unit test: verify subsystem-to-group mapping covers all 16 indices
- Visual: confirm particles show 4 distinct colors against the dark canvas
- Visual: confirm connection lines between different groups show blended colors
- Visual: confirm idle state shows mixed-color baseline particles
- Visual: confirm active subsystems produce more particles of their group color
- Unit test: weighted selection distribution — given a known intensity array with only Execution subsystems active, verify >80% of picks return group 1 over 1000 iterations
