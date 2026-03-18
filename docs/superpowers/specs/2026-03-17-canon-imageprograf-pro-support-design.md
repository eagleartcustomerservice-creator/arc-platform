# Canon imagePROGRAF PRO Series — Aqueous RIP Support Design

**Date:** 2026-03-17
**Scope:** Backend (migrations, fixtures, seed data, CIFA parser) — no RIP pipeline changes
**Depends on:** EFOS aqueous foundation (migration 111), channelset types, CUPS transport adapter
**Target hardware:** Canon imagePROGRAF PRO-2600 (24"), PRO-4600 (44"), PRO-6600 (60")

## Objective

Extend the EFOS aqueous RIP system to support Canon imagePROGRAF PRO-x600 series printers alongside existing Epson P-series. The initial release uses driver-managed ink separation (RGB PDF → Canon CUPS driver → printer), with the channelset and device profile infrastructure ready for direct ink control in a future phase.

## Context

### Current State

The EFOS aqueous system (`eagle_site_printers`, dispatch executor, RIP pipeline, CUPS transport) is fully operational for Epson P-series printers. The architecture is already printer-agnostic above the device definition layer:

- **Transport:** `efosCupsAdapter.ts` — `lp`/`lpstat` CLI, brand-agnostic
- **PDF generation:** `efosPdfGenerator.ts` — streaming RGB PDF, brand-agnostic
- **Color engine:** `efosLcmsColorEngine.ts` — 3-layer ICC (LCMS-WASM), brand-agnostic
- **RIP pipeline:** `efosRipPipeline.ts` — decode → normalize → geometry → pcs_transform → screening → pack, brand-agnostic
- **Preflight:** 10 validation gates, all brand-agnostic
- **Dispatch:** lane + class routing via `eagleDispatchExecutor.ts`, brand-agnostic

The brand-specific layer is confined to:
1. `ChannelSetV1` fixtures (ink channel definitions)
2. `eagle_site_printers` records (hardware topology)
3. `eagle_media_catalog` seed data (paper SKUs)
4. Transport profile LP options (CUPS driver flags)
5. ICC profiles (device color characterization)
6. CIFA filename parser (ICC profile metadata extraction)

### Architecture Decision: Approach C (Width-Based Classes + Manufacturer Field)

Printer classes encode capability (lane + max roll width), not brand:
- `AQ24` = aqueous, 24" roll
- `AQ44` = aqueous, 44" roll
- `AQ60` = aqueous, 60" roll
- `AQ64` = aqueous, 64" roll (existing, Epson P9570)

A new `manufacturer` column on `eagle_site_printers` distinguishes brands. Dispatch routes by lane + class + site; the channelset, transport profile, and ICC profile handle all brand-specific behavior.

### Ink System Comparison

| Property | Epson P9570 | Canon PRO-x600 |
|----------|-------------|-----------------|
| Ink system | UltraChrome Pro12 | LUCIA PRO II |
| Channel count | 12 | 12 |
| Channels | C, LC, M, LM, Y, GY, LGY, O, G, V, PK, MK | MBK, BK, C, M, Y, PC, PM, R, GY, PGY, CO, ? |
| Extended gamut | O (Orange), G (Green), V (Violet) | R (Red), CO (Chroma Optimizer) |
| Black mode | `dual_channel` (both planes emitted, printer switches) | `switchable` (one active per media, other zeroed) |
| Light inks | LC, LM, LGY | PC, PM, PGY |
| Clear coat | None | CO (Chroma Optimizer — gloss equalization) |

**Note:** The exact 12-channel lineup for the PRO-x600 LUCIA PRO II will be confirmed against Canon's PPD/spec sheet when hardware is available. The fixture below uses the documented LUCIA PRO II channel set; if the 12th channel differs from documentation, only the fixture file needs updating.

## Migration — Extend Printer Class + Add Manufacturer

**New file: `db/migrations/XXX_canon_prograf_support.sql`**

### Schema Changes

1. **Add `manufacturer` column** to `eagle_site_printers`:
   ```sql
   ALTER TABLE eagle_site_printers
     ADD COLUMN manufacturer TEXT NOT NULL DEFAULT 'epson'
     CHECK(manufacturer IN ('epson', 'canon'));
   ```

2. **Rebuild CHECK constraints** on `printer_class` across 7 tables to add `AQ24` and `AQ60`:

   Tables affected:
   - `eagle_site_printers` (`printer_class NOT NULL`)
   - `eagle_dispatch_queues` (`printer_class NOT NULL`)
   - `eagle_preset_bundles` (`printer_class NOT NULL`)
   - `eagle_job_packages` (`printer_class NOT NULL`)
   - `eagle_rip_queues` (`printer_class NOT NULL`) — from migration 114
   - `eagle_telemetry_events` (`printer_class` nullable)
   - `eagle_lane_class_media_allowlist` (`printer_class NOT NULL`)

   **Note:** `eagle_integrity_findings` has a `lane` column but NO `printer_class` column — it does not need reconstruction. `eagle_telemetry_events` has nullable `printer_class` (no NOT NULL constraint). The recreated table must preserve this difference.

   SQLite cannot `ALTER` CHECK constraints in-place. Each table requires the standard recreate pattern wrapped in a transaction with foreign keys disabled:

   ```sql
   PRAGMA foreign_keys = OFF;
   BEGIN TRANSACTION;

   -- Process tables in dependency order (parents before children).
   -- For each table:
   CREATE TABLE <table>_new (
     ... CHECK(printer_class IN ('AQ24','AQ44','AQ60','AQ64','SOL64')) ...
   );
   INSERT INTO <table>_new SELECT ... FROM <table>;
   DROP TABLE <table>;
   ALTER TABLE <table>_new RENAME TO <table>;
   -- Recreate ALL indexes for this table

   COMMIT;
   PRAGMA foreign_keys = ON;
   ```

   New allowed values: `('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')`

   **Dependency order:** `eagle_sites` (unchanged, but referenced) → `eagle_site_printers` → `eagle_dispatch_queues` → `eagle_rip_queues` → `eagle_preset_bundles` → `eagle_job_packages` → remaining tables (no inter-dependencies).

3. **Seed Canon media catalog entries:**
   ```sql
   INSERT OR IGNORE INTO eagle_media_catalog (canonical_media_sku, display_name, lane, allowed_printer_classes_json, attributes_json, is_active)
   VALUES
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
   ```

4. **Seed lane-class-media allowlist** for Canon media across AQ24, AQ44, AQ60.

5. **Add manufacturer index:**
   ```sql
   CREATE INDEX IF NOT EXISTS idx_eagle_site_printers_manufacturer
   ON eagle_site_printers(manufacturer, lane, printer_class, enabled);
   ```

## ChannelSet Fixture — Canon LUCIA PRO II 12-Color

**New file: `packages/efos/src/efos/rip/fixtures/canon_pro_channelset.ts`**

```typescript
import type { ChannelSetV1 } from '../channelset_types.js';

export const CANON_PRO_CHANNELSET_ID = 'cs_canon_pro_lucia_pro2_v1';

export const CANON_PRO_CHANNELSET: ChannelSetV1 = {
  schema_version: 1,

  channelset_id:  CANON_PRO_CHANNELSET_ID,
  name:           'Canon imagePROGRAF PRO LUCIA PRO II',
  printer_family: 'canon_prograf_pro',
  ink_set:        'lucia_pro_ii',

  // Canonical channel order — matches Canon printhead assembly layout
  // Confirm against Canon PPD/spec when hardware available
  ordered_channels: [
    'MBK', 'BK', 'C', 'M', 'Y', 'PC', 'PM', 'R', 'GY', 'PGY', 'CO',
    // 12th channel TBD — Canon docs list 12-color but the exact
    // identity of the 12th pigment varies by source. Placeholder
    // until hardware confirmation. Likely 'B' (Blue) based on
    // LUCIA PRO II marketing materials for PRO-x600 generation.
    'B',
  ],

  rules: {
    // Canon PRO genuinely switches between MBK and BK per media type.
    // Unlike Epson dual_channel, only one black is active at a time;
    // the inactive channel must be zeroed in direct-separation mode.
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
      screening_override: { noise_amount: 0.02 },  // light ink
    },
    PM: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },  // light ink
    },
    R: {
      // Extended gamut — disabled until direct ink separation implemented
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
      screening_override: { noise_amount: 0.02 },  // light ink
    },
    CO: {
      // Chroma Optimizer — clear gloss-equalization coat.
      // Not a color channel. Disabled until direct ink control.
      // When enabled, CO coverage is typically driven by an
      // inverse-density map (heavier CO where ink coverage is lower).
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    B: {
      // 12th channel placeholder — confirm on hardware
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
  },

  created_at: '2026-03-17T00:00:00.000Z',
  updated_at: '2026-03-17T00:00:00.000Z',
};
```

### Key Design Notes

- **Light inks (PC, PM, PGY):** 16-level quantization with noise_amount override, matching the Epson pattern for light inks (smoother highlight gradation).
- **Extended gamut (R, B) + Chroma Optimizer (CO):** `enabled: false` — these channels are declared for future direct ink separation but produce all-zero planes in the current driver-managed mode.
- **Black mode `switchable`:** Unlike Epson's `dual_channel`, Canon physically activates only one black at a time based on media type. In direct-separation mode, the RIP must zero the inactive black plane.
- **12th channel uncertainty:** Marked as `B` (Blue) based on LUCIA PRO II marketing for PRO-x600 series. Will be confirmed on hardware. Since `ChannelKey` accepts `string`, any correction is a fixture-only change with a new SHA-256 (new channelset version).
- **ChannelKey type update (optional follow-up):** Adding `MBK`, `BK`, `PC`, `PM`, `PGY`, `R`, `CO`, `B` as named members of the `ChannelKey` union in `channelset_types.ts` would improve IDE autocompletion. Not required for v1 since the `| string` fallback handles them.
- **Fixed timestamps:** The fixture uses fixed `created_at`/`updated_at` timestamps (matching the Epson fixture pattern) to ensure deterministic SHA-256 hashing for the immutability anchor.

## Transport Profile Template — Canon CUPS Options

**No new code file** — transport profiles are database records. Template for Canon PRO-x600:

```json
{
  "printer_model": "Canon imagePROGRAF PRO-4600",
  "driver": "cnijfilter2",
  "connection": "network",
  "media_key": "canon_platinum_pro",
  "color_management": "off_no_color_adjustment",
  "scaling": "none_1to1",
  "dpi_x": 600,
  "dpi_y": 600,
  "raster_format": "rgb8",
  "lp_options_json": {
    "PageSize": "Custom",
    "MediaType": "proplatinum",
    "CNQuality": "5",
    "CNColorMode": "photo",
    "CNGrayscale": "false",
    "CNHalftoning": "auto",
    "CNRenderIntent": "perceptual",
    "CNColorAdjust": "false",
    "CNBorderless": "false"
  }
}
```

### Canon LP Options Key Map

| Canon Option | Purpose | Equivalent Epson Option |
|-------------|---------|------------------------|
| `CNColorAdjust: "false"` | Disable driver color management (Option A enforcement) | `ColorModel` + vendor flags |
| `CNQuality` | Print quality (1=draft, 3=standard, 5=highest) | Quality mode in preset |
| `CNColorMode` | Color rendering mode (photo/natural/vivid) | N/A (Epson uses ICC only) |
| `CNHalftoning` | Driver halftone method (auto/pattern/dither) | N/A |
| `CNRenderIntent` | Driver rendering intent (when color adjust is ON — ignored when OFF) | N/A |
| `CNBorderless` | Borderless printing toggle | N/A |
| `MediaType` | Canon media identifier string | `MediaType` (different values) |

**PageSize:** Set to `"Custom"` (not a hardcoded dimension) so the existing `efosCupsAdapter.ts` dynamic computation derives the correct `Custom.WxHin` from raster dimensions at spool time. Roll-fed printers have variable cut lengths — hardcoding PageSize would break variable-length prints.

**Validation requirement:** These option keys are derived from Canon's PPD file (`canonpf*.ppd`). The exact keys and allowed values must be confirmed against the installed Canon CUPS driver (`cnijfilter2`) on the target system. The template above is based on Canon's documented PPD schema for the PRO-series.

### DPI Modes

Canon PRO-x600 supports: 300, 600, 1200 DPI.
Recommended production modes:
- **300 DPI** — draft/proof
- **600 DPI** — standard production (matches Epson P-series default)
- **1200 DPI** — maximum quality (significantly slower, 4x data size)

The existing preflight gate (`DPI_MISMATCH`) validates that raster DPI matches transport profile DPI. No changes needed.

## CIFA Parser Update

**Modified file: `packages/efos/src/services/efosIccProfileService.ts`**

The CIFA filename convention currently recognizes Epson model strings (e.g., `cifa_p9500_ragphot310_m_bk`). The existing parser uses `_m_bk` (matte black) and `_p_bk` (photo black) suffixes. Canon profiles follow the same convention:

```
cifa_pro4600_platpro_p_bk   → "CIFA PRO4600 Plat Pro (Photo BK)"
cifa_pro6600_fasmooth_m_bk  → "CIFA PRO6600 FA Smooth (Matte BK)"
```

The `_m_bk`/`_p_bk` suffix convention is preserved — Canon's MBK maps to `_m_bk`, Canon's BK maps to `_p_bk`.

### Parser Changes

Add Canon model patterns to the model-extraction regex/map:

| Pattern | Model | Brand |
|---------|-------|-------|
| `pro2600` | PRO-2600 | Canon |
| `pro4600` | PRO-4600 | Canon |
| `pro6600` | PRO-6600 | Canon |
| `p9570` | P9570 | Epson (existing) |
| `p7570` | P7570 | Epson (existing) |
| `p5380` | P5380 | Epson (existing) |

The parser should derive `brand: 'canon' | 'epson'` from the model string and include it in the extracted metadata. No changes to the ICC profile binary parsing — ICC v2/v4 format is universal.

## Type Updates

**Modified file: `packages/efos/src/services/eagleEfos.ts`**

```typescript
export type EagleLane = 'AQ' | 'SOL';
export type EaglePrinterClass = 'AQ24' | 'AQ44' | 'AQ60' | 'AQ64' | 'SOL64';
export type EagleManufacturer = 'epson' | 'canon';
```

Update `assertLaneClassPair()` (line 520) to reject `AQ24` and `AQ60` when lane is `SOL`:
```typescript
function assertLaneClassPair(lane: EagleLane, printerClass: EaglePrinterClass, context: string): void {
  if (lane === 'AQ' && printerClass === 'SOL64') {
    throw new Error(`${context} has invalid AQ/SOL64 lane-class pair`);
  }
  if (lane === 'SOL' && (printerClass === 'AQ24' || printerClass === 'AQ44' || printerClass === 'AQ60' || printerClass === 'AQ64')) {
    throw new Error(`${context} has invalid SOL/${printerClass} lane-class pair`);
  }
}
```

**Modified file: `packages/efos/src/jobs/eagleDispatchExecutor.ts`**

Update `DispatchPendingJob` type to include new classes:
```typescript
type DispatchPendingJob = {
  // ...existing fields
  lane: 'AQ' | 'SOL';
  printer_class: 'AQ24' | 'AQ44' | 'AQ60' | 'AQ64' | 'SOL64';
};
```

**Modified file: `packages/efos/src/types/eaglePrint.ts`**

Update any `EaglePrinterClass` type unions to include `AQ24` and `AQ60`.

## What Does NOT Change

| Component | Why |
|-----------|-----|
| `efosCupsAdapter.ts` | CUPS `lp`/`lpstat` is printer-agnostic |
| `efosPdfGenerator.ts` | RGB PDF output is universal |
| `efosRipPipeline.ts` | All 8 pipeline stages are brand-agnostic |
| `efosLcmsColorEngine.ts` | ICC transforms are brand-agnostic |
| `efosTransportService.ts` | Preflight gates validate dimensions/DPI/scaling, not brand |
| `eaglePipelineConductor.ts` | Orchestrates stages, brand-agnostic |
| `channelset_types.ts` | `ChannelKey` already accepts `string` fallback for new keys |
| `efosColorStage.ts` | 3-layer ICC pipeline, brand-agnostic |
| Screening/dithering | Floyd-Steinberg operates on separated channels, brand-agnostic |

## Testing Strategy

### Unit Tests

**New test file: `packages/efos/tests/fixtures/canon_pro_channelset.test.ts`**

| Test | Assertion |
|------|-----------|
| Fixture has 12 ordered channels | `ordered_channels.length === 12` |
| All ordered channels have per_channel entries | Every key in `ordered_channels` exists in `per_channel` |
| Black mode is `switchable` | `rules.black_mode === 'switchable'` |
| Black channels are MBK and BK | `rules.black_channels` deep equals `['MBK', 'BK']` |
| Light inks have 16-level quantization | PC, PM, PGY all have `levels: 16` |
| Extended gamut channels are disabled | R, CO, B all have `enabled: false` |
| Channel IDs are unique | `new Set(ordered_channels).size === ordered_channels.length` |
| Fixture ID matches expected constant | `channelset_id === CANON_PRO_CHANNELSET_ID` |

**New test file: `packages/efos/tests/migrations/canon_prograf_support.test.ts`**

| Test | Assertion |
|------|-----------|
| New printer classes accepted | INSERT with `AQ24`, `AQ60` succeeds |
| Manufacturer column exists with default | New printer rows default to `'epson'` |
| Canon manufacturer accepted | INSERT with `manufacturer: 'canon'` succeeds |
| Invalid manufacturer rejected | INSERT with `manufacturer: 'hp'` fails CHECK |
| Canon media catalog seeded | 5 Canon media SKUs exist |
| Canon media allowlist seeded | AQ24, AQ44, AQ60 entries for Canon media |
| Existing Epson data intact | All pre-migration Epson records unchanged |
| Data survives table recreation | Existing rows with `AQ44`/`AQ64` intact after CHECK rebuild |

**New tests in existing test file for `assertLaneClassPair()`:**

| Test | Assertion |
|------|-----------|
| AQ24 accepted as AQ lane pair | No throw |
| AQ60 accepted as AQ lane pair | No throw |
| AQ24 rejected as SOL lane pair | Throws invalid pair |
| AQ60 rejected as SOL lane pair | Throws invalid pair |

**Modified test file: type-level regression**

Ensure `EaglePrinterClass` type union includes `AQ24` and `AQ60` — compile-time check, no runtime test needed.

### Integration Tests

| Test | Assertion |
|------|-----------|
| Canon printer registration | Create site printer with `manufacturer: 'canon'`, `printer_class: 'AQ44'` succeeds |
| Canon dispatch queue creation | Dispatch queue for Canon printer creates and routes correctly |
| Canon media allowlist check | Job with Canon media SKU + AQ44 class passes allowlist validation |
| Transport profile with Canon LP options | Profile with `CN`-prefixed options parses and stores correctly |
| CIFA parser — Canon model | `cifa_pro4600_platpro_p_bk` extracts `brand: 'canon'`, `model: 'PRO-4600'` |
| Preflight with Canon profile | 10-gate preflight passes with Canon transport profile |
| Dry-run spool with Canon queue | `cupsLpSpool()` in dry-run mode generates correct `lp` command with Canon options |

## Hardware Validation Checklist (Post-Implementation)

These items cannot be completed until a Canon PRO-x600 unit is physically available:

- [ ] Install Canon CUPS driver (`cnijfilter2`) on production OS
- [ ] Extract PPD file, confirm LP option keys and allowed values
- [ ] Confirm exact 12-channel lineup against PPD/firmware
- [ ] Register CUPS queue, verify `lpstat -p` discovery
- [ ] Spool test PDF, confirm print output
- [ ] Confirm `CNColorAdjust: "false"` disables all driver color management
- [ ] Verify media type strings match Canon's device-sensed media IDs
- [ ] Profile Canon + paper combinations (i1Profiler or equivalent)
- [ ] Register ICC profiles via CIFA convention
- [ ] Run full job lifecycle: SEALED → VALIDATED → DISPATCHED → PRINTING → QC → CLOSED
- [ ] Compare color output against Epson P-series reference prints
- [ ] Verify DPI modes (300, 600, 1200) produce correct geometry

## File Manifest

| Action | File | Purpose |
|--------|------|---------|
| NEW | `db/migrations/XXX_canon_prograf_support.sql` | Schema changes + seed data |
| NEW | `packages/efos/src/efos/rip/fixtures/canon_pro_channelset.ts` | LUCIA PRO II 12-channel definition |
| MODIFY | `packages/efos/src/services/efosIccProfileService.ts` | CIFA parser — Canon model recognition |
| MODIFY | `packages/efos/src/services/eagleEfos.ts` | Type updates (EaglePrinterClass, EagleManufacturer) + assertLaneClassPair() |
| MODIFY | `packages/efos/src/jobs/eagleDispatchExecutor.ts` | Type update (DispatchPendingJob — routing logic unchanged) |
| MODIFY | `packages/efos/src/efos/rip/channelset_types.ts` | Add Canon ChannelKey members (MBK, BK, PC, PM, PGY, R, CO, B) |
| NEW | `packages/efos/tests/fixtures/canon_pro_channelset.test.ts` | Channelset fixture tests |
| NEW | `packages/efos/tests/migrations/canon_prograf_support.test.ts` | Migration tests |
