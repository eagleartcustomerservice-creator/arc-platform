---
chapter: 09
title: "Eagle Customer"
part: "2 — Production"
cluster: "Production"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 09 — Eagle Customer

**Part:** 2 — Production | **Cluster:** Production | **Last updated:** 2026-04-05

---

## 1. Overview

Eagle Customer is the fine-art print ordering portal at port 3800. It is used by collectors, artists, and clients who want to submit artwork files for museum-grade fine-art printing and receive a proofed print job. The portal walks customers through a four-step workflow: upload a file, configure the print (size and paper), approve a rendered proof, and check out.

The portal supports both authenticated users and guests. Unauthenticated visitors are automatically registered as a "guest customer" in the backend (identified by `sessionStorage['eagle_customer_id']`). Logging in links the guest session to a real account.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Guest (unauthenticated)** | Full ordering workflow — upload, build, proof, checkout | Guest customer record created automatically via `POST /v1/eagle/customer/me` |
| **Authenticated customer** | Full + order history, saved assets, projects, quotes, invoices, team | JWT via `arc_access_token` in localStorage |
| **Team member** | Account-level access to shared projects and quotes | Managed via `/account/team` |

---

## 3. Architecture

```
Browser (port 3800)
  EagleCustomerShell      — sidebar nav, topbar, CortexRail (scope="eagle")
  app/page.tsx            — Dashboard
  app/upload/             — Step 1: Upload Files
  app/build/              — Step 2: Build Print (size + paper)
  app/proofs/             — Step 3: Proof Approval
  app/checkout/           — Step 4: Checkout
  app/assets/             — Asset Library
  app/assets/[id]/        — Single asset detail
  app/orders/             — Order history
  app/tracking/           — Shipment tracking
  app/quotes/             — Quotes list
  app/quotes/new/         — Request a Quote form
  app/projects/           — Projects
  app/invoices/           — Invoices & POs
  app/reorder/            — Reorder a past job
  app/account/            — Account Settings
  app/account/team/       — Team management
  app/login/              — Login page (bare layout)
```

**Order state** is persisted client-side throughout the workflow in `localStorage` via `lib/orderDraft.ts` (`getDraft` / `setDraft`). The draft holds `asset_id`, `spec_id`, `order_id`, and other fields needed to link the upload → build → proof → checkout steps.

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `POST /v1/eagle/customer/me` | Create or retrieve a guest customer record |
| `POST /v1/eagle/customer/assets/upload` | Upload a print file (multipart) |
| `GET /v1/eagle/customer/assets/:id/preview` | Asset preview image |
| `POST /v1/eagle/customer/specs` | Create a print specification (size + paper) |
| `POST /v1/eagle/customer/orders` | Create a new order |
| `POST /v1/eagle/customer/orders/:orderId/items` | Add a line item to an order |
| `POST /v1/eagle/customer/proofs` | Trigger proof generation for an order item |
| `GET /v1/eagle/customer/proofs/:id` | Poll proof status |
| `POST /v1/eagle/customer/proofs/:id/approve` | Approve a proof |
| `POST /v1/eagle/customer/proofs/:id/reject` | Reject a proof with a reason |

The backend (`src/routes/eagleCustomer.ts`) handles file upload via `@fastify/multipart`. It extracts image metadata directly from file headers (PNG IHDR, JPEG SOF, TIFF IFD) without external image libraries, returning pixel dimensions, DPI, color space, and bit depth as part of the asset record.

---

## 4. Interface Walkthrough

### Shell (EagleCustomerShell)

`EagleCustomerShell` wraps all non-login pages:
- **Left sidebar** (visible lg+): EAGLE / Fulfillment badge in orange, four-section capability-free nav, "Fine Art Print Portal" label at bottom.
- **Topbar**: "Customer Portal" section label, user avatar ("U"), "My Account" link, Cortex toggle button (⌘⇧K).
- **Mobile nav**: `<details>` collapsible containing all nav sections.
- **CortexRail** overlay (scope="eagle").

### Navigation (4 sections, no capability filtering)

**Overview:**
| Route | Label |
|-------|-------|
| `/` | Dashboard |
| `/assets` | Asset Library |

**Print & Order:**
| Route | Label |
|-------|-------|
| `/upload` | Upload Files |
| `/build` | Build Print |
| `/proofs` | Proof Approval |
| `/checkout` | Checkout |
| `/orders` | Orders |
| `/tracking` | Track Shipment |

**Projects & Quotes:**
| Route | Label |
|-------|-------|
| `/quotes/new` | Request Quote |
| `/quotes` | Quotes |
| `/projects` | Projects |
| `/invoices` | Invoices & POs |
| `/reorder` | Reorder |

**Account:**
| Route | Label |
|-------|-------|
| `/account` | Settings |
| `/account/team` | Team |

### Dashboard (`/`)

Overview page with static layout:

**KPI row (4 cards):** Active Orders, Pending Proofs, Open Quotes, Assets. Values show "—" until data is loaded (data fetching is wired in future iterations; current state shows placeholders).

**Quick Actions (4 cards):**
- Upload Files (`/upload`) — "Add new images to your asset library"
- Start a Print (`/build`) — "Configure paper, size, and finish"
- Request a Quote (`/quotes/new`) — "Get pricing for large or custom projects"
- View Orders (`/orders`) — "Track production and shipping status"

**Recent Orders panel** — shows most recent order records; shows "No orders yet. Upload your first file to get started." when empty.

**Recent Quotes panel** — shows recent quote requests; shows "No quotes yet. Request a quote for custom projects." when empty.

### Step 1 — Upload Files (`/upload`)

The first step in the print ordering workflow. The `OrderStepper` component shows progress: **Upload Files** → Build Print → Proof Approval → Checkout.

**Guest customer creation:** On mount, the page calls `POST /v1/eagle/customer/me` to ensure a customer record exists. The returned customer ID is stored in `sessionStorage['eagle_customer_id']`. If the user is logged in, their account ID is used instead.

**Upload zone:** Drag-and-drop or click to browse. Accepted file types: TIFF (.tif, .tiff), PNG, JPEG, PSD. Multiple files can be uploaded simultaneously.

**Per-file upload flow:**
1. File is validated client-side (type and extension check).
2. Upload sent via XHR to `POST /v1/eagle/customer/assets/upload` with progress tracking.
3. On completion, the backend returns the `AssetMeta` record with dimensions, DPI, and detected metadata.
4. Preflight analysis results are displayed as badges:
   - ✓ (green) — check passed (e.g., "Resolution: 300 DPI")
   - ⚠ (amber) — warning (e.g., "Low DPI: 72 — may print poorly at large sizes")
   - ✗ (red) — error (e.g., "Unsupported color space")

After a successful upload, the asset ID is saved to the order draft and the customer navigates to `/build`.

### Step 2 — Build Print (`/build`)

The second step. The `OrderStepper` shows: Upload Files → **Build Print** → Proof Approval → Checkout.

**Asset preview** — the uploaded image is shown using `GET /v1/eagle/customer/assets/:id/preview`.

**Print size selector** — 25 sizes across 5 categories:

| Category | Sizes |
|----------|-------|
| Small | 5×7", 8×10", 8×12" |
| Medium | 11×14", 12×16", 12×18" |
| Large | 16×20", 16×24", 18×24", 20×24", 20×30" |
| XL | 24×30", 24×36", 30×40", 36×48", 40×60" |
| Square | 8×8", 12×12", 16×16", 20×20", 24×24", 30×30" |
| Panoramic | 12×36", 16×48", 20×60" |

Sizes are grouped by fit quality relative to the uploaded image's aspect ratio:
- **Best Fit** — aspect ratio within ~5% of the image
- **Slight Crop** — small crop required
- **Needs Crop** — significant crop required

**Paper/substrate selector** — 5 options:

| Paper | Finish | Rate ($/in²) |
|-------|--------|--------------|
| Fine Art Matte | Matte | $0.15 |
| Baryta Fine Art | Baryta | $0.22 |
| Metallic Pearl | Metallic | $0.20 |
| Archival Glossy | Gloss | $0.18 |
| Gallery Canvas | Canvas | $0.25 |

Price is computed from the selected size (square inches) × paper rate. Displayed in real time as the customer selects options.

On submit:
1. Creates a print spec: `POST /v1/eagle/customer/specs` (size code, paper ID, crop mode)
2. Creates an order: `POST /v1/eagle/customer/orders`
3. Adds the order item: `POST /v1/eagle/customer/orders/:orderId/items` (linking asset + spec)
4. Spec ID and order ID are saved to the order draft.
5. Navigates to `/proofs`.

### Step 3 — Proof Approval (`/proofs`)

The third step. The `OrderStepper` shows: Upload Files → Build Print → **Proof Approval** → Checkout.

**Proof lifecycle:**

| Status | Badge | Description |
|--------|-------|-------------|
| `pending` | Gray "Pending" | Proof request queued |
| `rendering` | Blue "Rendering…" | Backend rendering the proof image |
| `ready` | Orange "Ready for Review" | Render complete; customer can review |
| `approved` | Green "Approved" | Customer approved; ready for checkout |
| `rejected` | Red "Rejected" | Customer rejected; requires revision |

**Proof generation:** On mount, `POST /v1/eagle/customer/proofs` is called to trigger proof rendering for the order item in the draft. The page then polls `GET /v1/eagle/customer/proofs/:id` until the status changes from `rendering` to `ready`.

**Proof review:** When `ready`, the rendered proof image (from `render_url`) is displayed with the effective DPI and crop mode. Two action buttons:
- **Approve** — calls `POST /v1/eagle/customer/proofs/:id/approve`; status changes to `approved`; navigates to `/checkout`
- **Reject** — shows a reason input field; calls `POST /v1/eagle/customer/proofs/:id/reject` with the reason string; status changes to `rejected`

If rejected, the customer can revise the spec and retrigger the proof.

**Proof fields:** id, order_item_id, asset_id, spec_id, crop_mode, version, render_url, dpi_effective, created_at.

### Step 4 — Checkout (`/checkout`)

Final step. Collects payment and shipping information to place the order. The order draft contains the approved proof and order IDs. (Checkout implementation is wired to the order created in the Build Print step.)

### Asset Library (`/assets`, `/assets/[id]`)

All uploaded files for the customer's account. Each asset record shows dimensions, DPI, color space, bit depth, file size, and upload date. The single asset view (`/assets/[id]`) shows the full preview and linked order history for that file.

---

## 5. Key Workflows

### Workflow 1 — Ordering a Fine-Art Print (Full Flow)

1. Navigate to Eagle Customer at `http://localhost:3800`.
2. Click **Upload Files** from the Dashboard or sidebar.
3. Drag your TIFF, PNG, or JPEG onto the upload zone. Review the preflight results.
4. If preflight shows errors (e.g., low DPI), consider re-exporting at 300 DPI.
5. After upload completes, click **Continue to Build Print**.
6. Select the desired print size. Sizes are sorted by fit quality — choose a "Best Fit" to avoid unintended crop.
7. Select the paper substrate (Fine Art Matte is the default).
8. Review the estimated price.
9. Click **Continue to Proof Approval**. The system generates a rendered proof.
10. When the proof is ready, review the `render_url` image. Verify crop and color appearance.
11. Click **Approve Proof** if satisfied, or **Reject** with a reason if revision is needed.
12. After approval, proceed to **Checkout** to complete the order.

### Workflow 2 — Requesting a Quote

1. Navigate to **Projects & Quotes → Request Quote** (`/quotes/new`).
2. Fill in the project details: product type, quantity, dimensions, and any special requirements.
3. Submit the quote request.
4. The quote appears in **Quotes** (`/quotes`) with a pending status.
5. Eagle lab responds with a price via the quote system. Accept or decline from the quotes list.

### Workflow 3 — Reordering a Past Job

1. Navigate to **Orders** or **Reorder** in the sidebar.
2. Find the original order.
3. Click **Reorder** to create a new order using the same asset and spec as the original.
4. Confirm or adjust the print size and paper, then proceed through the proof and checkout steps.

### Workflow 4 — Rejecting and Revising a Proof

1. Navigate to **Proof Approval** (`/proofs`).
2. Review the rendered proof image. If the crop or color is not correct, click **Reject**.
3. Enter a reason (e.g., "Crop is cutting the subject's head — please use fit-to-print mode").
4. The proof status changes to `rejected`.
5. Return to **Build Print** (`/build`), adjust the size or crop mode, and re-submit.
6. A new proof version is generated. Return to `/proofs` to review.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/eagle-customer/.env.local` | `http://localhost:3000` | Backend API base URL |
| Portal port | `web/eagle-customer/package.json` `dev` script | `3800` | Eagle Customer portal port |
| Guest customer storage | `web/eagle-customer/app/upload/page.tsx` | `sessionStorage['eagle_customer_id']` | Guest customer ID persists for the browser session only |
| Order draft storage | `web/eagle-customer/lib/orderDraft.ts` | `localStorage['eagle_order_draft']` | Draft persists across page refreshes; cleared at checkout completion |
| Accepted upload types | `src/routes/eagleCustomer.ts` (`ALLOWED_EXTENSIONS`, `allowedMimes`) | TIFF, PNG, JPEG, PSD | File type whitelist for uploads |
| Proof poll interval | `web/eagle-customer/app/proofs/page.tsx` (setInterval) | Inferred from polling logic | The page polls `GET /v1/eagle/customer/proofs/:id` until status ≠ rendering |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Upload zone shows error | File type not accepted | Use TIFF, PNG, JPEG, or PSD. Formats like HEIC and BMP are not accepted. |
| Preflight shows "error" badge for DPI | Image resolution below recommended threshold (300 DPI for fine-art) | Re-export the source file at 300 DPI or higher before uploading. |
| "No file found. Please restart the workflow from Upload." on proof page | `draft.asset_id` is missing | The order draft was cleared or the session expired. Start from `/upload` again. |
| Proof status stays at "Rendering…" indefinitely | Backend proof render job is stuck or failing | Check the backend logs for `POST /v1/eagle/customer/proofs` errors. The proof renderer may require a queue processor to be running. |
| Proof shows "404 Not Found" on `render_url` | Proof image was not generated or was stored at a path not accessible to the browser | Check the backend file storage configuration. The `render_url` must be a publicly accessible URL or served through the API. |
| Build Print price shows $0.00 | Paper rate or size dimensions are missing from the calculation | Confirm a paper option and print size are both selected. Price = square_inches × rate. |
| Guest customer creation returns 500 | `POST /v1/eagle/customer/me` failed | Confirm the backend is running and the `eagleCustomer` routes are registered in `src/server.ts`. |
| Checkout page does not show order summary | `order_id` is missing from the order draft | The Build Print step must complete (order + item creation) before navigating to checkout. Do not skip `/build`. |

---

## 8. Troubleshooting

**Problem:** Upload succeeds but the dashboard still shows no assets
**Check:** Is the asset being saved to the database? Check `POST /v1/eagle/customer/assets/upload` response — does it return an `asset_id`?
**Fix:** The Asset Library reads from the server, but some pages use the local draft instead. Confirm the backend is persisting the uploaded file and asset record. If the database is in-memory (test mode), assets are lost on restart.

---

**Problem:** Proof polling runs forever — status never changes from "rendering"
**Check:** Is the proof render queue processor running? The proof render job is enqueued asynchronously.
**Fix:** Eagle Customer's proof generation may require a background worker to process the render queue. Check the server logs for queue activity. If no queue processor is configured, the status stays at `pending` or `rendering` indefinitely.

---

**Problem:** Build Print step shows the asset preview as a broken image
**Check:** Does `GET /v1/eagle/customer/assets/:id/preview` return a valid image?
**Fix:** If the backend returns 404, the preview generation failed or the asset was not stored at the expected path. Check the upload handler's file storage configuration.

---

**Problem:** Navigating away from the proof page and back shows a blank state
**Check:** Is the order draft still in localStorage?
**Fix:** The proof page reads `draft.asset_id` from `getDraft()`. If `clearDraft()` was called, the draft is gone. Check if any action triggered a draft clear prematurely.

---

**Problem:** "My Account" in the topbar does nothing (no profile page)
**Check:** Is the `/account` route rendering?
**Fix:** The "My Account" label in the topbar links to `/account` (the Settings page in the Account nav section). If the page is blank, the settings form may require authentication. Sign in at `/login` to access account pages.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Eagle Customer** | The fine-art print ordering portal at port 3800. Used by collectors and clients to upload artwork, configure prints, approve proofs, and check out. |
| **Guest customer** | An unauthenticated user who is automatically registered as a lightweight customer record. Identified by `sessionStorage['eagle_customer_id']`. Linking to a real account requires login. |
| **Order draft** | The client-side state object (stored in localStorage) that links the upload, build, and proof steps. Contains asset_id, spec_id, and order_id. |
| **Print spec** | A print configuration record containing the selected size code, paper ID, crop mode, and computed dimensions. Created via `POST /v1/eagle/customer/specs`. |
| **Preflight** | Automated file analysis run after upload. Checks DPI, color space, bit depth, and file integrity. Results shown as pass/warning/error badges. |
| **Proof** | A rendered preview image showing how the uploaded artwork will look at the selected print size on the selected paper. Must be approved before printing begins. |
| **Proof version** | Proofs are versioned. If a proof is rejected and a new spec is submitted, a new proof version (v2, v3, etc.) is created for the same order item. |
| **Crop mode** | How the image is fitted to the print area: fit (scale to fit, leaving no crop) or fill (scale and crop to fill the area). |
| **Best Fit** | A print size whose aspect ratio closely matches the uploaded image — no significant crop required. |
| **dpi_effective** | The DPI at which the image will actually be printed at the chosen size, computed from the image's pixel dimensions and the physical print dimensions. |
| **OrderStepper** | The four-step progress indicator shown on the upload, build, proof, and checkout pages: Upload Files → Build Print → Proof Approval → Checkout. |
| **Asset Library** | The customer's collection of all uploaded files, accessible at `/assets`. Persists across sessions for authenticated users. |
| **Baryta** | A silver halide-style fine-art paper with a warm, fiber-based feel. The premium paper option in the Eagle Customer catalog. |
