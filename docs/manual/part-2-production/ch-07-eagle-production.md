---
chapter: 07
title: "Eagle Production"
part: "2 — Production"
cluster: "Production"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 07 — Eagle Production

**Part:** 2 — Production | **Cluster:** Production | **Last updated:** 2026-04-05

---

## 1. Overview

Eagle Production is the print lab management portal at port 3700. It is used by print technicians, lab managers, and business operators to submit print jobs, monitor the production pipeline, record QC outcomes, manage fulfillment, and run the financial side of the lab (invoices, estimates, customers, expenses).

The portal handles two distinct print technologies: **aqueous/solvent** (inkjet printers) and **sublimation** (dye-sub presses with heat transfer). Both flow through a unified job list and pipeline view, with technology-specific submission forms and production-state machines.

Every page requires authentication. The root URL redirects immediately to `/print/submit`.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Print Technician** | Production — submit jobs, view monitor, QC | Requires `cap:eagle.print_jobs.read` + `cap:eagle.print_jobs.manage` |
| **Lab Manager** | Full production + business | Add `cap:eagle.print_presets.admin` for device/tax/expense category config |
| **Business Operator** | Business section only — dashboard, billing, invoices, estimates | `cap:eagle.print_jobs.manage` |
| **Unauthenticated** | Login page only | All other routes redirect to `/login` |

**Required capabilities (from `EagleNav`):**

| Capability | Grants Access To |
|-----------|-----------------|
| `cap:eagle.print_jobs.read` | Dashboard, QC & Closeout |
| `cap:eagle.print_jobs.manage` | All production, all business sections |
| `cap:eagle.print_presets.admin` | Devices, Tax Rates, Expense Categories |
| `cap:estimate.admin.create` | New Estimate button on Dashboard |

Legacy tokens: `cap:lab.queue.read` is accepted as equivalent to `cap:eagle.print_jobs.read`; `cap:lab.queue.update` as equivalent to `cap:eagle.print_jobs.manage`.

---

## 3. Architecture

```
Browser (port 3700)
  EagleShell              — full auth gate, left sidebar (EAGLE + Fulfillment badge),
                            topbar (Print Lab label, user avatar, GlobalSearch,
                            NotificationCenter, CollaborationPresence, CortexRail toggle),
                            LiveCursors
    EagleNav              — capability-filtered two-section sidebar nav (Production, Business)
    CortexRail            — scoped to "eagle" (CortexRailProvider scope="eagle")
  app/page.tsx            — root: redirects to /print/submit
  app/print/submit/       — Aqueous/Solvent job submission
  app/sublimation/submit/ — Sublimation job submission
  app/print/              — Production Monitor (unified pipeline)
  app/print/[id]/         — Single job detail
  app/qc/                 — QC Gate & Closeout
  app/fulfillment/        — Fulfillment & Shipping pipeline view
  app/devices/            — Device management
  app/dashboard/          — Business Dashboard
  app/billing/            — Invoices (full CRUD)
  app/estimates/          — Estimates
  app/recurring/          — Recurring billing
  app/credit-notes/       — Credit Notes
  app/customers/          — Customer records
  app/tax-rates/          — Tax rate configuration
  app/expenses/           — Expenses
  app/expense-categories/ — Expense category configuration
  app/vendors/            — Vendor records
  app/products/           — Products & Services catalog
  app/purchase-orders/    — Purchase Orders
  app/reports/            — Reports
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `GET /eagle/production/jobs` | Unified job list with technology, status, search, limit/offset filters |
| `GET /eagle/production/jobs/:id` | Single job detail |
| `POST /eagle/production/jobs/:id/advance` | Advance job to the next production state |
| `POST /eagle/production/jobs/:id/retry` | Reset a failed job to `queued` |
| `POST /eagle/production/jobs/:id/cancel` | Cancel a job (set state to `failed`) |
| `POST /eagle/production/jobs/:id/reprint` | Clone a job as a new queued job (UUID) |
| `GET /eagle/calibration/*` | Calibration profiles and device data |
| `GET /eagle/sublimation/*` | Sublimation material profiles, press profiles |
| EFOS routes (`adminEagle.*`) | QC records, exception requests, job packages, fulfillment close-out |

DB tables used:
- `efos_print_jobs` — all print jobs (aqueous and sublimation)
- `efos_sublimation_jobs` — sublimation-specific job data, joined to print jobs

A job is classified as `sublimation` if `efos_sublimation_jobs.sublimation_job_id` is present; otherwise `aqueous`.

---

## 4. Interface Walkthrough

### Shell

`EagleShell` wraps all pages with:
- **Left sidebar** (hidden on mobile, visible lg+): EAGLE wordmark in orange (`#f77f00`), "Fulfillment" pill badge, capability-filtered `EagleNav`, version label at bottom ("Lab Console v1.2").
- **Topbar**: "Print Lab" section label, user avatar (circle with "T" initial, "Technician" role label), Sign Out button, `GlobalSearch`, `NotificationCenter`, `CollaborationPresence` + Cortex toggle button (⌘⇧K).
- **Mobile nav**: A `<details>` collapsible with `EagleNav` inside.
- **CortexRail** and **LiveCursors** overlays.

### Navigation (EagleNav)

The sidebar is divided into two sections. Items are filtered by capability — actors without the required capability do not see the item. If the filtered list is empty (e.g., no capabilities decoded), the full menu renders as a fallback.

**Production section:**

| Nav Item | Route | Capability |
|----------|-------|-----------|
| Aqueous / Solvent | `/print/submit` | `cap:eagle.print_jobs.manage` |
| Sublimation | `/sublimation/submit` | `cap:eagle.print_jobs.manage` |
| Production Monitor | `/print` | `cap:eagle.print_jobs.manage` |
| QC & Closeout | `/qc` | `cap:eagle.print_jobs.read` |
| Devices | `/devices` | `cap:eagle.print_presets.admin` |
| Fulfillment & Shipping | `/fulfillment` | `cap:eagle.print_jobs.manage` |

**Business section:**

| Nav Item | Route | Capability |
|----------|-------|-----------|
| Dashboard | `/dashboard` | `cap:eagle.print_jobs.read` |
| Invoices | `/billing` | `cap:eagle.print_jobs.manage` |
| Estimates | `/estimates` | `cap:eagle.print_jobs.manage` |
| Recurring | `/recurring` | `cap:eagle.print_jobs.manage` |
| Credit Notes | `/credit-notes` | `cap:eagle.print_jobs.manage` |
| Customers | `/customers` | `cap:eagle.print_jobs.manage` |
| Tax Rates | `/tax-rates` | `cap:eagle.print_presets.admin` |
| Expenses | `/expenses` | `cap:eagle.print_jobs.manage` |
| Expense Categories | `/expense-categories` | `cap:eagle.print_presets.admin` |
| Vendors | `/vendors` | `cap:eagle.print_jobs.manage` |
| Products & Services | `/products` | `cap:eagle.print_jobs.manage` |
| Purchase Orders | `/purchase-orders` | `cap:eagle.print_jobs.manage` |
| Reports | `/reports` | `cap:eagle.print_jobs.manage` |

### Aqueous/Solvent Submit (`/print/submit`)

The aqueous/solvent submission form is for Epson and Canon wide-format inkjet printers. Layout:

**Upload area** — drag-and-drop or click to select image files (multi-file). Each uploaded file is shown as a Placement row.

**Placement row (per image):**
- Image Size (width × height in inches)
- Border Size (with color picker)
- Stroke weight
- Quantity

**Global settings:**
- Printer Fleet — select model from the supported fleet:

| Model | Width | Family |
|-------|-------|--------|
| Epson SC-P7570 | 24" | epson_p9570 |
| Epson SC-P9570 | 44" | epson_p9570 |
| Epson SC-P20570 | 64" | epson_p9570 |
| Canon PRO-2600 | 24" | canon_prograf_pro |
| Canon PRO-4600 | 44" | canon_prograf_pro |
| Canon PRO-6600 | 60" | canon_prograf_pro |

- Media ICC Profile — auto-detected from embedded profile or defaults to Gray Gamma 2.2
- DPI — target output resolution
- Optimize — rendering intent/optimization setting

A `WorkflowStepIndicator` shows progress through the submission steps (upload → configure → review → submit).

### Sublimation Submit (`/sublimation/submit`)

Enterprise sublimation job submission for dye-sub presses. Two-column layout:

**Left column:**
- Upload zone for TIFF source file
- Dual preview: Substrate preview and Transfer Paper preview
- File metadata: pixel dimensions, detected ICC profile, file size

**Right column:**
- **Substrate picker** — three substrate categories, each with a dedicated panel:
  - *ChromaLux / Hard goods* → `CutPiecePanel` (precise cut dimensions)
  - *Fabric* → `RollToRollPanel` (continuous roll settings) or `AopPanel` (All-Over Print garment mapping)
  - *Novelties* → `NoveltyPanel` (product-specific templates)
- **Sublimation controls** (via `SublimationControls`):
  - Mirror image toggle (required for transfer paper inversion)
  - STCC (Sublimation Thermal Color Compensation) — per-channel RGB delta adjustments from material profile
  - 6-channel ink limits: Cyan, Magenta, Yellow, Black, Light Cyan, Light Magenta
  - Press profile selection (links press temperature, dwell time, pressure, cooling time)

Each substrate material carries pre-configured production parameters: press temperature (°F), dwell time (seconds), pressure (PSI), cooling time (seconds), ink limit percentage, dot gain percentage, STCC deltas, and per-channel ink limits.

A `WorkflowStepIndicator` tracks the submission flow.

### Production Monitor (`/print`)

The central job pipeline dashboard. Shows all jobs across both technologies.

**Filter bar:**
- Technology pills: All, Aqueous (blue), Solvent (green), Sublimation (orange)
- Status summary line — live count of jobs by aggregate status:
  - *queued* — waiting in queue
  - *printing* — aggregate of printing, transfer_printing, claimed, decoding, geometry, color, rasterizing, spooling states
  - *pressing* — heat_press state (sublimation only)
  - *complete today* — completed + CLOSED
- "Updated Xs ago" freshness label with manual refresh button
- Text search field (filters by job title or source file path)

**PipelineView** — Kanban-style columns representing pipeline stages. Each job card shows the job title, technology badge, and current state.

**JobDrawer** — clicking a job opens a slide-in panel with full detail: job ID, dimensions, DPI, source file path, current state, and action buttons (advance, retry, cancel, reprint).

### QC Gate (`/qc`)

The quality control closeout interface for EFOS job packages.

**KPI row (4 cards):**
- QC Records total
- Pass count (green)
- Fail count (red)
- Pending Exceptions (amber)

**Two tabs:**

**QC Records tab:**
- *Submit QC Result* panel: Select a pending QC Job Package from a dropdown (packages in `QC` status), or use manual entry. Fields: job_id, job_version, printer_id (optional), media_sku (optional), QC Result (PASS/FAIL), reason_codes as CSV (optional), notes (optional). Submitting a FAIL automatically creates an exception request.
- *Records table*: All QC records with Job, Result badge (PASS/FAIL), Printer, Media, Reason Codes, Created time.

**Exceptions tab:**
- Table: Exception ID, Job, Reason Code, Status badge (pending/approved/denied/applied), Requested By, Created, Actions.
- Pending exceptions show three action buttons: **Approve**, **Deny**, **Apply+Reprint** (approves and immediately queues a reprint of the job).

### Fulfillment & Shipping (`/fulfillment`)

Aggregated view of all EFOS job packages across the full production lifecycle. Tabs: All, Production, QC Gate, Ready to Ship, Closed, Exceptions.

Package status badges:

| Status | Color |
|--------|-------|
| SEALED | Gray |
| VALIDATED | Blue |
| DISPATCHED | Gold |
| PRINTING | Amber |
| QC | Amber |
| CLOSED | Green |
| FAILED | Red |
| CANCELED | Red |

Each row shows the package's latest QC record result and pending exception count. Packages in `CLOSED` status can be closed out from this view.

### Business Dashboard (`/dashboard`)

Financial overview for the lab.

**KPI row (4 cards):**
- **Revenue MTD** — sum of paid invoices in the current calendar month (green)
- **Outstanding AR** — sum of all open invoices (amber)
- **Overdue** — count of open invoices past due (red)
- **Pending Estimates** — total value of draft + sent estimates (orange)

**Header actions:** New Invoice (always visible), New Estimate (visible only with `cap:estimate.admin.create`), New Customer.

**Recent Invoices table** — up to 10 most recent invoices: invoice number, amount, status badge, due date.

Invoice status badges:
- `draft` — gray
- `open` — amber; if overdue: red with "Overdue" label
- `paid` — green
- `void` — gray strikethrough

**Recent Estimates table** — up to 10 most recent estimates: estimate number, amount, status badge, valid until.

Estimate status badges:
- `draft` — gray
- `sent` — blue
- `accepted` — green
- `declined` — red
- `expired` — gray
- `invoiced` — purple

---

## 5. Key Workflows

### Workflow 1 — Submitting an Aqueous Print Job

1. Navigate to **Production → Aqueous / Solvent** (`/print/submit`).
2. Drag image files into the upload zone, or click to browse.
3. For each uploaded image, set the image size, border size and color, stroke weight, and quantity in the Placement row.
4. Select the target printer from the fleet list and confirm the media ICC profile.
5. Set the output DPI and optimize setting.
6. Click **Submit**. The job is created in `queued` state in `efos_print_jobs` and appears in the Production Monitor.

### Workflow 2 — Submitting a Sublimation Job

1. Navigate to **Production → Sublimation** (`/sublimation/submit`).
2. Upload the TIFF source file. Review the pixel dimensions and detected ICC profile in the left column.
3. In the right column, select the substrate category (ChromaLux, Fabric, or Novelty) and configure the panel-specific options (cut dimensions, roll settings, or product template).
4. Select the material. The STCC deltas, press temperature, dwell time, pressure, and ink limits populate automatically from the material profile.
5. Toggle mirror if required (dye-sub transfer paper requires horizontal mirroring).
6. Confirm the press profile and 6-channel ink limits.
7. Click **Submit**. The job is created in `efos_print_jobs` with a linked `efos_sublimation_jobs` record.

### Workflow 3 — Monitoring the Production Pipeline

1. Navigate to **Production → Production Monitor** (`/print`).
2. Use the technology pills to filter to Aqueous, Solvent, or Sublimation if needed.
3. Read the status summary line to get a count of queued, printing, pressing, and complete jobs.
4. Click a job card to open the Job Drawer for full detail.
5. From the Job Drawer, use **Advance** to move the job to the next state, **Retry** to re-queue a failed job, or **Reprint** to clone the job as a fresh queued copy.

### Workflow 4 — Recording a QC Result

1. Navigate to **Production → QC & Closeout** (`/qc`).
2. In the **QC Records** tab, select the pending job package from the dropdown (auto-populated with packages in QC status).
3. Confirm the job_id, job_version, printer_id, and media_sku.
4. Set QC Result to **PASS** or **FAIL**.
5. If FAIL, enter one or more reason codes (comma-separated) and optional notes.
6. Click **Submit QC Record**. On FAIL, an exception request is created automatically and appears in the Exceptions tab.

### Workflow 5 — Resolving an Exception

1. Navigate to **Production → QC & Closeout** (`/qc`) → **Exceptions** tab.
2. Review the pending exception: reason code, job reference, and status.
3. Choose one of three actions:
   - **Approve** — marks the exception approved; the job can proceed to shipping.
   - **Deny** — blocks the job; requires separate disposition.
   - **Apply+Reprint** — approves the exception and immediately clones the job as a new queued reprint.
4. The exception status updates and the records table refreshes.

### Workflow 6 — Issuing an Invoice

1. Navigate to **Business → Dashboard** (`/dashboard`) → click **New Invoice**, or go to **Business → Invoices** (`/billing`) and create from there.
2. Fill in the customer, line items (from the Products & Services catalog), and due date.
3. Save as draft, then send to the customer.
4. When payment is received, mark the invoice as paid.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/eagle-portal/.env.local` | `http://localhost:3000` | Backend API base URL |
| Portal port | `web/eagle-portal/package.json` `dev` script | `3700` | Eagle Portal port |
| Printer fleet | `web/eagle-portal/app/print/submit/page.tsx` (hardcoded `AQ_PRINTER_FLEET`) | 6 models | Add new printer models here; family must match a calibration transport profile |
| Default ICC profile | `web/eagle-portal/app/print/submit/page.tsx` | Gray Gamma 2.2 | Used when no embedded ICC is detected in the uploaded file |
| Job list page size | `GET /eagle/production/jobs` (`limit` default) | 200 | Max jobs returned per request to the production monitor |
| QC packages limit | `app/qc/page.tsx` (hardcoded `{ status: 'QC', limit: 200 }`) | 200 | Max pending QC packages shown in the QC submission dropdown |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Root redirects to `/print/submit` but shows a spinner indefinitely | Auth check hanging — backend down or CORS misconfiguration | Start the backend with `npm run dev:api`. Confirm `NEXT_PUBLIC_API_URL` in `.env.local`. |
| Nav shows no items except an empty sidebar | Actor capabilities not decoded — JWT missing caps claim | Log out and log back in. Verify the token includes `cap:eagle.print_jobs.read` or `cap:eagle.print_jobs.manage`. |
| Submit button does nothing on Aqueous form | No files uploaded | At least one image must be in the Placement list before submission. |
| Sublimation submit fails with material profile error | Selected material has no press profile | Assign a press profile to the material in the Devices configuration, or select a different material. |
| Production Monitor shows no jobs | No jobs in `efos_print_jobs` | Run `node scripts/sim-seed.mjs` to seed sample data. Confirm the backend is running. |
| Job Drawer "Advance" returns 400 | `nextState` field missing from the request | This is a client-side bug — the JobDrawer must include the target state in the advance payload. |
| Job Drawer "Advance" returns 404 | Job ID not found | The job may have been cancelled or deleted. Refresh the Production Monitor. |
| QC Gate shows "No QC job packages available" in dropdown | No packages in QC status | Jobs must be in QC status in the EFOS job package pipeline before they appear here. |
| Dashboard shows $0.00 Revenue MTD | No invoices paid in the current month | Expected for a new lab. Add and pay invoices through the Billing section. |
| New Estimate button is disabled | Actor lacks `cap:estimate.admin.create` | Add the capability via Admin Console → Roles. |
| `500 — INTERNAL_ERROR` on job reprint | Sublimation record insert failed | Check `efos_sublimation_jobs` schema constraints. Confirm the original sublimation job record is intact. |

---

## 8. Troubleshooting

**Problem:** Aqueous submit uploads an image but the Placement row disappears immediately
**Check:** Is the backend file upload endpoint accepting the file? Open browser devtools → Network and check the upload POST response.
**Fix:** Confirm the backend `BODY_LIMIT` is large enough for the file size. The upload must return a valid `UploadResult` with `filePath`, `fileName`, `sha256`, and `sizeBytes` for the Placement row to persist.

---

**Problem:** Sublimation submit shows no materials in the substrate picker
**Check:** Does `GET /eagle/sublimation/materials` return any rows?
**Fix:** Substrate materials are seeded separately. Run the calibration seed or add materials through the Devices section. Without materials, the substrate picker renders empty and press profiles cannot be resolved.

---

**Problem:** Production Monitor job cards do not update after advancing a job
**Check:** Is the refresh triggered after the advance action? The Production Monitor does not auto-poll.
**Fix:** Click the refresh button (↻) after advancing a job state, or re-open the Job Drawer to see the latest state. Real-time push is planned for a future release.

---

**Problem:** Exceptions tab in QC Gate shows no exceptions even after a FAIL submission
**Check:** Did the QC FAIL submission return `auto_exception_request` in the response?
**Fix:** If the auto-exception was not created, check the `api.adminEagle.createQcRecord` handler. Exceptions are auto-created by the EFOS QC service when `qc_result = 'FAIL'`. Confirm the EFOS routes are registered in `src/server.ts`.

---

**Problem:** Fulfillment page shows packages in wrong tabs
**Check:** Are job package status values uppercase? The tab filter matches against uppercase status strings (SEALED, VALIDATED, etc.).
**Fix:** Confirm the backend returns `status` as uppercase. The `STATUS_STYLE` map in `fulfillment/page.tsx` only maps uppercase values — lowercase statuses will render without a color badge.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Eagle Production** | The print lab management portal at port 3700. Covers job submission, production monitoring, QC, fulfillment, and business operations for the ARC print lab. |
| **Aqueous/Solvent** | Inkjet print technology using water-based or solvent-based inks. Submitted at `/print/submit`. Printed on Epson and Canon wide-format inkjet printers. |
| **Sublimation** | Dye-sublimation print technology. A TIFF image is printed onto transfer paper, then heat-pressed onto a substrate material. Submitted at `/sublimation/submit`. |
| **EFOS** | Eagle Fulfillment Operating System — the underlying job and package management system used by the QC Gate and Fulfillment pages. |
| **Job package** | An EFOS unit of work: one versioned, immutable snapshot of a print job at a specific lifecycle stage. QC is performed against a specific job_id + job_version combination. |
| **Production state** | The current stage of a job in the pipeline. Aqueous jobs: queued, printing, completed, failed. Sublimation jobs extend this with additional states (decoding, geometry, color, rasterizing, spooling, transfer_printing, heat_press). |
| **QC Gate** | The quality control closeout stage. Technicians submit a PASS or FAIL outcome for each job package. FAIL outcomes automatically create an exception request. |
| **Exception request** | A formal QC deviation record created when a job FAIL occurs. Must be resolved (approved, denied, or applied with a reprint) before the job can proceed. |
| **Reprint** | A clone of an existing job created with a new UUID and reset to `queued` state. Used to re-run a failed or incomplete job without modifying the original record. |
| **STCC** | Sublimation Thermal Color Compensation — per-channel RGB adjustments applied to correct for color shift introduced by the heat-press transfer process. Values are taken from the substrate material profile. |
| **Press profile** | The combination of press temperature (°F), dwell time (seconds), pressure (PSI), and cooling time (seconds) required for a specific substrate material and heat press. |
| **6-channel ink limits** | Per-channel ink limit settings for sublimation: Cyan (C), Magenta (M), Yellow (Y), Black (K), Light Cyan (Lc), Light Magenta (Lm). Prevents oversaturation on the transfer paper. |
| **Printer fleet** | The set of supported wide-format inkjet printers: 6 models across Epson (P-series UltraChrome Pro12) and Canon (imagePROGRAF PRO LUCIA PRO II) families. |
| **Revenue MTD** | Revenue month-to-date — the sum of all paid invoices in the current calendar month. Displayed on the Business Dashboard. |
| **EagleNav** | The capability-filtered sidebar navigation component. Items are hidden unless the actor holds the required capability. |
| **CortexRail** | The floating AI assistant rail embedded in the Eagle Portal, scoped to production-relevant Cortex tools (scope="eagle"). |
| **WorkflowStepIndicator** | A multi-step progress indicator shown on the job submission forms to show where the technician is in the submission workflow. |
