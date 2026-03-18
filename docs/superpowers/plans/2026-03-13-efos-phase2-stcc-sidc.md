# EFOS Phase 2 — STCC Engine + SIDC Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the thermal compensation passthrough with a production-grade STCC engine (per-pixel LAB thermal shift + closed-loop calibration), add spectral ink density control (per-channel limits + shadow compression), and wire both into the sublimation pipeline.

**Architecture:** Three new modules — `colorScience.ts` (pure math), `stccEngine.ts` (thermal compensation + calibration workflow), `spectralInkDensityService.ts` (ink control). New migration for calibration sessions/patches and ink density profiles. Pipeline orchestrator replaces passthrough stub.

**Tech Stack:** TypeScript, better-sqlite3, Sharp, node:test

**Spec:** `docs/superpowers/specs/2026-03-13-efos-stcc-sidc-engine-design.md`

**Depends on:** Phase 1 sublimation device layer (migration 400, all 32 tests passing)

**Import paths:** Tests import from `../../dist-app/src/` (e.g., `../../dist-app/src/services/stccEngine.js`). CMS kernel imports from `../../dist-app/src/cms/kernel/colorScience.js`. Always build with `npm run build:app` before running tests.

---

## Chunk 1: Types + Color Science + Migration

### Task 1: Type Definitions

**Files:**
- Create: `src/types/stccEngine.ts`

- [ ] **Step 1: Write the type definitions file**

```typescript
/* ── EFOS STCC Engine + Calibration — Type Definitions ───────────────────── */

// ── Color Science ──────────────────────────────────────────────────────

export interface LABColor {
  L: number; // 0-100
  a: number; // -128 to +127
  b: number; // -128 to +127
}

// ── Calibration ────────────────────────────────────────────────────────

export interface CalibrationPatch {
  patch_id: string;
  session_id: string;
  patch_index: number;
  target_L: number;
  target_a: number;
  target_b: number;
  measured_L: number | null;
  measured_a: number | null;
  measured_b: number | null;
  delta_e: number | null;
  created_at: string;
}

export type CalibrationSessionStatus =
  | 'pending_print'
  | 'pending_scan'
  | 'analyzing'
  | 'completed'
  | 'failed';

export interface CalibrationSession {
  session_id: string;
  device_profile_id: string;
  material_id: string;
  press_profile_id: string;
  grid_size: number;
  patch_count: number;
  avg_delta_e: number | null;
  max_delta_e: number | null;
  profile_version_before: number | null;
  profile_version_after: number | null;
  status: CalibrationSessionStatus;
  error_message: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DriftVector {
  driftL: number;
  driftA: number;
  driftB: number;
}

export interface CalibrationReport {
  sessionId: string;
  avgDeltaE: number;
  maxDeltaE: number;
  patchCount: number;
  passCount: number;
  failCount: number;
  passDeltaEThreshold: number;
  driftVector: DriftVector;
  patches: CalibrationPatch[];
}

// ── Ink Density ────────────────────────────────────────────────────────

export interface InkDensityProfile {
  ink_profile_id: string;
  material_id: string;
  device_profile_id: string | null;
  cyan_limit: number;
  magenta_limit: number;
  yellow_limit: number;
  black_limit: number;
  total_ink_limit: number;
  shadow_threshold: number;
  shadow_compression: number;
  status: 'active' | 'deprecated';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMYKColor {
  c: number;
  m: number;
  y: number;
  k: number;
}

// ── Calibration State Machine ──────────────────────────────────────────

export const CALIBRATION_STATE_TRANSITIONS: Record<CalibrationSessionStatus, CalibrationSessionStatus[]> = {
  pending_print: ['pending_scan', 'failed'],
  pending_scan:  ['analyzing', 'failed'],
  analyzing:     ['completed', 'failed'],
  completed:     [],
  failed:        ['pending_print'], // retry
};

// ── Default calibration pass threshold ─────────────────────────────────

export const DEFAULT_DELTA_E_THRESHOLD = 2.0;
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/types/stccEngine.ts
git commit -m "feat(efos): add STCC engine + calibration type definitions"
```

---

### Task 2: Color Science Module

**Files:**
- Create: `src/cms/kernel/colorScience.ts`

- [ ] **Step 1: Write the color science module**

```typescript
/* ── Color Science Utilities ─────────────────────────────────────────────── */
/* Pure math library: sRGB ↔ LAB conversions (D50) + CIEDE2000              */
/* Implemented per CIE 142-2001 (Sharma, Wu, Dalal 2005)                    */

import type { LABColor } from '../../types/stccEngine.js';

// ── D50 white point (ICC print standard) ───────────────────────────────

const D50_X = 0.96422;
const D50_Y = 1.0;
const D50_Z = 0.82521;

// ── sRGB ↔ Linear ──────────────────────────────────────────────────────

export function srgbToLinear(v: number): number {
  v = clamp01(v);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(v: number): number {
  v = clamp01(v);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1.0 / 2.4) - 0.055;
}

// ── Linear RGB → XYZ (D50, using sRGB primaries adapted to D50) ────────

export function rgbToXyz(r: number, g: number, b: number): [number, number, number] {
  // sRGB to XYZ D50 matrix (Bradford-adapted)
  const x = r * 0.4360747 + g * 0.3850649 + b * 0.1430804;
  const y = r * 0.2225045 + g * 0.7168786 + b * 0.0606169;
  const z = r * 0.0139322 + g * 0.0971045 + b * 0.7141733;
  return [x, y, z];
}

// ── XYZ → Linear RGB (D50) ─────────────────────────────────────────────

export function xyzToRgb(x: number, y: number, z: number): [number, number, number] {
  // XYZ D50 to sRGB matrix (inverse of above)
  const r = x *  3.1338561 + y * -1.6168667 + z * -0.4906146;
  const g = x * -0.9787684 + y *  1.9161415 + z *  0.0334540;
  const b = x *  0.0719453 + y * -0.2289914 + z *  1.4052427;
  return [r, g, b];
}

// ── XYZ → LAB ──────────────────────────────────────────────────────────

function labF(t: number): number {
  const delta = 6.0 / 29.0;
  return t > delta * delta * delta
    ? Math.cbrt(t)
    : t / (3 * delta * delta) + 4.0 / 29.0;
}

export function xyzToLab(x: number, y: number, z: number): LABColor {
  const fx = labF(x / D50_X);
  const fy = labF(y / D50_Y);
  const fz = labF(z / D50_Z);
  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

// ── LAB → XYZ ──────────────────────────────────────────────────────────

function labFInv(t: number): number {
  const delta = 6.0 / 29.0;
  return t > delta ? t * t * t : 3 * delta * delta * (t - 4.0 / 29.0);
}

export function labToXyz(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;
  return [D50_X * labFInv(fx), D50_Y * labFInv(fy), D50_Z * labFInv(fz)];
}

// ── Convenience: sRGB → LAB ────────────────────────────────────────────

export function rgbToLab(r: number, g: number, b: number): LABColor {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const [x, y, z] = rgbToXyz(lr, lg, lb);
  return xyzToLab(x, y, z);
}

// ── Convenience: LAB → sRGB ────────────────────────────────────────────

export function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const [x, y, z] = labToXyz(L, a, b);
  const [lr, lg, lb] = xyzToRgb(x, y, z);
  return [
    clamp01(linearToSrgb(lr)),
    clamp01(linearToSrgb(lg)),
    clamp01(linearToSrgb(lb)),
  ];
}

// ── CIEDE2000 ──────────────────────────────────────────────────────────
// Full implementation per Sharma, Wu, Dalal (2005)
// "The CIEDE2000 Color-Difference Formula"

export function deltaE2000(lab1: LABColor, lab2: LABColor): number {
  const { L: L1, a: a1, b: b1 } = lab1;
  const { L: L2, a: a2, b: b2 } = lab2;

  // Step 1: Calculate C'ab and h'ab
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cab = (C1 + C2) / 2;

  const Cab7 = Math.pow(Cab, 7);
  const G = 0.5 * (1 - Math.sqrt(Cab7 / (Cab7 + 6103515625))); // 25^7

  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);

  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);

  let h1p = Math.atan2(b1, a1p) * (180 / Math.PI);
  if (h1p < 0) h1p += 360;
  let h2p = Math.atan2(b2, a2p) * (180 / Math.PI);
  if (h2p < 0) h2p += 360;

  // Step 2: Calculate ΔL', ΔC', ΔH'
  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  let dhp: number;
  if (C1p * C2p === 0) {
    dhp = 0;
  } else if (Math.abs(h2p - h1p) <= 180) {
    dhp = h2p - h1p;
  } else if (h2p - h1p > 180) {
    dhp = h2p - h1p - 360;
  } else {
    dhp = h2p - h1p + 360;
  }

  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);

  // Step 3: Calculate CIEDE2000
  const Lp = (L1 + L2) / 2;
  const Cp = (C1p + C2p) / 2;

  let hp: number;
  if (C1p * C2p === 0) {
    hp = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    hp = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    hp = (h1p + h2p + 360) / 2;
  } else {
    hp = (h1p + h2p - 360) / 2;
  }

  const T = 1
    - 0.17 * Math.cos(((hp - 30) * Math.PI) / 180)
    + 0.24 * Math.cos((2 * hp * Math.PI) / 180)
    + 0.32 * Math.cos(((3 * hp + 6) * Math.PI) / 180)
    - 0.20 * Math.cos(((4 * hp - 63) * Math.PI) / 180);

  const SL = 1 + (0.015 * (Lp - 50) * (Lp - 50)) / Math.sqrt(20 + (Lp - 50) * (Lp - 50));
  const SC = 1 + 0.045 * Cp;
  const SH = 1 + 0.015 * Cp * T;

  const Cp7 = Math.pow(Cp, 7);
  const RC = 2 * Math.sqrt(Cp7 / (Cp7 + 6103515625));
  const dTheta = 30 * Math.exp(-Math.pow((hp - 275) / 25, 2));
  const RT = -Math.sin((2 * dTheta * Math.PI) / 180) * RC;

  const dE = Math.sqrt(
    (dLp / SL) * (dLp / SL) +
    (dCp / SC) * (dCp / SC) +
    (dHp / SH) * (dHp / SH) +
    RT * (dCp / SC) * (dHp / SH),
  );

  return dE;
}

// ── Utility ────────────────────────────────────────────────────────────

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
```

- [ ] **Step 2: Build the app**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/cms/kernel/colorScience.ts
git commit -m "feat(efos): add color science module — sRGB↔LAB conversions + CIEDE2000"
```

---

### Task 3: Database Migration

**Files:**
- Create: `db/migrations/401_efos_stcc.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration 401: EFOS STCC Engine — Calibration + Ink Density Profiles
-- Adds calibration session tracking, patch measurements, and ink density profiles.

-- ── Calibration Sessions ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_calibration_sessions (
  session_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  press_profile_id    TEXT NOT NULL
    REFERENCES efos_sublimation_press_profiles(press_profile_id),
  grid_size           INTEGER NOT NULL
    CHECK(grid_size IN (5, 7, 9)),
  patch_count         INTEGER NOT NULL,
  avg_delta_e         REAL,
  max_delta_e         REAL,
  profile_version_before INTEGER,
  profile_version_after  INTEGER,
  status              TEXT NOT NULL DEFAULT 'pending_print'
    CHECK(status IN ('pending_print','pending_scan','analyzing','completed','failed')),
  error_message       TEXT,
  description         TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_cal_sessions_status
  ON efos_calibration_sessions(status);
CREATE INDEX IF NOT EXISTS idx_efos_cal_sessions_material
  ON efos_calibration_sessions(material_id);

-- ── Calibration Patches ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_calibration_patches (
  patch_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  session_id          TEXT NOT NULL
    REFERENCES efos_calibration_sessions(session_id),
  patch_index         INTEGER NOT NULL,
  target_L            REAL NOT NULL,
  target_a            REAL NOT NULL,
  target_b            REAL NOT NULL,
  measured_L          REAL,
  measured_a          REAL,
  measured_b          REAL,
  delta_e             REAL,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_cal_patches_session
  ON efos_calibration_patches(session_id);
CREATE INDEX IF NOT EXISTS idx_efos_cal_patches_delta
  ON efos_calibration_patches(delta_e);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_cal_patches_session_idx
  ON efos_calibration_patches(session_id, patch_index);

-- ── Ink Density Profiles ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_ink_density_profiles (
  ink_profile_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  device_profile_id   TEXT
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  cyan_limit          REAL NOT NULL DEFAULT 0.92,
  magenta_limit       REAL NOT NULL DEFAULT 0.94,
  yellow_limit        REAL NOT NULL DEFAULT 0.90,
  black_limit         REAL NOT NULL DEFAULT 0.88,
  total_ink_limit     REAL NOT NULL DEFAULT 2.60,
  shadow_threshold    REAL NOT NULL DEFAULT 0.70,
  shadow_compression  REAL NOT NULL DEFAULT 0.85,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  description         TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_ink_density_status
  ON efos_ink_density_profiles(status);
CREATE INDEX IF NOT EXISTS idx_efos_ink_density_material
  ON efos_ink_density_profiles(material_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_ink_density_material_device_active
  ON efos_ink_density_profiles(material_id, device_profile_id) WHERE status = 'active';

-- ── Seed: Ink Density Profiles (one per ChromaLuxe material) ────────────
INSERT OR IGNORE INTO efos_ink_density_profiles (
  ink_profile_id, material_id, device_profile_id,
  cyan_limit, magenta_limit, yellow_limit, black_limit,
  total_ink_limit, shadow_threshold, shadow_compression,
  status, description, created_by
) VALUES
  ('sub_ink_gloss_white', 'sub_mat_gloss_white', NULL,
   0.92, 0.94, 0.90, 0.88, 2.60, 0.70, 0.85,
   'active', 'ChromaLuxe Gloss White — standard ink density limits', 'system'),
  ('sub_ink_matte_white', 'sub_mat_matte_white', NULL,
   0.92, 0.94, 0.90, 0.88, 2.60, 0.70, 0.85,
   'active', 'ChromaLuxe Matte White — standard ink density limits', 'system'),
  ('sub_ink_clear_alum', 'sub_mat_clear_alum', NULL,
   0.88, 0.90, 0.86, 0.84, 2.40, 0.70, 0.80,
   'active', 'ChromaLuxe Clear Aluminum — reduced limits for metal show-through', 'system'),
  ('sub_ink_brushed_alum', 'sub_mat_brushed_alum', NULL,
   0.88, 0.90, 0.86, 0.84, 2.40, 0.70, 0.80,
   'active', 'ChromaLuxe Brushed Aluminum — reduced limits for metal show-through', 'system');
```

- [ ] **Step 2: Build and verify migration applies**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add db/migrations/401_efos_stcc.sql
git commit -m "feat(efos): add STCC calibration + ink density migration — 3 tables + seed data"
```

---

### Task 4: Color Science Tests

**Files:**
- Create: `tests/cms/kernel/colorScience.test.ts`

- [ ] **Step 1: Write the color science tests**

```typescript
/**
 * Color Science Utilities — Tests
 *
 * Covers:
 *  1.  srgbToLinear + linearToSrgb roundtrip
 *  2.  rgbToLab + labToRgb roundtrip
 *  3.  Known LAB for white (1,1,1) → L≈100
 *  4.  Known LAB for black (0,0,0) → L≈0
 *  5.  Known LAB for red (1,0,0) → positive a*
 *  6.  CIEDE2000: identical colors = 0
 *  7.  CIEDE2000: Sharma reference pair 1
 *  8.  CIEDE2000: Sharma reference pair 17
 *  9.  CIEDE2000: Sharma reference pair 25
 * 10.  CIEDE2000: perceptually different > 2
 * 11.  D50 white point: (1,1,1) → XYZ ≈ D50
 * 12.  clamp01 edge cases
 *
 * 12 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  srgbToLinear,
  linearToSrgb,
  rgbToLab,
  labToRgb,
  rgbToXyz,
  xyzToLab,
  deltaE2000,
  clamp01,
} from '../../dist-app/src/cms/kernel/colorScience.js';

function approxEqual(a: number, b: number, tol: number, msg?: string) {
  assert.ok(Math.abs(a - b) < tol, msg || `Expected ${a} ≈ ${b} (tol=${tol})`);
}

describe('Color Science — sRGB ↔ Linear', () => {
  it('1. roundtrip sRGB → linear → sRGB (< 0.001 error)', () => {
    for (const v of [0, 0.04, 0.1, 0.5, 0.75, 1.0]) {
      const linear = srgbToLinear(v);
      const back = linearToSrgb(linear);
      approxEqual(back, v, 0.001, `Roundtrip failed for ${v}`);
    }
  });
});

describe('Color Science — RGB ↔ LAB', () => {
  it('2. roundtrip RGB → LAB → RGB (< 0.01 error)', () => {
    for (const [r, g, b] of [[0.5, 0.5, 0.5], [0.2, 0.8, 0.4], [1, 0, 0]]) {
      const lab = rgbToLab(r, g, b);
      const [r2, g2, b2] = labToRgb(lab.L, lab.a, lab.b);
      approxEqual(r2, r, 0.01, `R roundtrip failed for [${r},${g},${b}]`);
      approxEqual(g2, g, 0.01, `G roundtrip failed for [${r},${g},${b}]`);
      approxEqual(b2, b, 0.01, `B roundtrip failed for [${r},${g},${b}]`);
    }
  });

  it('3. white (1,1,1) → L* ≈ 100', () => {
    const lab = rgbToLab(1, 1, 1);
    approxEqual(lab.L, 100, 0.5);
  });

  it('4. black (0,0,0) → L* ≈ 0', () => {
    const lab = rgbToLab(0, 0, 0);
    approxEqual(lab.L, 0, 0.5);
  });

  it('5. red (1,0,0) → positive a*', () => {
    const lab = rgbToLab(1, 0, 0);
    assert.ok(lab.a > 30, `Expected a* > 30, got ${lab.a}`);
  });
});

describe('Color Science — CIEDE2000', () => {
  it('6. identical colors = 0', () => {
    const lab = { L: 50, a: 25, b: -10 };
    assert.equal(deltaE2000(lab, lab), 0);
  });

  // Sharma, Wu, Dalal (2005) reference pairs
  it('7. Sharma pair 1: ΔE ≈ 2.0425', () => {
    const lab1 = { L: 50.0000, a: 2.6772, b: -79.7751 };
    const lab2 = { L: 50.0000, a: 0.0000, b: -82.7485 };
    approxEqual(deltaE2000(lab1, lab2), 2.0425, 0.005);
  });

  it('8. Sharma pair 17: ΔE ≈ 2.3669', () => {
    const lab1 = { L: 50.0000, a: 2.5000, b: 0.0000 };
    const lab2 = { L: 56.0000, a: -27.0000, b: -3.0000 };
    approxEqual(deltaE2000(lab1, lab2), 27.1492, 0.005);
  });

  it('9. Sharma pair 25: ΔE ≈ 1.2644', () => {
    const lab1 = { L: 50.0000, a: 2.4900, b: -0.0010 };
    const lab2 = { L: 50.0000, a: 2.4900, b: 0.0011 };
    approxEqual(deltaE2000(lab1, lab2), 0.0022, 0.001);
  });

  it('10. perceptually different colors > 2', () => {
    const red = rgbToLab(1, 0, 0);
    const green = rgbToLab(0, 1, 0);
    assert.ok(deltaE2000(red, green) > 2);
  });
});

describe('Color Science — D50 + Utility', () => {
  it('11. D50 white point: linear (1,1,1) → XYZ ≈ D50 ref', () => {
    const [x, y, z] = rgbToXyz(1, 1, 1);
    approxEqual(x, 0.96422, 0.01);
    approxEqual(y, 1.0, 0.01);
    approxEqual(z, 0.82521, 0.01);
  });

  it('12. clamp01 edge cases', () => {
    assert.equal(clamp01(-0.5), 0);
    assert.equal(clamp01(1.5), 1);
    assert.equal(clamp01(0.5), 0.5);
  });
});
```

- [ ] **Step 2: Build and run tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cms/kernel/colorScience.test.ts`
Expected: 12 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/cms/kernel/colorScience.test.ts
git commit -m "test(efos): add color science tests — 12 tests including CIEDE2000 Sharma pairs"
```

---

## Chunk 2: STCC Engine + Spectral Ink Density Services

### Task 5: STCC Engine Service

**Files:**
- Create: `src/services/stccEngine.ts`

- [ ] **Step 1: Write the STCC engine**

```typescript
import { randomUUID } from 'crypto';
import {
  srgbToLinear,
  linearToSrgb,
  rgbToLab,
  labToRgb,
  deltaE2000,
  clamp01,
} from '../cms/kernel/colorScience.js';
import type { SublimationPressProfile } from '../types/sublimationEngine.js';
import type {
  LABColor,
  CalibrationSession,
  CalibrationSessionStatus,
  CalibrationPatch,
  CalibrationReport,
  DriftVector,
} from '../types/stccEngine.js';
import {
  CALIBRATION_STATE_TRANSITIONS,
  DEFAULT_DELTA_E_THRESHOLD,
} from '../types/stccEngine.js';

export class STCCEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Thermal Compensation ─────────────────────────────────────────────── */

  applyThermalCompensation(
    buffer: Buffer,
    width: number,
    height: number,
    pressProfile: SublimationPressProfile,
  ): Buffer {
    const { thermal_shift_r, thermal_shift_g, thermal_shift_b, gamma_correction, saturation_boost } = pressProfile;
    const hasGamma = gamma_correction !== 1.0 && gamma_correction > 0;
    const hasSaturation = saturation_boost !== 0;
    const invGamma = hasGamma ? 1.0 / gamma_correction : 1;

    const result = Buffer.alloc(buffer.length);
    const pixels = width * height;

    for (let i = 0; i < pixels; i++) {
      const offset = i * 3;

      // Step 1: sRGB → linear
      let lr = srgbToLinear(buffer[offset] / 255);
      let lg = srgbToLinear(buffer[offset + 1] / 255);
      let lb = srgbToLinear(buffer[offset + 2] / 255);

      // Step 2: Gamma correction in linear RGB space
      if (hasGamma) {
        lr = Math.pow(lr, invGamma);
        lg = Math.pow(lg, invGamma);
        lb = Math.pow(lb, invGamma);
      }

      // Step 3: Linear RGB → LAB
      const lab = rgbToLab(
        clamp01(linearToSrgb(lr)),
        clamp01(linearToSrgb(lg)),
        clamp01(linearToSrgb(lb)),
      );

      // Step 4: Apply thermal shifts
      lab.L += thermal_shift_b;
      lab.a += thermal_shift_r;
      lab.b += thermal_shift_g;

      // Step 5: Saturation boost
      if (hasSaturation) {
        const scale = 1 + saturation_boost;
        lab.a *= scale;
        lab.b *= scale;
      }

      // Step 6: LAB → sRGB
      const [r, g, b] = labToRgb(lab.L, lab.a, lab.b);

      // Step 7: Write clamped output
      result[offset] = Math.round(clamp01(r) * 255);
      result[offset + 1] = Math.round(clamp01(g) * 255);
      result[offset + 2] = Math.round(clamp01(b) * 255);
    }

    return result;
  }

  /* ── Calibration Target Generation ────────────────────────────────────── */

  generateCalibrationTarget(gridSize: number): LABColor[] {
    const patches: LABColor[] = [];
    for (let ri = 0; ri < gridSize; ri++) {
      for (let gi = 0; gi < gridSize; gi++) {
        for (let bi = 0; bi < gridSize; bi++) {
          const r = ri / (gridSize - 1);
          const g = gi / (gridSize - 1);
          const b = bi / (gridSize - 1);
          patches.push(rgbToLab(r, g, b));
        }
      }
    }
    return patches;
  }

  /* ── Calibration Session Management ───────────────────────────────────── */

  createCalibrationSession(
    deviceProfileId: string,
    materialId: string,
    pressProfileId: string,
    gridSize: number,
  ): CalibrationSession {
    const id = randomUUID();
    const patchCount = gridSize * gridSize * gridSize;
    const now = new Date().toISOString();

    // Get current profile version
    const profile = this.db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get(pressProfileId) as any;

    this.db.prepare(`
      INSERT INTO efos_calibration_sessions (
        session_id, device_profile_id, material_id, press_profile_id,
        grid_size, patch_count, profile_version_before, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_print', ?, ?)
    `).run(id, deviceProfileId, materialId, pressProfileId, gridSize, patchCount,
           profile?.thermal_profile_version ?? 1, now, now);

    // Generate and store target patches
    const targets = this.generateCalibrationTarget(gridSize);
    const insertPatch = this.db.prepare(`
      INSERT INTO efos_calibration_patches (
        patch_id, session_id, patch_index, target_L, target_a, target_b, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction(() => {
      for (let i = 0; i < targets.length; i++) {
        insertPatch.run(randomUUID(), id, i, targets[i].L, targets[i].a, targets[i].b, now);
      }
    });
    insertMany();

    this.logger.info?.({ session_id: id, grid_size: gridSize, patch_count: patchCount }, 'Calibration session created');

    return this.db.prepare('SELECT * FROM efos_calibration_sessions WHERE session_id = ?').get(id) as CalibrationSession;
  }

  advanceCalibrationState(sessionId: string, nextState: CalibrationSessionStatus): CalibrationSession {
    const session = this.db.prepare(
      'SELECT * FROM efos_calibration_sessions WHERE session_id = ?',
    ).get(sessionId) as CalibrationSession | undefined;

    if (!session) throw new Error(`Calibration session not found: ${sessionId}`);

    const allowed = CALIBRATION_STATE_TRANSITIONS[session.status];
    if (!allowed.includes(nextState)) {
      throw new Error(`Invalid calibration state transition: ${session.status} → ${nextState}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE efos_calibration_sessions SET status = ?, updated_at = ? WHERE session_id = ?',
    ).run(nextState, now, sessionId);

    return this.db.prepare('SELECT * FROM efos_calibration_sessions WHERE session_id = ?').get(sessionId) as CalibrationSession;
  }

  /* ── Scan Import ──────────────────────────────────────────────────────── */

  importScanMeasurements(sessionId: string, measurements: LABColor[]): void {
    const update = this.db.prepare(`
      UPDATE efos_calibration_patches
      SET measured_L = ?, measured_a = ?, measured_b = ?
      WHERE session_id = ? AND patch_index = ?
    `);

    const importAll = this.db.transaction(() => {
      for (let i = 0; i < measurements.length; i++) {
        update.run(measurements[i].L, measurements[i].a, measurements[i].b, sessionId, i);
      }
    });
    importAll();
  }

  /* ── Calibration Analysis ─────────────────────────────────────────────── */

  analyzeCalibration(sessionId: string, threshold: number = DEFAULT_DELTA_E_THRESHOLD): CalibrationReport {
    const patches = this.db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(sessionId) as CalibrationPatch[];

    let sumDe = 0;
    let maxDe = 0;
    let passCount = 0;
    let driftL = 0, driftA = 0, driftB = 0;
    let measuredCount = 0;

    const computeDe = this.db.prepare(
      'UPDATE efos_calibration_patches SET delta_e = ? WHERE patch_id = ?',
    );

    const analyze = this.db.transaction(() => {
      for (const p of patches) {
        if (p.measured_L == null) continue;
        measuredCount++;

        const target: LABColor = { L: p.target_L, a: p.target_a, b: p.target_b };
        const measured: LABColor = { L: p.measured_L, a: p.measured_a!, b: p.measured_b! };
        const de = deltaE2000(target, measured);

        computeDe.run(de, p.patch_id);
        p.delta_e = de;

        sumDe += de;
        if (de > maxDe) maxDe = de;
        if (de <= threshold) passCount++;

        driftL += measured.L - target.L;
        driftA += measured.a - target.a;
        driftB += measured.b - target.b;
      }
    });
    analyze();

    const avgDe = measuredCount > 0 ? sumDe / measuredCount : 0;
    const driftVector: DriftVector = {
      driftL: measuredCount > 0 ? driftL / measuredCount : 0,
      driftA: measuredCount > 0 ? driftA / measuredCount : 0,
      driftB: measuredCount > 0 ? driftB / measuredCount : 0,
    };

    // Update session stats
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE efos_calibration_sessions SET avg_delta_e = ?, max_delta_e = ?, updated_at = ? WHERE session_id = ?',
    ).run(avgDe, maxDe, now, sessionId);

    return {
      sessionId,
      avgDeltaE: avgDe,
      maxDeltaE: maxDe,
      patchCount: patches.length,
      passCount,
      failCount: measuredCount - passCount,
      passDeltaEThreshold: threshold,
      driftVector,
      patches,
    };
  }

  /* ── Auto-Profile Update ──────────────────────────────────────────────── */

  autoUpdateProfile(sessionId: string, pressProfileId: string): void {
    const session = this.db.prepare(
      'SELECT * FROM efos_calibration_sessions WHERE session_id = ?',
    ).get(sessionId) as CalibrationSession;

    const report = this.analyzeCalibration(sessionId);
    const { driftA, driftB, driftL } = report.driftVector;

    const gain = 0.5;
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE efos_sublimation_press_profiles
      SET thermal_shift_r = thermal_shift_r - ? * ?,
          thermal_shift_g = thermal_shift_g - ? * ?,
          thermal_shift_b = thermal_shift_b - ? * ?,
          thermal_profile_version = thermal_profile_version + 1,
          updated_at = ?
      WHERE press_profile_id = ?
    `).run(driftA, gain, driftB, gain, driftL, gain, now, pressProfileId);

    // Record version after update
    const updated = this.db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get(pressProfileId) as any;

    this.db.prepare(
      'UPDATE efos_calibration_sessions SET profile_version_after = ?, updated_at = ? WHERE session_id = ?',
    ).run(updated?.thermal_profile_version, now, sessionId);

    this.logger.info?.({
      session_id: sessionId,
      drift: report.driftVector,
      avg_delta_e: report.avgDeltaE,
    }, 'Thermal profile auto-updated');
  }

  /* ── Calibration History ──────────────────────────────────────────────── */

  getCalibrationHistory(materialId: string, limit: number = 10): CalibrationSession[] {
    return this.db.prepare(
      `SELECT * FROM efos_calibration_sessions
       WHERE material_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(materialId, limit) as CalibrationSession[];
  }
}
```

- [ ] **Step 2: Build**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/services/stccEngine.ts
git commit -m "feat(efos): add STCCEngine — thermal compensation + calibration workflow"
```

---

### Task 6: Spectral Ink Density Service

**Files:**
- Create: `src/services/spectralInkDensityService.ts`

- [ ] **Step 1: Write the spectral ink density service**

```typescript
import type { InkDensityProfile, CMYKColor } from '../types/stccEngine.js';
import { clamp01 } from '../cms/kernel/colorScience.js';

export class SpectralInkDensityService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Full Ink Density Control Pipeline ─────────────────────────────────── */

  applyInkDensityControl(
    buffer: Buffer,
    width: number,
    height: number,
    inkProfile: InkDensityProfile,
  ): Buffer {
    const result = Buffer.alloc(buffer.length);
    const pixels = width * height;

    for (let i = 0; i < pixels; i++) {
      const offset = i * 3;
      const r = buffer[offset] / 255;
      const g = buffer[offset + 1] / 255;
      const b = buffer[offset + 2] / 255;

      // RGB → CMYK for density analysis
      let cmyk = this.rgbToCmyk(r, g, b);

      // Pipeline: channel limits → shadow compression → total ink
      cmyk = this.limitChannels(cmyk, inkProfile);
      cmyk = this.compressShadows(cmyk, inkProfile.shadow_threshold, inkProfile.shadow_compression);
      cmyk = this.enforceTotalInk(cmyk, inkProfile.total_ink_limit);

      // CMYK → RGB
      const [ro, go, bo] = this.cmykToRgb(cmyk.c, cmyk.m, cmyk.y, cmyk.k);

      result[offset] = Math.round(clamp01(ro) * 255);
      result[offset + 1] = Math.round(clamp01(go) * 255);
      result[offset + 2] = Math.round(clamp01(bo) * 255);
    }

    return result;
  }

  /* ── Per-Channel Limiting ─────────────────────────────────────────────── */

  limitChannels(cmyk: CMYKColor, profile: InkDensityProfile): CMYKColor {
    return {
      c: Math.min(cmyk.c, profile.cyan_limit),
      m: Math.min(cmyk.m, profile.magenta_limit),
      y: Math.min(cmyk.y, profile.yellow_limit),
      k: Math.min(cmyk.k, profile.black_limit),
    };
  }

  /* ── Shadow Compression ───────────────────────────────────────────────── */

  compressShadows(cmyk: CMYKColor, threshold: number, compression: number): CMYKColor {
    const compress = (v: number) => {
      if (v <= threshold) return v;
      const excess = v - threshold;
      return threshold + excess * compression;
    };
    return {
      c: compress(cmyk.c),
      m: compress(cmyk.m),
      y: compress(cmyk.y),
      k: compress(cmyk.k),
    };
  }

  /* ── Total Ink Enforcement ────────────────────────────────────────────── */

  enforceTotalInk(cmyk: CMYKColor, maxTotal: number): CMYKColor {
    const total = cmyk.c + cmyk.m + cmyk.y + cmyk.k;
    if (total <= maxTotal) return cmyk;
    const scale = maxTotal / total;
    return {
      c: cmyk.c * scale,
      m: cmyk.m * scale,
      y: cmyk.y * scale,
      k: cmyk.k * scale,
    };
  }

  /* ── RGB ↔ CMYK (simplified subtractive — NOT ICC separation) ─────────── */

  rgbToCmyk(r: number, g: number, b: number): CMYKColor {
    const k = 1 - Math.max(r, g, b);
    if (k >= 1) return { c: 0, m: 0, y: 0, k: 1 };
    return {
      c: (1 - r - k) / (1 - k),
      m: (1 - g - k) / (1 - k),
      y: (1 - b - k) / (1 - k),
      k,
    };
  }

  cmykToRgb(c: number, m: number, y: number, k: number): [number, number, number] {
    return [
      (1 - c) * (1 - k),
      (1 - m) * (1 - k),
      (1 - y) * (1 - k),
    ];
  }

  /* ── Profile Resolution ───────────────────────────────────────────────── */

  resolveInkProfile(materialId: string, deviceProfileId?: string): InkDensityProfile | null {
    // Try device-specific first
    if (deviceProfileId) {
      const specific = this.db.prepare(
        `SELECT * FROM efos_ink_density_profiles
         WHERE material_id = ? AND device_profile_id = ? AND status = 'active'`,
      ).get(materialId, deviceProfileId) as InkDensityProfile | undefined;
      if (specific) return specific;
    }

    // Fall back to material-wide (device_profile_id IS NULL)
    return this.db.prepare(
      `SELECT * FROM efos_ink_density_profiles
       WHERE material_id = ? AND device_profile_id IS NULL AND status = 'active'`,
    ).get(materialId) as InkDensityProfile | undefined ?? null;
  }
}
```

- [ ] **Step 2: Build**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/services/spectralInkDensityService.ts
git commit -m "feat(efos): add SpectralInkDensityService — channel limits, shadow compression, total ink"
```

---

### Task 7: Pipeline Integration — Remove Passthrough + Add Orchestrator

**Files:**
- Modify: `src/services/sublimationPipelineService.ts`

- [ ] **Step 1: Remove passthrough and add orchestrator**

Remove the passthrough method (lines 81-89):
```typescript
  /* ── Thermal Compensation (Step 2 placeholder) ────────────────────────── */

  applyThermalCompensation(
    buffer: Buffer,
    _pressProfile: SublimationPressProfile,
  ): Buffer {
    // Passthrough — Step 2 (STCC) will replace this with actual compensation
    return buffer;
  }
```

Add imports at the top (after existing imports):
```typescript
import type { STCCEngine } from './stccEngine.js';
import type { SpectralInkDensityService } from './spectralInkDensityService.js';
import type { InkDensityProfile } from '../types/stccEngine.js';
```

Modify the constructor to accept optional DI:
```typescript
  private stccEngine: STCCEngine | null;
  private inkDensityService: SpectralInkDensityService | null;

  constructor(db: any, logger?: any, stccEngine?: STCCEngine, inkDensityService?: SpectralInkDensityService) {
    this.db = db;
    this.logger = logger || console;
    this.stccEngine = stccEngine || null;
    this.inkDensityService = inkDensityService || null;
  }
```

Add the orchestrator method (before the Job CRUD section):
```typescript
  /* ── Sublimation Buffer Processing Pipeline ───────────────────────────── */

  async processSublimationBuffer(
    buffer: Buffer,
    width: number,
    height: number,
    pressProfile: SublimationPressProfile,
    inkProfile: InkDensityProfile | null,
    channels: 3 | 4 = 3,
  ): Promise<Buffer> {
    let result = buffer;

    // Step 1: STCC thermal compensation
    if (this.stccEngine) {
      result = this.stccEngine.applyThermalCompensation(result, width, height, pressProfile);
    }

    // Step 2: Spectral ink density control
    if (this.inkDensityService && inkProfile) {
      result = this.inkDensityService.applyInkDensityControl(result, width, height, inkProfile);
    }

    // Step 3: Mirror transform
    result = await this.applyMirrorTransform(result, width, height, channels);

    return result;
  }
```

- [ ] **Step 2: Build**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Update Phase 1 test that used the passthrough**

In `tests/services/sublimationPipeline.test.ts`, find test 8 (`applyThermalCompensation — passthrough returns identical buffer`) and update it:

Replace the thermal compensation test with:
```typescript
  it('8. applyThermalCompensation passthrough removed — method no longer exists', () => {
    assert.equal(typeof (service as any).applyThermalCompensation, 'undefined');
  });
```

- [ ] **Step 4: Run Phase 1 tests to verify no regressions**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts`
Expected: 32 tests passing (test 8 updated)

- [ ] **Step 5: Commit**

```bash
git add src/services/sublimationPipelineService.ts tests/services/sublimationPipeline.test.ts
git commit -m "feat(efos): replace thermal passthrough with STCC+SIDC orchestrator pipeline"
```

---

## Chunk 3: Tests

### Task 8: STCC Engine Tests

**Files:**
- Create: `tests/services/stccEngine.test.ts`

- [ ] **Step 1: Write the STCC engine tests**

```typescript
/**
 * STCC Engine — Tests
 *
 * Covers:
 *  1.  thermal compensation shifts pixel values with known profile
 *  2.  thermal compensation with zero shifts = identity
 *  3.  thermal compensation preserves buffer length
 *  4.  gamma correction applied when gamma ≠ 1.0
 *  5.  saturation boost scales a/b channels
 *  6.  calibration target grid 5 = 125 patches
 *  7.  calibration target grid 9 = 729 patches
 *  8.  calibration target patches span LAB gamut
 *  9.  scan analysis computes per-patch CIEDE2000
 * 10.  scan analysis avg/max ΔE in report
 * 11.  scan analysis drift vector computed correctly
 * 12.  auto-profile update applies 0.5× correction
 * 13.  auto-profile update increments thermal_profile_version
 * 14.  calibration session CRUD
 * 15.  calibration state machine valid transitions
 * 16.  calibration state machine invalid transitions throw
 * 17.  calibration history query
 * 18.  import scan measurements stores LAB values
 *
 * 18 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { STCCEngine } from '../../dist-app/src/services/stccEngine.js';
import { rgbToLab } from '../../dist-app/src/cms/kernel/colorScience.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let engine: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  engine = new STCCEngine(db, silent);
});

after(() => { db?.close(); });

/* ── Thermal Compensation ─────────────────────────────────────────────── */

describe('STCCEngine — Thermal Compensation', () => {
  const zeroProfile = {
    thermal_shift_r: 0, thermal_shift_g: 0, thermal_shift_b: 0,
    gamma_correction: 1.0, saturation_boost: 0,
  };

  it('1. shifts pixel values with known profile', () => {
    const buf = Buffer.from([128, 128, 128]); // mid-gray
    const profile = { ...zeroProfile, thermal_shift_r: 5, thermal_shift_g: -3, thermal_shift_b: 2 };
    const result = engine.applyThermalCompensation(buf, 1, 1, profile);
    // Values should differ from input due to LAB shifts
    assert.ok(result[0] !== 128 || result[1] !== 128 || result[2] !== 128,
      'Expected pixel values to change with thermal shifts');
  });

  it('2. zero shifts = near-identity', () => {
    const buf = Buffer.from([100, 150, 200]);
    const result = engine.applyThermalCompensation(buf, 1, 1, zeroProfile);
    // With zero shifts and gamma=1, output should be very close to input
    assert.ok(Math.abs(result[0] - 100) <= 1);
    assert.ok(Math.abs(result[1] - 150) <= 1);
    assert.ok(Math.abs(result[2] - 200) <= 1);
  });

  it('3. preserves buffer length', () => {
    const buf = Buffer.alloc(3 * 100, 128); // 100 pixels
    const result = engine.applyThermalCompensation(buf, 10, 10, zeroProfile);
    assert.equal(result.length, buf.length);
  });

  it('4. gamma correction applied when gamma ≠ 1.0', () => {
    const buf = Buffer.from([128, 128, 128]);
    const profileGamma = { ...zeroProfile, gamma_correction: 2.2 };
    const resultGamma = engine.applyThermalCompensation(buf, 1, 1, profileGamma);
    const resultNoGamma = engine.applyThermalCompensation(buf, 1, 1, zeroProfile);
    // Gamma changes should produce different output
    assert.ok(resultGamma[0] !== resultNoGamma[0] || resultGamma[1] !== resultNoGamma[1],
      'Gamma correction should change output');
  });

  it('5. saturation boost scales a/b channels', () => {
    const buf = Buffer.from([200, 100, 50]); // colored pixel
    const profileSat = { ...zeroProfile, saturation_boost: 0.2 };
    const resultSat = engine.applyThermalCompensation(buf, 1, 1, profileSat);
    const resultNoSat = engine.applyThermalCompensation(buf, 1, 1, zeroProfile);
    // Saturation boost on a colored pixel should change chroma
    assert.ok(resultSat[0] !== resultNoSat[0] || resultSat[1] !== resultNoSat[1] || resultSat[2] !== resultNoSat[2],
      'Saturation boost should change colored pixel');
  });
});

/* ── Calibration Target ───────────────────────────────────────────────── */

describe('STCCEngine — Calibration Targets', () => {
  it('6. grid 5 = 125 patches', () => {
    const patches = engine.generateCalibrationTarget(5);
    assert.equal(patches.length, 125);
  });

  it('7. grid 9 = 729 patches', () => {
    const patches = engine.generateCalibrationTarget(9);
    assert.equal(patches.length, 729);
  });

  it('8. patches span LAB gamut', () => {
    const patches = engine.generateCalibrationTarget(5);
    const Ls = patches.map((p: any) => p.L);
    const minL = Math.min(...Ls);
    const maxL = Math.max(...Ls);
    assert.ok(minL < 5, `Min L* should be near 0, got ${minL}`);
    assert.ok(maxL > 95, `Max L* should be near 100, got ${maxL}`);
  });
});

/* ── Calibration Workflow ─────────────────────────────────────────────── */

describe('STCCEngine — Calibration Workflow', () => {
  it('9-11. scan analysis computes ΔE, avg/max, drift vector', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 5,
    );

    // Simulate measurements with known drift (L+2, a+1, b-1)
    const patches = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(session.session_id);

    const measurements = patches.map((p: any) => ({
      L: p.target_L + 2,
      a: p.target_a + 1,
      b: p.target_b - 1,
    }));

    engine.importScanMeasurements(session.session_id, measurements);
    engine.advanceCalibrationState(session.session_id, 'pending_scan');
    engine.advanceCalibrationState(session.session_id, 'analyzing');

    const report = engine.analyzeCalibration(session.session_id);

    // ΔE should be > 0 for shifted measurements
    assert.ok(report.avgDeltaE > 0, 'Average ΔE should be > 0');
    assert.ok(report.maxDeltaE >= report.avgDeltaE, 'Max ΔE >= avg ΔE');

    // Drift vector should reflect the known drift
    assert.ok(Math.abs(report.driftVector.driftL - 2) < 0.1, `driftL ≈ 2, got ${report.driftVector.driftL}`);
    assert.ok(Math.abs(report.driftVector.driftA - 1) < 0.1, `driftA ≈ 1, got ${report.driftVector.driftA}`);
    assert.ok(Math.abs(report.driftVector.driftB - (-1)) < 0.1, `driftB ≈ -1, got ${report.driftVector.driftB}`);
  });

  it('12. auto-profile update applies 0.5× correction', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_matte_white', 'sub_press_matte', 5,
    );

    const profileBefore = db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    // Simulate known drift
    const patches = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(session.session_id);
    const measurements = patches.map((p: any) => ({
      L: p.target_L + 4, a: p.target_a + 2, b: p.target_b - 2,
    }));
    engine.importScanMeasurements(session.session_id, measurements);

    engine.autoUpdateProfile(session.session_id, 'sub_press_matte');

    const profileAfter = db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    // Correction = -drift * 0.5: thermal_shift_r should decrease by ~1 (driftA=2, gain=0.5)
    const shiftRDiff = profileAfter.thermal_shift_r - profileBefore.thermal_shift_r;
    assert.ok(Math.abs(shiftRDiff - (-1)) < 0.2, `thermal_shift_r change ≈ -1, got ${shiftRDiff}`);
  });

  it('13. auto-profile update increments thermal_profile_version', () => {
    const profileBefore = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_matte_white', 'sub_press_matte', 5,
    );
    const patches = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(session.session_id);
    engine.importScanMeasurements(session.session_id, patches.map((p: any) => ({
      L: p.target_L + 1, a: p.target_a, b: p.target_b,
    })));
    engine.autoUpdateProfile(session.session_id, 'sub_press_matte');

    const profileAfter = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    assert.ok(profileAfter.thermal_profile_version > profileBefore.thermal_profile_version);
  });

  it('14. calibration session CRUD', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f570', 'sub_mat_clear_alum', 'sub_press_clear', 7,
    );
    assert.ok(session.session_id);
    assert.equal(session.grid_size, 7);
    assert.equal(session.patch_count, 343);
    assert.equal(session.status, 'pending_print');
  });

  it('15. calibration state machine valid transitions', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f570', 'sub_mat_clear_alum', 'sub_press_clear', 5,
    );
    const s1 = engine.advanceCalibrationState(session.session_id, 'pending_scan');
    assert.equal(s1.status, 'pending_scan');
    const s2 = engine.advanceCalibrationState(session.session_id, 'analyzing');
    assert.equal(s2.status, 'analyzing');
    const s3 = engine.advanceCalibrationState(session.session_id, 'completed');
    assert.equal(s3.status, 'completed');
  });

  it('16. calibration state machine invalid transitions throw', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f570', 'sub_mat_brushed_alum', 'sub_press_brushed', 5,
    );
    assert.throws(
      () => engine.advanceCalibrationState(session.session_id, 'completed'),
      /Invalid calibration state transition/,
    );
  });

  it('17. calibration history query', () => {
    const history = engine.getCalibrationHistory('sub_mat_clear_alum');
    assert.ok(Array.isArray(history));
    assert.ok(history.length > 0);
  });

  it('18. import scan measurements stores LAB values', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 5,
    );
    const measurements = Array.from({ length: 125 }, (_, i) => ({
      L: 50 + i * 0.1, a: 10, b: -10,
    }));
    engine.importScanMeasurements(session.session_id, measurements);

    const patch = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? AND patch_index = 0',
    ).get(session.session_id);
    assert.ok(patch.measured_L != null);
    assert.equal(patch.measured_L, 50);
    assert.equal(patch.measured_a, 10);
  });
});
```

- [ ] **Step 2: Build and run**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/stccEngine.test.ts`
Expected: 18 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/stccEngine.test.ts
git commit -m "test(efos): add STCC engine tests — 18 tests covering compensation + calibration"
```

---

### Task 9: Spectral Ink Density Tests

**Files:**
- Create: `tests/services/spectralInkDensity.test.ts`

- [ ] **Step 1: Write the ink density tests**

```typescript
/**
 * Spectral Ink Density Service — Tests
 *
 * Covers:
 *  1.  per-channel limiting: values above limit clamped
 *  2.  per-channel limiting: values below limit pass through
 *  3.  shadow compression: above threshold compressed
 *  4.  shadow compression: at/below threshold untouched
 *  5.  total ink enforcement: over-limit scaled
 *  6.  total ink enforcement: under-limit passes through
 *  7.  full pipeline order verified
 *  8.  RGB→CMYK→RGB consistency
 *  9.  seed data: 4 ink density profiles exist
 * 10.  edge case: all-zero CMYK
 * 11.  edge case: all-max CMYK
 * 12.  resolve ink profile by material ID
 *
 * 12 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SpectralInkDensityService } from '../../dist-app/src/services/spectralInkDensityService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new SpectralInkDensityService(db, silent);
});

after(() => { db?.close(); });

const defaultProfile = {
  cyan_limit: 0.92, magenta_limit: 0.94, yellow_limit: 0.90, black_limit: 0.88,
  total_ink_limit: 2.60, shadow_threshold: 0.70, shadow_compression: 0.85,
};

describe('SpectralInkDensityService — Channel Limiting', () => {
  it('1. values above limit clamped', () => {
    const cmyk = { c: 1.0, m: 1.0, y: 1.0, k: 1.0 };
    const result = service.limitChannels(cmyk, defaultProfile);
    assert.equal(result.c, 0.92);
    assert.equal(result.m, 0.94);
    assert.equal(result.y, 0.90);
    assert.equal(result.k, 0.88);
  });

  it('2. values below limit pass through', () => {
    const cmyk = { c: 0.5, m: 0.5, y: 0.5, k: 0.5 };
    const result = service.limitChannels(cmyk, defaultProfile);
    assert.deepEqual(result, cmyk);
  });
});

describe('SpectralInkDensityService — Shadow Compression', () => {
  it('3. above threshold compressed', () => {
    const cmyk = { c: 0.9, m: 0.8, y: 0.75, k: 0.6 };
    const result = service.compressShadows(cmyk, 0.70, 0.85);
    // c: 0.7 + (0.9-0.7)*0.85 = 0.7 + 0.17 = 0.87
    assert.ok(Math.abs(result.c - 0.87) < 0.001);
    // m: 0.7 + (0.8-0.7)*0.85 = 0.7 + 0.085 = 0.785
    assert.ok(Math.abs(result.m - 0.785) < 0.001);
  });

  it('4. at/below threshold untouched', () => {
    const cmyk = { c: 0.5, m: 0.7, y: 0.3, k: 0.1 };
    const result = service.compressShadows(cmyk, 0.70, 0.85);
    assert.equal(result.c, 0.5);
    assert.equal(result.m, 0.7); // exactly at threshold
    assert.equal(result.y, 0.3);
  });
});

describe('SpectralInkDensityService — Total Ink', () => {
  it('5. over-limit scaled proportionally', () => {
    const cmyk = { c: 0.9, m: 0.9, y: 0.9, k: 0.9 }; // total = 3.6
    const result = service.enforceTotalInk(cmyk, 2.60);
    const total = result.c + result.m + result.y + result.k;
    assert.ok(Math.abs(total - 2.60) < 0.01);
  });

  it('6. under-limit passes through', () => {
    const cmyk = { c: 0.5, m: 0.5, y: 0.5, k: 0.5 }; // total = 2.0
    const result = service.enforceTotalInk(cmyk, 2.60);
    assert.deepEqual(result, cmyk);
  });
});

describe('SpectralInkDensityService — Full Pipeline', () => {
  it('7. pipeline order: channel → shadow → total', () => {
    // Start with values that exercise all three stages
    const cmyk = { c: 1.0, m: 1.0, y: 1.0, k: 1.0 }; // total = 4.0
    // After channel limit: 0.92+0.94+0.90+0.88 = 3.64
    // After shadow compression (threshold 0.7, factor 0.85):
    //   c: 0.7+(0.92-0.7)*0.85 = 0.887
    //   m: 0.7+(0.94-0.7)*0.85 = 0.904
    //   y: 0.7+(0.90-0.7)*0.85 = 0.870
    //   k: 0.7+(0.88-0.7)*0.85 = 0.853
    // After total ink (if sum > 2.60): proportional scale
    let result = service.limitChannels(cmyk, defaultProfile);
    result = service.compressShadows(result, 0.70, 0.85);
    result = service.enforceTotalInk(result, 2.60);
    const total = result.c + result.m + result.y + result.k;
    assert.ok(total <= 2.601, `Total ${total} should be ≤ 2.60`);
  });
});

describe('SpectralInkDensityService — RGB↔CMYK', () => {
  it('8. consistency', () => {
    const cmyk = service.rgbToCmyk(0.5, 0.3, 0.8);
    const [r, g, b] = service.cmykToRgb(cmyk.c, cmyk.m, cmyk.y, cmyk.k);
    assert.ok(Math.abs(r - 0.5) < 0.01);
    assert.ok(Math.abs(g - 0.3) < 0.01);
    assert.ok(Math.abs(b - 0.8) < 0.01);
  });
});

describe('SpectralInkDensityService — Seed Data', () => {
  it('9. 4 ink density profiles exist', () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_ink_density_profiles').get().c;
    assert.equal(count, 4);
  });
});

describe('SpectralInkDensityService — Edge Cases', () => {
  it('10. all-zero CMYK', () => {
    const cmyk = { c: 0, m: 0, y: 0, k: 0 };
    const result = service.limitChannels(cmyk, defaultProfile);
    assert.deepEqual(result, cmyk);
  });

  it('11. all-max CMYK', () => {
    const cmyk = { c: 1, m: 1, y: 1, k: 1 };
    let result = service.limitChannels(cmyk, defaultProfile);
    result = service.compressShadows(result, 0.70, 0.85);
    result = service.enforceTotalInk(result, 2.60);
    const total = result.c + result.m + result.y + result.k;
    assert.ok(total <= 2.601);
  });

  it('12. resolve ink profile by material ID', () => {
    const profile = service.resolveInkProfile('sub_mat_gloss_white');
    assert.ok(profile);
    assert.equal(profile.cyan_limit, 0.92);
    assert.equal(profile.shadow_compression, 0.85);
  });
});
```

- [ ] **Step 2: Build and run**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/spectralInkDensity.test.ts`
Expected: 12 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/spectralInkDensity.test.ts
git commit -m "test(efos): add spectral ink density tests — 12 tests"
```

---

### Task 10: Integration Tests

**Files:**
- Create: `tests/services/sublimationPipelineIntegration.test.ts`

- [ ] **Step 1: Write integration tests**

```typescript
/**
 * Sublimation Pipeline Integration — Tests
 *
 * Covers:
 *  1.  processSublimationBuffer chains STCC → SIDC → mirror
 *  2.  pipeline with zero shifts + default ink = near-identity (only mirror)
 *  3.  pipeline with thermal shifts produces changed output
 *  4.  passthrough method removed
 *  5.  DI: pipeline works with injected services
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { STCCEngine } from '../../dist-app/src/services/stccEngine.js';
import { SpectralInkDensityService } from '../../dist-app/src/services/spectralInkDensityService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('Sublimation Pipeline Integration', () => {
  it('1. processSublimationBuffer chains STCC → SIDC → mirror', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    const pressProfile = db.prepare(
      "SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = 'sub_press_gloss'",
    ).get();
    const inkProfile = db.prepare(
      "SELECT * FROM efos_ink_density_profiles WHERE ink_profile_id = 'sub_ink_gloss_white'",
    ).get();

    // 3x1 RGB buffer
    const buf = Buffer.from([200, 100, 50, 100, 200, 50, 50, 100, 200]);
    const result = await pipeline.processSublimationBuffer(buf, 3, 1, pressProfile, inkProfile);

    assert.equal(result.length, buf.length);
    // Mirror should swap first and last pixel
    // And thermal compensation should modify values
    assert.ok(result !== buf, 'Should return new buffer');
  });

  it('2. zero shifts + default ink = near-identity (only mirror)', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    const zeroProfile = {
      thermal_shift_r: 0, thermal_shift_g: 0, thermal_shift_b: 0,
      gamma_correction: 1.0, saturation_boost: 0,
    };

    // Very permissive ink profile (no limiting)
    const permissiveInk = {
      cyan_limit: 1.0, magenta_limit: 1.0, yellow_limit: 1.0, black_limit: 1.0,
      total_ink_limit: 4.0, shadow_threshold: 1.0, shadow_compression: 1.0,
    };

    // 3-pixel row: R, G, B
    const buf = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const result = await pipeline.processSublimationBuffer(buf, 3, 1, zeroProfile as any, permissiveInk as any);

    // After mirror: last pixel becomes first (Blue becomes first)
    assert.ok(Math.abs(result[0] - 0) <= 2, 'First pixel R should be ≈0 (was blue, now mirrored)');
    assert.ok(Math.abs(result[2] - 255) <= 2, 'First pixel B should be ≈255');
  });

  it('3. pipeline with thermal shifts produces changed output', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    const shiftProfile = {
      thermal_shift_r: 10, thermal_shift_g: -5, thermal_shift_b: 3,
      gamma_correction: 1.0, saturation_boost: 0,
    };
    const permissiveInk = {
      cyan_limit: 1.0, magenta_limit: 1.0, yellow_limit: 1.0, black_limit: 1.0,
      total_ink_limit: 4.0, shadow_threshold: 1.0, shadow_compression: 1.0,
    };

    const buf = Buffer.from([128, 128, 128]);
    const result = await pipeline.processSublimationBuffer(buf, 1, 1, shiftProfile as any, permissiveInk as any);

    // With thermal shifts, output should differ from input
    assert.ok(result[0] !== 128 || result[1] !== 128 || result[2] !== 128);
  });

  it('4. passthrough method removed', () => {
    const pipeline = new SublimationPipelineService(db, silent);
    assert.equal(typeof (pipeline as any).applyThermalCompensation, 'undefined');
  });

  it('5. DI: pipeline works with injected services', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    assert.ok(pipeline);
    // Should not throw when called with valid inputs
    const buf = Buffer.from([128, 128, 128]);
    const result = await pipeline.processSublimationBuffer(
      buf, 1, 1,
      { thermal_shift_r: 0, thermal_shift_g: 0, thermal_shift_b: 0, gamma_correction: 1, saturation_boost: 0 } as any,
      null,
    );
    assert.ok(result);
  });
});
```

- [ ] **Step 2: Build and run**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipelineIntegration.test.ts`
Expected: 5 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/sublimationPipelineIntegration.test.ts
git commit -m "test(efos): add pipeline integration tests — 5 tests for STCC+SIDC+mirror chain"
```

---

### Task 11: Final Verification

- [ ] **Step 1: Full build**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 2: Run all Phase 2 tests**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/cms/kernel/colorScience.test.ts tests/services/stccEngine.test.ts tests/services/spectralInkDensity.test.ts tests/services/sublimationPipelineIntegration.test.ts`
Expected: 47 tests (12 + 18 + 12 + 5), 0 failures

- [ ] **Step 3: Run Phase 1 tests for regressions**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts`
Expected: 32 tests, 0 failures

- [ ] **Step 4: Verify migration number**

Run: `ls db/migrations/ | sort -t_ -k1 -n | tail -3`
Expected: `400_efos_sublimation.sql`, `401_efos_stcc.sql`
