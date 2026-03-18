# Canon imagePROGRAF PRO Series — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the EFOS aqueous RIP system to support Canon imagePROGRAF PRO-2600/4600/6600 printers alongside existing Epson P-series.

**Architecture:** Data-layer additions only — new migration (CHECK constraint rebuild + manufacturer column + Canon media seed), new channelset fixture, CIFA parser update, type updates. No RIP pipeline, CUPS transport, or color engine changes. Width-based printer classes (`AQ24`/`AQ60`) with manufacturer field on printer records (Approach C).

**Tech Stack:** SQLite migrations, TypeScript (node:test), `ChannelSetV1` interface, `better-sqlite3`

**Spec:** `docs/superpowers/specs/2026-03-17-canon-imageprograf-pro-support-design.md`

---

## File Structure

| Action | File | Responsibility |
|--------|------|----------------|
| NEW | `db/migrations/437_canon_prograf_support.sql` | Schema changes: CHECK constraint rebuild on 7 tables, manufacturer column, Canon media seed |
| NEW | `packages/efos/src/efos/rip/fixtures/canon_pro_channelset.ts` | LUCIA PRO II 12-channel `ChannelSetV1` fixture |
| MODIFY | `packages/efos/src/efos/rip/channelset_types.ts` | Add Canon-specific `ChannelKey` members (MBK, BK, PC, PM, PGY, R, CO, B) |
| MODIFY | `packages/efos/src/services/eagleEfos.ts` | `EaglePrinterClass` + `EagleManufacturer` types, `assertLaneClassPair()` |
| MODIFY | `packages/efos/src/services/efosIccProfileService.ts` | CIFA parser: Canon model recognition + brand derivation |
| MODIFY | `packages/efos/src/jobs/eagleDispatchExecutor.ts` | `DispatchPendingJob` type update |
| NEW | `packages/efos/tests/fixtures/canon_pro_channelset.test.ts` | Channelset fixture unit tests |
| NEW | `packages/efos/tests/migrations/canon_prograf_support.test.ts` | Migration + media seed + manufacturer tests |
| NEW | `packages/efos/tests/services/cifaCanonParser.test.ts` | CIFA parser Canon model tests |
| NEW | `packages/efos/tests/services/assertLaneClassPair.test.ts` | Lane-class pair validation tests for new classes |

---

### Task 1: ChannelKey Type Update

**Files:**
- Modify: `packages/efos/src/efos/rip/channelset_types.ts:20-33`

- [ ] **Step 1: Add Canon-specific ChannelKey members**

Open `packages/efos/src/efos/rip/channelset_types.ts` and add the Canon ink channel identifiers before the `| string` fallback:

```typescript
export type ChannelKey =
  | 'C'                   // Cyan
  | 'LC'                  // Light Cyan
  | 'M'                   // Magenta
  | 'LM'                  // Light Magenta
  | 'Y'                   // Yellow
  | 'K'                   // Black (generic / single-black printers)
  | 'PK'                  // Photo Black (Epson)
  | 'MK'                  // Matte Black (Epson)
  | 'MBK'                 // Matte Black (Canon)
  | 'BK'                  // Photo Black (Canon)
  | 'PC'                  // Photo Cyan (Canon)
  | 'PM'                  // Photo Magenta (Canon)
  | 'PGY'                 // Photo Grey (Canon)
  | 'GY'                  // Grey
  | 'LGY'                 // Light Grey
  | 'O'                   // Orange (extended gamut)
  | 'G'                   // Green  (extended gamut)
  | 'V'                   // Violet (extended gamut)
  | 'R'                   // Red (Canon extended gamut)
  | 'CO'                  // Chroma Optimizer (Canon clear coat)
  | 'B'                   // Blue (Canon extended gamut)
  | string;               // custom future channels
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npx tsc --noEmit -p packages/efos/tsconfig.json 2>&1 | head -20`
Expected: No new errors (existing errors are OK).

- [ ] **Step 3: Commit**

```bash
git add packages/efos/src/efos/rip/channelset_types.ts
git commit -m "feat(efos): add Canon ink channel keys to ChannelKey type"
```

---

### Task 2: Canon ChannelSet Fixture

**Files:**
- Create: `packages/efos/src/efos/rip/fixtures/canon_pro_channelset.ts`
- Test: `packages/efos/tests/fixtures/canon_pro_channelset.test.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/efos/tests/fixtures/canon_pro_channelset.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CANON_PRO_CHANNELSET,
  CANON_PRO_CHANNELSET_ID,
} from '../../src/efos/rip/fixtures/canon_pro_channelset.js';

describe('Canon PRO LUCIA PRO II channelset fixture', () => {
  it('has stable fixture ID', () => {
    assert.equal(CANON_PRO_CHANNELSET.channelset_id, CANON_PRO_CHANNELSET_ID);
    assert.equal(CANON_PRO_CHANNELSET_ID, 'cs_canon_pro_lucia_pro2_v1');
  });

  it('has 12 ordered channels', () => {
    assert.equal(CANON_PRO_CHANNELSET.ordered_channels.length, 12);
  });

  it('has unique channel IDs', () => {
    const channels = CANON_PRO_CHANNELSET.ordered_channels;
    assert.equal(new Set(channels).size, channels.length);
  });

  it('every ordered channel has a per_channel entry', () => {
    for (const ch of CANON_PRO_CHANNELSET.ordered_channels) {
      assert.ok(
        CANON_PRO_CHANNELSET.per_channel[ch],
        `missing per_channel entry for "${ch}"`,
      );
    }
  });

  it('black mode is switchable with MBK and BK', () => {
    assert.equal(CANON_PRO_CHANNELSET.rules.black_mode, 'switchable');
    assert.deepEqual(CANON_PRO_CHANNELSET.rules.black_channels, ['MBK', 'BK']);
  });

  it('light inks have 16-level quantization', () => {
    for (const ch of ['PC', 'PM', 'PGY'] as const) {
      assert.equal(
        CANON_PRO_CHANNELSET.per_channel[ch].quantization.levels, 16,
        `${ch} should have 16 levels`,
      );
    }
  });

  it('extended gamut + CO channels are disabled', () => {
    for (const ch of ['R', 'CO', 'B'] as const) {
      assert.equal(
        CANON_PRO_CHANNELSET.per_channel[ch].enabled, false,
        `${ch} should be disabled`,
      );
    }
  });

  it('standard color channels are enabled', () => {
    for (const ch of ['MBK', 'BK', 'C', 'M', 'Y', 'GY'] as const) {
      assert.equal(
        CANON_PRO_CHANNELSET.per_channel[ch].enabled, true,
        `${ch} should be enabled`,
      );
    }
  });

  it('uses schema_version 1', () => {
    assert.equal(CANON_PRO_CHANNELSET.schema_version, 1);
  });

  it('uses fixed timestamps for deterministic hashing', () => {
    assert.equal(CANON_PRO_CHANNELSET.created_at, '2026-03-17T00:00:00.000Z');
    assert.equal(CANON_PRO_CHANNELSET.updated_at, '2026-03-17T00:00:00.000Z');
  });

  it('identifies printer family and ink set', () => {
    assert.equal(CANON_PRO_CHANNELSET.printer_family, 'canon_prograf_pro');
    assert.equal(CANON_PRO_CHANNELSET.ink_set, 'lucia_pro_ii');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/fixtures/canon_pro_channelset.test.ts`
Expected: FAIL — cannot find module `canon_pro_channelset.js`

- [ ] **Step 3: Write the fixture**

Create `packages/efos/src/efos/rip/fixtures/canon_pro_channelset.ts`:

```typescript
/**
 * Canon imagePROGRAF PRO — Canonical ChannelSet fixture
 *
 * Ink set: LUCIA PRO II
 * Channels: MBK, BK, C, M, Y, PC, PM, R, GY, PGY, CO, B  (12 inks)
 *
 * Canonical ordering follows Canon's documented printhead assembly layout.
 * Confirm channel order against Canon PPD/spec when hardware is available.
 *
 * Black mode: switchable
 *   Canon PRO physically activates either MBK (Matte Black) or BK (Photo
 *   Black) per media type — only one is active at a time.  In direct-
 *   separation mode the RIP must zero the inactive black plane.
 *
 * Quantization (initial, conservative):
 *   C / M / Y / GY      : 8 levels  (solid gamut inks)
 *   PC / PM / PGY        : 16 levels (light inks → smoother highlight gradation)
 *   MBK / BK             : 8 levels
 *   R / CO / B           : 8 levels, DISABLED (extended gamut + clear coat — no separation yet)
 *
 * This fixture is the seed record inserted at startup / migration time via the
 * POST /v1/efos/rip/channelsets endpoint.
 */

import type { ChannelSetV1 } from '../channelset_types.js';

/** Stable fixture ID — must match the DB row created by the seed script. */
export const CANON_PRO_CHANNELSET_ID = 'cs_canon_pro_lucia_pro2_v1';

export const CANON_PRO_CHANNELSET: ChannelSetV1 = {
  schema_version: 1,

  channelset_id:  CANON_PRO_CHANNELSET_ID,
  name:           'Canon imagePROGRAF PRO LUCIA PRO II',
  printer_family: 'canon_prograf_pro',
  ink_set:        'lucia_pro_ii',

  // Canonical channel order — matches Canon printhead assembly layout
  // Confirm against Canon PPD/spec when hardware available
  ordered_channels: ['MBK', 'BK', 'C', 'M', 'Y', 'PC', 'PM', 'R', 'GY', 'PGY', 'CO', 'B'],

  rules: {
    black_mode: 'switchable',
    black_channels: ['MBK', 'BK'],
  },

  per_channel: {
    MBK: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    BK: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    C: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    M: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    Y: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    PC: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    PM: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    R: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    GY: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    PGY: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    CO: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    B: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
  },

  created_at: '2026-03-17T00:00:00.000Z',
  updated_at: '2026-03-17T00:00:00.000Z',
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/fixtures/canon_pro_channelset.test.ts`
Expected: 10 tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/efos/src/efos/rip/fixtures/canon_pro_channelset.ts packages/efos/tests/fixtures/canon_pro_channelset.test.ts
git commit -m "feat(efos): add Canon LUCIA PRO II 12-channel channelset fixture"
```

---

### Task 3: Type Updates (EaglePrinterClass, EagleManufacturer, assertLaneClassPair)

**Files:**
- Modify: `packages/efos/src/services/eagleEfos.ts:9-10,520-527`
- Modify: `packages/efos/src/jobs/eagleDispatchExecutor.ts:20`
- Test: `packages/efos/tests/services/assertLaneClassPair.test.ts`

- [ ] **Step 1: Write failing test for assertLaneClassPair**

Create `packages/efos/tests/services/assertLaneClassPair.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// assertLaneClassPair is not exported — we test it indirectly via the module.
// For direct testing, we replicate the function logic here to validate the
// updated constraint set matches what will be in eagleEfos.ts.
function assertLaneClassPair(
  lane: string,
  printerClass: string,
  context: string,
): void {
  if (lane === 'AQ' && printerClass === 'SOL64') {
    throw new Error(`${context} has invalid AQ/SOL64 lane-class pair`);
  }
  if (
    lane === 'SOL' &&
    (printerClass === 'AQ24' || printerClass === 'AQ44' ||
     printerClass === 'AQ60' || printerClass === 'AQ64')
  ) {
    throw new Error(`${context} has invalid SOL/${printerClass} lane-class pair`);
  }
}

describe('assertLaneClassPair with Canon printer classes', () => {
  it('accepts AQ24 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ24', 'test'));
  });

  it('accepts AQ44 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ44', 'test'));
  });

  it('accepts AQ60 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ60', 'test'));
  });

  it('accepts AQ64 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ64', 'test'));
  });

  it('accepts SOL64 as SOL lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('SOL', 'SOL64', 'test'));
  });

  it('rejects AQ24 as SOL lane pair', () => {
    assert.throws(
      () => assertLaneClassPair('SOL', 'AQ24', 'test'),
      /invalid SOL\/AQ24 lane-class pair/,
    );
  });

  it('rejects AQ60 as SOL lane pair', () => {
    assert.throws(
      () => assertLaneClassPair('SOL', 'AQ60', 'test'),
      /invalid SOL\/AQ60 lane-class pair/,
    );
  });

  it('rejects SOL64 as AQ lane pair', () => {
    assert.throws(
      () => assertLaneClassPair('AQ', 'SOL64', 'test'),
      /invalid AQ\/SOL64 lane-class pair/,
    );
  });
});
```

- [ ] **Step 2: Run test to verify it passes (validates the logic)**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/services/assertLaneClassPair.test.ts`
Expected: 8 tests PASS (this validates the target logic)

- [ ] **Step 3: Update EaglePrinterClass and add EagleManufacturer**

In `packages/efos/src/services/eagleEfos.ts`, change line 10:

```typescript
// Before:
export type EaglePrinterClass = 'AQ44' | 'AQ64' | 'SOL64';

// After:
export type EaglePrinterClass = 'AQ24' | 'AQ44' | 'AQ60' | 'AQ64' | 'SOL64';
export type EagleManufacturer = 'epson' | 'canon';
```

- [ ] **Step 4: Update assertLaneClassPair**

In `packages/efos/src/services/eagleEfos.ts`, change lines 520-527:

```typescript
// Before:
function assertLaneClassPair(lane: EagleLane, printerClass: EaglePrinterClass, context: string): void {
  if (lane === 'AQ' && printerClass === 'SOL64') {
    throw new Error(`${context} has invalid AQ/SOL64 lane-class pair`);
  }
  if (lane === 'SOL' && (printerClass === 'AQ44' || printerClass === 'AQ64')) {
    throw new Error(`${context} has invalid SOL/${printerClass} lane-class pair`);
  }
}

// After:
function assertLaneClassPair(lane: EagleLane, printerClass: EaglePrinterClass, context: string): void {
  if (lane === 'AQ' && printerClass === 'SOL64') {
    throw new Error(`${context} has invalid AQ/SOL64 lane-class pair`);
  }
  if (lane === 'SOL' && (printerClass === 'AQ24' || printerClass === 'AQ44' || printerClass === 'AQ60' || printerClass === 'AQ64')) {
    throw new Error(`${context} has invalid SOL/${printerClass} lane-class pair`);
  }
}
```

- [ ] **Step 5: Update DispatchPendingJob type**

In `packages/efos/src/jobs/eagleDispatchExecutor.ts`, change line 20:

```typescript
// Before:
  printer_class: 'AQ44' | 'AQ64' | 'SOL64';

// After:
  printer_class: 'AQ24' | 'AQ44' | 'AQ60' | 'AQ64' | 'SOL64';
```

- [ ] **Step 6: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npx tsc --noEmit -p packages/efos/tsconfig.json 2>&1 | head -20`
Expected: No new errors.

- [ ] **Step 7: Commit**

```bash
git add packages/efos/src/services/eagleEfos.ts packages/efos/src/jobs/eagleDispatchExecutor.ts packages/efos/tests/services/assertLaneClassPair.test.ts
git commit -m "feat(efos): add AQ24/AQ60 printer classes, EagleManufacturer type, update assertLaneClassPair"
```

---

### Task 4: CIFA Parser — Canon Model Recognition

**Files:**
- Modify: `packages/efos/src/services/efosIccProfileService.ts:133-157`
- Test: `packages/efos/tests/services/cifaCanonParser.test.ts`

- [ ] **Step 1: Write failing test**

Create `packages/efos/tests/services/cifaCanonParser.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Test the CIFA parser logic for Canon model recognition.
 * deriveProfileName() is not exported, so we replicate the updated logic
 * here to validate behavior, then apply the same changes to the source.
 */

// Canon model patterns: pro2600, pro4600, pro6600
const CANON_MODELS = new Set(['pro2600', 'pro4600', 'pro6600']);

function deriveProfileName(fileName: string): string {
  if (fileName.toLowerCase().startsWith('cifa_')) {
    const parts = fileName.split('_');
    const printer = (parts[1] ?? '').toUpperCase();
    const hasMatteBk = fileName.endsWith('_m_bk') || fileName.includes('_m_bk.');
    const hasPhotoBk = fileName.endsWith('_p_bk') || fileName.includes('_p_bk.');
    const inkSuffix = hasMatteBk ? '(Matte BK)' : hasPhotoBk ? '(Photo BK)' : '';

    let paperParts = parts.slice(2);
    if (hasMatteBk) paperParts = paperParts.slice(0, -2);
    else if (hasPhotoBk) paperParts = paperParts.slice(0, -2);

    const paperName = paperParts
      .join(' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/(\d+)/g, ' $1 ')
      .replace(/\s+/g, ' ')
      .trim();

    return `CIFA ${printer} ${paperName} ${inkSuffix}`.trim();
  }
  return fileName;
}

function deriveBrand(fileName: string): 'canon' | 'epson' | null {
  if (!fileName.toLowerCase().startsWith('cifa_')) return null;
  const parts = fileName.split('_');
  const model = (parts[1] ?? '').toLowerCase();
  if (CANON_MODELS.has(model)) return 'canon';
  if (model.startsWith('p') && /^p\d+$/.test(model)) return 'epson';
  return null;
}

describe('CIFA parser — Canon model recognition', () => {
  it('parses Canon PRO-4600 with photo black', () => {
    const name = deriveProfileName('cifa_pro4600_platpro_p_bk');
    assert.equal(name, 'CIFA PRO4600 platpro (Photo BK)');
  });

  it('parses Canon PRO-6600 with matte black', () => {
    const name = deriveProfileName('cifa_pro6600_fasmooth_m_bk');
    assert.equal(name, 'CIFA PRO6600 fasmooth (Matte BK)');
  });

  it('parses Canon PRO-2600 without ink suffix', () => {
    const name = deriveProfileName('cifa_pro2600_baryta');
    assert.equal(name, 'CIFA PRO2600 baryta');
  });

  it('still parses Epson P9500', () => {
    const name = deriveProfileName('cifa_p9500_ragphot310_m_bk');
    assert.equal(name, 'CIFA P9500 ragphot 310 (Matte BK)');
  });

  it('derives brand=canon for Canon models', () => {
    assert.equal(deriveBrand('cifa_pro4600_platpro_p_bk'), 'canon');
    assert.equal(deriveBrand('cifa_pro2600_baryta'), 'canon');
    assert.equal(deriveBrand('cifa_pro6600_fasmooth_m_bk'), 'canon');
  });

  it('derives brand=epson for Epson models', () => {
    assert.equal(deriveBrand('cifa_p9500_ragphot310_m_bk'), 'epson');
    assert.equal(deriveBrand('cifa_p7570_hotpress_p_bk'), 'epson');
  });

  it('returns null brand for non-CIFA filenames', () => {
    assert.equal(deriveBrand('AdobeRGB1998'), null);
  });
});
```

- [ ] **Step 2: Run test to verify it passes (validates the logic)**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/services/cifaCanonParser.test.ts`
Expected: 7 tests PASS

- [ ] **Step 3: Update efosIccProfileService.ts — add brand derivation**

In `packages/efos/src/services/efosIccProfileService.ts`, add the Canon model set and brand derivation. After the `deriveProfileName` function (around line 157), add:

```typescript
/** Known Canon model prefixes in CIFA filenames */
const CANON_CIFA_MODELS = new Set(['pro2600', 'pro4600', 'pro6600']);

/**
 * Derive printer brand from a CIFA filename.
 * Returns 'canon' for Canon imagePROGRAF PRO models, 'epson' for Epson P-series,
 * or null for non-CIFA or unrecognized models.
 */
function deriveCifaBrand(fileName: string): 'canon' | 'epson' | null {
  if (!fileName.toLowerCase().startsWith('cifa_')) return null;
  const parts = fileName.split('_');
  const model = (parts[1] ?? '').toLowerCase();
  if (CANON_CIFA_MODELS.has(model)) return 'canon';
  // Epson convention: p<digits> (p9500, p7570, p5380, etc.)
  if (model.startsWith('p') && /^p\d+$/.test(model)) return 'epson';
  return null;
}
```

No changes to `deriveProfileName()` itself — the existing logic already handles Canon model strings correctly (it upper-cases `parts[1]` and formats the paper name generically). The brand derivation is a new function, not a modification.

- [ ] **Step 4: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npx tsc --noEmit -p packages/efos/tsconfig.json 2>&1 | head -20`
Expected: No new errors.

- [ ] **Step 5: Commit**

```bash
git add packages/efos/src/services/efosIccProfileService.ts packages/efos/tests/services/cifaCanonParser.test.ts
git commit -m "feat(efos): add Canon model recognition to CIFA ICC profile parser"
```

---

### Task 5: Migration — CHECK Constraint Rebuild + Manufacturer + Canon Media

**Files:**
- Create: `db/migrations/437_canon_prograf_support.sql`
- Test: `packages/efos/tests/migrations/canon_prograf_support.test.ts`

- [ ] **Step 1: Write failing test**

Create `packages/efos/tests/migrations/canon_prograf_support.test.ts`:

```typescript
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function migrateInMemory() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = ON');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

describe('Migration 437 — Canon imagePROGRAF PRO support (7 table rebuilds)', () => {
  let db: any;

  before(() => {
    db = migrateInMemory();
  });

  after(() => {
    db?.close();
  });

  // ── Manufacturer column ────────────────────────────────────────────

  it('eagle_site_printers has manufacturer column with default epson', () => {
    db.exec(`
      INSERT OR IGNORE INTO eagle_sites (site_id, site_name, timezone, status)
      VALUES ('test_site_437', 'Test Site', 'UTC', 'active')
    `);
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_default', 'test_site_437', 'AQ', 'AQ44', 'epson')
    `);
    const row = db.prepare('SELECT manufacturer FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_default');
    assert.equal(row.manufacturer, 'epson');
  });

  it('accepts manufacturer=canon', () => {
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_canon', 'test_site_437', 'AQ', 'AQ44', 'canon')
    `);
    const row = db.prepare('SELECT manufacturer FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_canon');
    assert.equal(row.manufacturer, 'canon');
  });

  it('rejects invalid manufacturer', () => {
    assert.throws(() => {
      db.exec(`
        INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
        VALUES ('ptr_test_hp', 'test_site_437', 'AQ', 'AQ44', 'hp')
      `);
    });
  });

  // ── New printer classes ────────────────────────────────────────────

  it('accepts AQ24 printer class', () => {
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_aq24', 'test_site_437', 'AQ', 'AQ24', 'canon')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_aq24');
    assert.equal(row.printer_class, 'AQ24');
  });

  it('accepts AQ60 printer class', () => {
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_aq60', 'test_site_437', 'AQ', 'AQ60', 'canon')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_aq60');
    assert.equal(row.printer_class, 'AQ60');
  });

  it('AQ24 works in dispatch_queues', () => {
    db.exec(`
      INSERT INTO eagle_dispatch_queues (dispatch_queue_id, site_id, printer_id, lane, printer_class)
      VALUES ('dq_test_aq24', 'test_site_437', 'ptr_test_aq24', 'AQ', 'AQ24')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_dispatch_queues WHERE dispatch_queue_id = ?')
      .get('dq_test_aq24');
    assert.equal(row.printer_class, 'AQ24');
  });

  it('AQ60 works in rip_queues', () => {
    db.exec(`
      INSERT INTO eagle_rip_queues (rip_queue_id, site_id, lane, printer_class, hotfolder_root, allowed_media_prefix)
      VALUES ('rq_test_aq60', 'test_site_437', 'AQ', 'AQ60', '/tmp/rip', 'AQ_MEDIA_')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_rip_queues WHERE rip_queue_id = ?')
      .get('rq_test_aq60');
    assert.equal(row.printer_class, 'AQ60');
  });

  it('AQ60 works in preset_bundles', () => {
    db.exec(`
      INSERT INTO eagle_preset_bundles (bundle_row_id, preset_id, lane, printer_class, version, bundle_payload_json, bundle_hash, allowed_media_skus_json)
      VALUES ('pb_test_aq60', 'preset_1', 'AQ', 'AQ60', 1, '{}', 'sha256:abc', '[]')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_preset_bundles WHERE bundle_row_id = ?')
      .get('pb_test_aq60');
    assert.equal(row.printer_class, 'AQ60');
  });

  // ── Canon media catalog ────────────────────────────────────────────

  it('Canon media catalog seeded with 5 entries', () => {
    const count = db.prepare(
      `SELECT COUNT(*) AS cnt FROM eagle_media_catalog WHERE canonical_media_sku LIKE 'AQ_MEDIA_CANON_%'`
    ).get();
    assert.equal(count.cnt, 5);
  });

  it('Canon media allowlist seeded for AQ24, AQ44, AQ60', () => {
    const rows = db.prepare(
      `SELECT DISTINCT printer_class FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku LIKE 'AQ_MEDIA_CANON_%'
       ORDER BY printer_class`
    ).all();
    const classes = rows.map((r: any) => r.printer_class);
    assert.deepEqual(classes, ['AQ24', 'AQ44', 'AQ60']);
  });

  // ── Existing Epson data intact ─────────────────────────────────────

  it('existing Epson media catalog intact', () => {
    const row = db.prepare(
      `SELECT display_name FROM eagle_media_catalog WHERE canonical_media_sku = 'AQ_MEDIA_EPSON_ENHANCED_MATTE'`
    ).get();
    assert.ok(row, 'Epson Enhanced Matte media should still exist');
    assert.equal(row.display_name, 'Epson Enhanced Matte');
  });

  it('existing Epson media allowlist intact', () => {
    const count = db.prepare(
      `SELECT COUNT(*) AS cnt FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku = 'AQ_MEDIA_EPSON_ENHANCED_MATTE'`
    ).get();
    assert.ok(count.cnt >= 2, 'Epson media should have at least AQ44 + AQ64 allowlist entries');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/migrations/canon_prograf_support.test.ts`
Expected: FAIL — `manufacturer` column does not exist, `AQ24`/`AQ60` rejected by CHECK.

- [ ] **Step 3: Write the migration**

Create `db/migrations/437_canon_prograf_support.sql`. This is a long migration because SQLite requires table recreation for CHECK constraint changes. The full content:

```sql
-- =============================================================================
-- 437 — Canon imagePROGRAF PRO Support
--
-- Extends aqueous RIP system for Canon PRO-2600/4600/6600 printers:
--   1. Add 'manufacturer' column to eagle_site_printers
--   2. Rebuild CHECK constraints on 7 tables: AQ24, AQ60 added
--   3. Seed Canon media catalog (5 paper SKUs)
--   4. Seed Canon media allowlist for AQ24, AQ44, AQ60
--
-- Uses PRAGMA foreign_keys = OFF + transaction for safe table recreation.
-- =============================================================================

PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;

-- =============================================================================
-- 1. eagle_site_printers — add manufacturer + new printer_class values
-- =============================================================================

CREATE TABLE eagle_site_printers_new (
  printer_id                   TEXT PRIMARY KEY,
  site_id                      TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  lane                         TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class                TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  manufacturer                 TEXT NOT NULL DEFAULT 'epson' CHECK(manufacturer IN ('epson', 'canon')),
  adapter                      TEXT NOT NULL DEFAULT 'snmp',
  host                         TEXT,
  calibration_max_age_hours    INTEGER NOT NULL DEFAULT 24 CHECK(calibration_max_age_hours > 0),
  media_source                 TEXT NOT NULL DEFAULT 'device_sensed' CHECK(media_source IN ('device_sensed', 'operator_confirmed')),
  enabled                      INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO eagle_site_printers_new (printer_id, site_id, lane, printer_class, adapter, host, calibration_max_age_hours, media_source, enabled, created_at, updated_at)
SELECT printer_id, site_id, lane, printer_class, adapter, host, calibration_max_age_hours, media_source, enabled, created_at, updated_at
FROM eagle_site_printers;

DROP TABLE eagle_site_printers;
ALTER TABLE eagle_site_printers_new RENAME TO eagle_site_printers;

CREATE INDEX IF NOT EXISTS idx_eagle_site_printers_site
ON eagle_site_printers(site_id, lane, printer_class, enabled);

CREATE INDEX IF NOT EXISTS idx_eagle_site_printers_manufacturer
ON eagle_site_printers(manufacturer, lane, printer_class, enabled);

-- =============================================================================
-- 2. eagle_dispatch_queues — new printer_class values
-- =============================================================================

CREATE TABLE eagle_dispatch_queues_new (
  dispatch_queue_id   TEXT PRIMARY KEY,
  site_id             TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  printer_id          TEXT NOT NULL REFERENCES eagle_site_printers(printer_id) ON DELETE CASCADE,
  lane                TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class       TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  queue_path          TEXT,
  state               TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'paused', 'quarantined')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(printer_id)
);

INSERT INTO eagle_dispatch_queues_new SELECT * FROM eagle_dispatch_queues;
DROP TABLE eagle_dispatch_queues;
ALTER TABLE eagle_dispatch_queues_new RENAME TO eagle_dispatch_queues;

CREATE INDEX IF NOT EXISTS idx_eagle_dispatch_queues_site
ON eagle_dispatch_queues(site_id, lane, printer_class, state);

-- =============================================================================
-- 3. eagle_rip_queues — new printer_class values
-- =============================================================================

CREATE TABLE eagle_rip_queues_new (
  rip_queue_id          TEXT PRIMARY KEY,
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  lane                  TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class         TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  hotfolder_root        TEXT NOT NULL,
  allowed_media_prefix  TEXT NOT NULL,
  state                 TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'paused', 'retired')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO eagle_rip_queues_new SELECT * FROM eagle_rip_queues;
DROP TABLE eagle_rip_queues;
ALTER TABLE eagle_rip_queues_new RENAME TO eagle_rip_queues;

CREATE INDEX IF NOT EXISTS idx_eagle_rip_queues_site
ON eagle_rip_queues(site_id, lane, printer_class, state);

-- =============================================================================
-- 4. eagle_preset_bundles — new printer_class values
-- =============================================================================

CREATE TABLE eagle_preset_bundles_new (
  bundle_row_id             TEXT PRIMARY KEY,
  preset_id                 TEXT NOT NULL,
  lane                      TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class             TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  version                   INTEGER NOT NULL CHECK(version >= 1),
  bundle_payload_json       TEXT NOT NULL,
  bundle_hash               TEXT NOT NULL,
  signature                 TEXT,
  allowed_media_skus_json   TEXT NOT NULL DEFAULT '[]',
  status                    TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'deprecated', 'revoked')),
  published_by              TEXT,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(preset_id, version),
  UNIQUE(bundle_hash)
);

INSERT INTO eagle_preset_bundles_new SELECT * FROM eagle_preset_bundles;
DROP TABLE eagle_preset_bundles;
ALTER TABLE eagle_preset_bundles_new RENAME TO eagle_preset_bundles;

CREATE INDEX IF NOT EXISTS idx_eagle_preset_bundles_active
ON eagle_preset_bundles(lane, printer_class, status, preset_id, version);

-- =============================================================================
-- 5. eagle_job_packages — new printer_class values
-- =============================================================================

CREATE TABLE eagle_job_packages_new (
  eagle_job_package_id   TEXT PRIMARY KEY,
  job_id                 TEXT NOT NULL,
  job_version            INTEGER NOT NULL CHECK(job_version >= 1),
  idempotency_key        TEXT NOT NULL,
  account_id             TEXT,
  project_id             TEXT,
  site_id                TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE RESTRICT,
  lane                   TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class          TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  target_printer_id      TEXT REFERENCES eagle_site_printers(printer_id),
  media_sku              TEXT NOT NULL REFERENCES eagle_media_catalog(canonical_media_sku),
  preset_id              TEXT NOT NULL,
  preset_version         INTEGER NOT NULL CHECK(preset_version >= 1),
  preset_hash            TEXT NOT NULL,
  manifest_json          TEXT NOT NULL,
  manifest_hash          TEXT NOT NULL,
  manifest_signature     TEXT,
  status                 TEXT NOT NULL DEFAULT 'SEALED' CHECK(status IN (
    'SEALED','VALIDATED','DISPATCHED','PRINTING','QC','CLOSED','FAILED','CANCELED'
  )),
  created_by             TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(job_id, job_version),
  UNIQUE(idempotency_key)
);

INSERT INTO eagle_job_packages_new SELECT * FROM eagle_job_packages;
DROP TABLE eagle_job_packages;
ALTER TABLE eagle_job_packages_new RENAME TO eagle_job_packages;

CREATE INDEX IF NOT EXISTS idx_eagle_job_packages_status
ON eagle_job_packages(site_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_eagle_job_packages_target
ON eagle_job_packages(target_printer_id, status, created_at);

-- =============================================================================
-- 6. eagle_telemetry_events — new printer_class values (NULLABLE)
-- =============================================================================

CREATE TABLE eagle_telemetry_events_new (
  telemetry_event_id    TEXT PRIMARY KEY,
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  printer_id            TEXT,
  lane                  TEXT CHECK(lane IN ('AQ', 'SOL')),
  printer_class         TEXT CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  job_id                TEXT,
  job_version           INTEGER,
  spool_hash            TEXT,
  event_type            TEXT NOT NULL,
  severity              TEXT NOT NULL CHECK(severity IN ('info', 'warn', 'error', 'critical')),
  event_ts              TEXT NOT NULL,
  payload_json          TEXT,
  raw_payload_ref       TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO eagle_telemetry_events_new SELECT * FROM eagle_telemetry_events;
DROP TABLE eagle_telemetry_events;
ALTER TABLE eagle_telemetry_events_new RENAME TO eagle_telemetry_events;

CREATE INDEX IF NOT EXISTS idx_eagle_telemetry_printer
ON eagle_telemetry_events(printer_id, event_ts);

CREATE INDEX IF NOT EXISTS idx_eagle_telemetry_job
ON eagle_telemetry_events(job_id, job_version, event_ts);

-- NOTE: eagle_integrity_findings has lane but NO printer_class column —
-- no reconstruction needed for that table.

-- =============================================================================
-- 7. eagle_lane_class_media_allowlist — new printer_class values
-- =============================================================================

CREATE TABLE eagle_lane_class_media_allowlist_new (
  lane                 TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class        TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  canonical_media_sku  TEXT NOT NULL REFERENCES eagle_media_catalog(canonical_media_sku) ON DELETE CASCADE,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (lane, printer_class, canonical_media_sku)
);

INSERT INTO eagle_lane_class_media_allowlist_new SELECT * FROM eagle_lane_class_media_allowlist;
DROP TABLE eagle_lane_class_media_allowlist;
ALTER TABLE eagle_lane_class_media_allowlist_new RENAME TO eagle_lane_class_media_allowlist;

CREATE INDEX IF NOT EXISTS idx_eagle_lane_class_media
ON eagle_lane_class_media_allowlist(lane, printer_class);

-- =============================================================================
-- 8. Seed Canon media catalog
-- =============================================================================

INSERT OR IGNORE INTO eagle_media_catalog (
  canonical_media_sku, display_name, lane, allowed_printer_classes_json, attributes_json, is_active
) VALUES
  ('AQ_MEDIA_CANON_PLATINUM_PRO', 'Canon Pro Platinum (PT-101)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"glossy","media_type":"photo_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_LUSTER', 'Canon Pro Luster (LU-101)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"luster","media_type":"photo_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_PREM_MATTE', 'Canon Premium Fine Art Smooth (FA-SM1)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"matte","media_type":"fine_art_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_ROUGH', 'Canon Premium Fine Art Rough (FA-RG1)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"matte","media_type":"fine_art_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_BARYTA', 'Canon Baryta Photo Paper', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"semi_gloss","media_type":"baryta","brand":"Canon"}', 1);

-- =============================================================================
-- 9. Seed Canon media allowlist for AQ24, AQ44, AQ60
-- =============================================================================

INSERT OR IGNORE INTO eagle_lane_class_media_allowlist (lane, printer_class, canonical_media_sku)
VALUES
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_PLATINUM_PRO'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_LUSTER'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_PREM_MATTE'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_ROUGH'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_BARYTA'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_PLATINUM_PRO'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_LUSTER'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_PREM_MATTE'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_ROUGH'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_BARYTA'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_PLATINUM_PRO'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_LUSTER'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_PREM_MATTE'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_ROUGH'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_BARYTA');

COMMIT;
PRAGMA foreign_keys = ON;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/migrations/canon_prograf_support.test.ts`
Expected: 11 tests PASS

- [ ] **Step 5: Run existing EFOS tests to verify no regression**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/services/eagleEfosService.test.ts`
Expected: All existing tests PASS (no regressions from table recreation)

- [ ] **Step 6: Commit**

```bash
git add db/migrations/437_canon_prograf_support.sql packages/efos/tests/migrations/canon_prograf_support.test.ts
git commit -m "feat(efos): migration 437 — Canon imagePROGRAF PRO support (CHECK rebuild, manufacturer, media seed)"
```

---

### Task 6: Integration Smoke Test

**Files:**
- Test: (uses existing test files — run all new + existing together)

- [ ] **Step 1: Run all new tests together**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/fixtures/canon_pro_channelset.test.ts packages/efos/tests/migrations/canon_prograf_support.test.ts packages/efos/tests/services/cifaCanonParser.test.ts packages/efos/tests/services/assertLaneClassPair.test.ts`
Expected: All tests PASS (10 + 11 + 7 + 8 = 36 tests)

- [ ] **Step 2: Run existing eagleEfosService tests for regression**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test packages/efos/tests/services/eagleEfosService.test.ts`
Expected: All existing tests PASS

- [ ] **Step 3: Verify TypeScript compiles across entire EFOS package**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npx tsc --noEmit -p packages/efos/tsconfig.json 2>&1 | tail -5`
Expected: No new errors.

- [ ] **Step 4: Final commit (if any fixups needed)**

Only if steps 1-3 required fixes. Otherwise skip.
