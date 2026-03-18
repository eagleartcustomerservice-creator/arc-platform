# Merch Production Routing Phase 3B — Design Spec

**Date:** 2026-03-15
**Scope:** Automatically create sublimation production jobs when merch orders are placed
**Status:** Draft
**Series:** Merch Studio (Phase 3B of 4)

---

## Overview

When a customer places an order in the Merch Studio, the order creation endpoint automatically creates sublimation production jobs — one per physical unit — inside the same SQLite transaction. These jobs immediately appear in the unified production monitor in the Eagle Production portal.

No new UI. Backend-only change to the existing `POST /eagle/merch/orders` endpoint.

---

## Transaction Flow

Inside `POST /eagle/merch/orders`, within a single `db.transaction()`:

1. Insert `merch_orders` row
2. For each order item:
   a. Insert `merch_order_items` row
   b. Resolve material → press profile → device profile from template
   c. For each unit (1 to `quantity`):
      - Create `efos_print_jobs` record
      - Create `efos_sublimation_jobs` record linked to the print job
      - Collect print_job_id
   d. Store `production_job_ids` JSON array on the order item
3. If anything fails → entire transaction rolls back → customer sees error

---

## Job Creation Per Unit

Each physical unit gets its own independent print + sublimation job pair:

**Print job (`efos_print_jobs`):**

| Field | Value |
|-------|-------|
| `job_id` | new UUID |
| `title` | `"Order #[first 8 of order_id] — [product_name] ([size]) unit [X/Y]"` |
| `source_file_path` | `design_data_url` from order item (data URL stored inline) |
| `dpi_x` / `dpi_y` | 360 |
| `width_in` / `height_in` | from template (print_area or front panel dimensions) |
| `fit_mode` | 'fit' |
| `normalization_intent` | 'relative_colorimetric' |
| `output_intent` | 'relative_colorimetric' |
| `engine_build_id` | 'eagle-merch-v1.0' |
| `status` | 'queued' |

**Sublimation job (`efos_sublimation_jobs`):**

| Field | Value |
|-------|-------|
| `sublimation_job_id` | new UUID |
| `print_job_id` | FK to the print job above |
| `device_profile_id` | first active device from `efos_sublimation_device_profiles` |
| `material_id` | from template's `material_id` |
| `press_profile_id` | active press profile for the material |
| `mirror_applied` | 1 (transfer sublimation) |
| `thermal_compensation_applied` | 1 |
| `production_state` | 'queued' |

---

## Material Resolution

For each order item's `template_id`:

```sql
-- 1. Get material from template
SELECT material_id FROM efos_garment_templates WHERE template_id = ?

-- 2. Get active press profile for material
SELECT press_profile_id FROM efos_sublimation_press_profiles
WHERE material_id = ? AND status = 'active' LIMIT 1

-- 3. Get first active sublimation printer
SELECT device_profile_id FROM efos_sublimation_device_profiles
WHERE status = 'active' LIMIT 1
```

If any resolution fails (no material, no press profile, no printer), the transaction rolls back with a descriptive error.

---

## Order-to-Job Linking

**Migration:** Add `production_job_ids` column to `merch_order_items`:

```sql
ALTER TABLE merch_order_items ADD COLUMN production_job_ids TEXT;
```

Stores a JSON array of print_job_ids: `["uuid-1", "uuid-2", "uuid-3"]`

This enables:
- Order confirmation can show "3 production jobs created"
- Future order tracking page can show per-job status
- Production monitor can trace back to the originating order

---

## Files

| File | Change |
|------|--------|
| `db/migrations/432_merch_production_link.sql` | Add `production_job_ids` column |
| `src/routes/eagleMerch.ts` | Extend POST /orders with job creation in transaction |

---

## What We're NOT Building

- No production status on the order confirmation page (Phase 4)
- No order tracking page (Phase 4)
- No automatic printer assignment based on capacity
- No job prioritization based on order urgency
- No email notification when order enters production

---

## Testing Strategy

**Backend:**
- Unit test: order with 1 item qty 1 creates 1 print job + 1 sublimation job
- Unit test: order with 1 item qty 3 creates 3 print jobs + 3 sublimation jobs
- Unit test: order with 2 items (qty 2 + qty 1) creates 3 total job pairs
- Unit test: production_job_ids JSON array has correct length
- Unit test: failed material resolution rolls back entire order
- Unit test: jobs appear in GET /eagle/production/jobs (unified monitor)
