---
chapter: 10
title: "Eagle Print"
part: "2 — Production"
cluster: "Production"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 10 — Eagle Print

**Part:** 2 — Production | **Cluster:** Production | **Last updated:** 2026-04-05

---

## 1. Overview

Eagle Print Studio is the public-facing print services storefront at port 4000. It serves artists, galleries, publishers, and commercial clients who need museum-grade giclée, large-format, and commercial fulfillment printing. The site has no login requirement — visitors browse services, get instant price estimates, and submit print-on-demand orders as guests.

The portal brands as "EAGLE Print Studio" and covers three service lines: Giclée & Fine Art Printing (cotton rag and baryta papers, Epson UltraChrome Pro12 inks), Large-Format & Exhibition Printing (up to 120" wide, G7 Master certified), and Commercial Fulfillment (scalable volume production with drop-shipping and a REST API).

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Public visitor** | Full read + order submission | No account required; orders are submitted as guests |
| **Gallery / publisher** | Same as public | Bulk and commercial clients use the quote flow |
| **Returning customer** | No session persistence in this portal | Order history is tracked in Eagle Customer (port 3800) |

No authentication, no capability checks. The portal is entirely public. Clients needing order history, saved assets, and proof management should use Eagle Customer (port 3800) with an account.

---

## 3. Architecture

```
Browser (port 4000)
  layout.tsx              — no sidebar; wraps Providers + body; fonts: Inter, Inter Tight
  app/page.tsx            — Home: trust signals, service highlights, HowItWorks, PrintCalculator
  app/services/           — Service descriptions (Giclée, Commercial, Large-Format, Rigid)
  app/order/              — 3-step print-on-demand order flow
  app/pricing/            — Pricing tables + volume tiers + PrintCalculator + FAQ
  app/materials/          — Substrate catalog and descriptions
  app/about/              — About Eagle Print Studio
  app/contact/            — Contact form / quote request
  app/returns/            — Returns policy
  app/privacy/            — Privacy policy
  app/shipping-policy/    — Shipping policy
  app/terms/              — Terms of service
  components/
    NavBar                — Sticky topbar: brand, nav links, Get a Quote / Start an Order CTAs
    Footer                — Footer with links and policies
    PrintCalculator       — Interactive pricing estimator
    HowItWorks            — Static 3-step process explainer
    pod/UploadZone        — File drag-and-drop upload step
    pod/ConfigurePanel    — Size, paper, quantity configuration step
    pod/PricingResult     — Order summary and submit step
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `GET /v1/print/sizes` | Printable size catalog (`fetchPrintSizes`) |
| `GET /v1/print/papers` | Paper/substrate catalog (`fetchPrintPapers`) |
| `POST /v1/print/price` | Server-side price calculation (`calculatePrice`) |

All three routes have static client-side fallbacks. If the API is unreachable, the `/order` page uses hardcoded size and paper lists so the ordering flow still functions.

---

## 4. Interface Walkthrough

### Header (NavBar)

Sticky header on all pages:
- **Brand** — "EAGLE" in orange + "Print Studio" pill
- **Desktop nav** — six links: Services, Order, Pricing, Materials, About, Contact
- **CTAs** — "Get a Quote" (links to `/contact`) + "Start an Order" (orange button → `/order`)
- **Mobile** — hamburger menu with all nav links and a "Start an Order" CTA

### Home Page (`/`)

Five sections:

**Trust signals strip** — Five badges under the hero:
- G7 Colour Certified
- 12-Colour Gamut
- Archival Inks
- Up to 120" Wide
- Nationwide Shipping

**Service highlights** — Summary cards for each service line: Giclée & Fine Art, Commercial Fulfillment, Large-Format & Exhibition, Rigid Substrates. Each card links to `/services`.

**How It Works** — `HowItWorks` component: three steps (Upload, Configure, Print & Ship).

**Print Calculator** — `PrintCalculator` embedded on the homepage for quick price estimates.

**CTA section** — "Ready to order?" with Start an Order and Get a Quote buttons.

### Order Page (`/order`) — 3-Step POD Flow

Step indicator: **Upload** → Configure → Review.

**Step 1 — Upload (`UploadZone`):**
- Drag-and-drop or click to browse.
- Accepted formats: TIFF, PSD, PDF, JPEG, PNG.
- Recommended: 300 DPI in Adobe RGB or sRGB.
- On success, file is staged and step advances to Configure.

**Step 2 — Configure (`ConfigurePanel`):**
- **Print Size** — loaded from `GET /v1/print/sizes` (fallback to 15 hardcoded sizes from 8×8" to 40×60"):

| Size | Dimensions |
|------|-----------|
| 8×8" | Square small |
| 8×10" | Portrait small |
| 10×10" | Square small |
| 11×14" | Portrait medium |
| 12×12" | Square medium |
| 16×16" | Square medium |
| 16×20" | Portrait large |
| 20×20" | Square large |
| 20×24" | Portrait large |
| 24×24" | Square large |
| 24×36" | Portrait XL |
| 30×30" | Square XL |
| 30×40" | Portrait XL |
| 40×40" | Square XXL |
| 40×60" | Portrait XXL |

- **Paper** — loaded from `GET /v1/print/papers` (fallback to 6 options):

| Paper | Category | Weight |
|-------|----------|--------|
| Hahnemühle Photo Rag | Cotton Rag | 308gsm |
| Hahnemühle German Etching | Cotton Rag | 310gsm |
| Canson Platine Fibre Rag | Baryta | 310gsm |
| Epson Hot Press Bright | Cotton Rag | 330gsm |
| Canson Baryta Photographique II | Baryta | 310gsm |
| Standard Photo Paper | Photo Paper | 240gsm |

- **Quantity** — integer input; volume discounts applied automatically.
- **Price preview** — `PricingResult` shows estimated total from `POST /v1/print/price`.

**Step 3 — Review + Submit:**
- Summary: uploaded file, size, paper, quantity, price.
- Submit button places the order.

### Services (`/services`)

Four service sections:

**Giclée & Fine Art Printing:**
- Epson UltraChrome Pro12 inks (12 channels including Violet and Orange)
- Max width: 64 inches
- Resolution: 2400 × 1200 dpi
- Archival rating: 100+ years (OBA-free)
- Papers: Hahnemühle Photo Rag 308gsm, German Etching 310gsm, Canson Platine Fibre Rag 310gsm, Epson Hot Press Bright 330gsm, Canson Baryta Photographique II 310gsm
- Soft proof + hard proof available

**Commercial Fulfillment:**
- Volume from 5+ units with dedicated account management for 100+ unit orders
- Turnaround: 48 hrs standard / 24 hrs rush
- Packaging: archival tissue + rigid mailer
- Drop-shipping direct to customers
- REST API for automated ordering
- All fine art papers, standard photo papers, canvas (stretched & rolled), rigid substrates on request

**Large-Format & Exhibition Printing:**
- Up to 120 inches wide (roll-fed)
- Presses: Epson SC-P20000, Canon imagePROGRAF Pro-6100
- G7 Master certified color consistency (multi-panel and multi-location runs)
- Ideal for gallery exhibitions, museum installations, trade shows, architectural interiors

**Rigid Substrates:**
- ChromaLuxe Metal, Aluminium Dibond, Acrylic Face-Mount

### Pricing (`/pricing`)

**Fine Art Print Pricing (per print, standard qty):**

| Size | Cotton Rag | Baryta | Canvas |
|------|-----------|--------|--------|
| 8×10" | $2.88 | $2.56 | $3.52 |
| 11×14" | $5.54 | $4.93 | $6.78 |
| 16×20" | $11.52 | $10.24 | $14.08 |
| 20×24" | $17.28 | $15.36 | $21.12 |
| 24×36" | $31.10 | $27.65 | $38.02 |
| 30×40" | $43.20 | $38.40 | $52.80 |
| 40×60" | $86.40 | $76.80 | $105.60 |

**Rigid Substrate Pricing:**

| Size | Metal | Dibond | Acrylic |
|------|-------|--------|---------|
| 8×10" | $6.08 | $5.12 | $7.20 |
| 11×14" | $11.70 | $9.86 | $13.86 |
| 16×20" | $24.32 | $20.48 | $28.80 |
| 20×24" | $36.48 | $30.72 | $43.20 |
| 24×36" | $65.66 | $55.30 | $77.76 |
| 30×40" | $91.20 | $76.80 | $108.00 |
| 40×60" | $182.40 | $153.60 | $216.00 |

**Volume Discounts:**

| Quantity | Discount |
|----------|---------|
| 1 – 4 | Standard pricing |
| 5 – 24 | 10% off |
| 25 – 99 | 20% off |
| 100 – 499 | 30% off |
| 500+ | 40% off |

The `PrintCalculator` on the pricing page computes live estimates using substrate base rates ($/sq in) × finish multiplier × quantity-tier discount.

**Substrate base rates (PrintCalculator):**

| Substrate | Rate ($/sq in) |
|-----------|---------------|
| Fine Art Cotton Rag | $0.018 |
| Baryta Photo Paper | $0.016 |
| Gallery-Wrap Canvas | $0.022 |
| ChromaLuxe Metal | $0.038 |
| Aluminium Dibond | $0.032 |
| Acrylic Face-Mount | $0.045 |
| Standard Photo Paper | $0.008 |

**Finish multipliers:** None (1.0×), Matte Coating (1.05×), Gloss Coating (1.05×), Satin Coating (1.05×).

### Materials (`/materials`)

Detailed descriptions of each substrate category: cotton rag papers, baryta papers, canvas, rigid substrates (metal, dibond, acrylic). Includes material specs, typical use cases, and care instructions.

### Contact (`/contact`)

Quote request and general inquiry form. For commercial and volume orders, the contact form is the entry point for a dedicated quote workflow.

---

## 5. Key Workflows

### Workflow 1 — Placing a Single Print Order

1. Navigate to Eagle Print Studio at `http://localhost:4000`.
2. Click **Start an Order** in the header.
3. Upload the print file (TIFF, PSD, PDF, JPEG, or PNG) to the upload zone.
4. Select the print size (from the dropdown or by clicking a size card).
5. Select the paper substrate.
6. Enter the quantity.
7. Review the price in the `PricingResult` panel.
8. Click **Submit Order** to place the order.

### Workflow 2 — Getting a Price Estimate

1. Navigate to `/pricing` or scroll to the `PrintCalculator` on the home page.
2. Select a substrate, finish, print dimensions (width × height in inches), and quantity.
3. The estimated price updates in real time.
4. For an accurate per-item price at a specific size, refer to the pricing tables on `/pricing`.

### Workflow 3 — Requesting a Commercial Quote

1. Navigate to **Contact** (`/contact`).
2. Fill in the inquiry form: project type, quantity, size, substrate, delivery requirements, and contact details.
3. Submit the form. The Eagle team responds with a custom quote for volume pricing, drop-shipping, or special requirements.

### Workflow 4 — Reviewing Service Specifications

1. Navigate to **Services** (`/services`).
2. Review the four service sections (Giclée, Commercial, Large-Format, Rigid).
3. Check the spec tables for max width, resolution, ink system, and archival ratings before submitting files.
4. For Giclée printing, confirm the file is at 300 DPI in Adobe RGB or sRGB before upload.

### Workflow 5 — Understanding Materials

1. Navigate to **Materials** (`/materials`) to read detailed substrate descriptions.
2. Use this page to explain the differences between cotton rag, baryta, and rigid substrates to clients selecting a finish for their print.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/eagle-public/.env.local` | `http://localhost:3000` | Backend API base URL for print size/paper/price API calls |
| Portal port | `web/eagle-public/package.json` `dev` script | `4000` | Eagle Print Studio port |
| Fallback sizes | `web/eagle-public/app/order/page.tsx` (`FALLBACK_SIZES`) | 15 sizes (8×8" to 40×60") | Used when `GET /v1/print/sizes` is unavailable |
| Fallback papers | `web/eagle-public/app/order/page.tsx` (`FALLBACK_PAPERS`) | 6 papers | Used when `GET /v1/print/papers` is unavailable |
| PrintCalculator substrate rates | `web/eagle-public/components/PrintCalculator.tsx` (`SUBSTRATES`) | 7 substrates | $/sq in base rates for the static price estimator |
| Volume tier discounts | `web/eagle-public/components/PrintCalculator.tsx` (`QTY_TIERS`) | 5 tiers | Applied in calculator; should match backend pricing logic |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Size/paper dropdowns show fallback values | `GET /v1/print/sizes` or `GET /v1/print/papers` unavailable | The order page has static fallbacks — ordering still works. Start the backend to load live catalog data. |
| Price estimate shows $0 in Configure step | Size or paper not yet selected | Select both a print size and a paper substrate before the price preview renders. |
| Upload zone shows file type error | Submitted file is not TIFF, PSD, PDF, JPEG, or PNG | Convert the file to a supported format. |
| Order submission fails | Backend order submission endpoint not reachable | Confirm `NEXT_PUBLIC_API_URL` and that the backend is running. Check browser devtools for the failed request. |
| PrintCalculator shows $0 | Width or height input is 0 or blank | Enter positive dimensions in both the width and height fields. |

---

## 8. Troubleshooting

**Problem:** `/order` page loads but size and paper dropdowns are empty (no fallback either)
**Check:** Did the fallback arrays import correctly? Are `FALLBACK_SIZES` and `FALLBACK_PAPERS` exported from `lib/printApi`?
**Fix:** The order page uses static arrays if the API fails. If dropdowns are genuinely empty, check that the component renders `FALLBACK_SIZES` when `fetchPrintSizes` returns an empty array or an error. The fallback should prevent empty state.

---

**Problem:** PrintCalculator shows incorrect prices compared to the pricing tables
**Check:** Are the `SUBSTRATES` base rates in `PrintCalculator.tsx` current?
**Fix:** The calculator uses local $/sq in rates. If pricing was updated in the backend or pricing tables, update the `basePerSqIn` values in `PrintCalculator.tsx` to match.

---

**Problem:** Site is fully public but shows a blank page at port 4000
**Check:** Did `npm run dev` start for `eagle-public`?
**Fix:** From the repo root, run the eagle-public dev server: `npm run dev --workspace=web/eagle-public`. Alternatively use the top-level dev script that starts all portals.

---

**Problem:** Order submit button does nothing
**Check:** Is the review step reached? The submit button only appears on Step 3 (Review).
**Fix:** Ensure the workflow progresses through Upload (Step 1) and Configure (Step 2) before the Review panel renders. A file must be uploaded and a size + paper selected before Step 3 is accessible.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Eagle Print Studio** | The public-facing fine-art print storefront at port 4000. Branded as "EAGLE Print Studio." |
| **Giclée** | High-resolution inkjet printing using archival pigment inks on fine art papers. Etymology from French "to spray." Eagle's giclée service uses Epson UltraChrome Pro12 inks rated for 100+ year display life. |
| **Cotton Rag** | Fine art paper made from cotton fibres (no wood pulp). Acid-free, archival. Examples: Hahnemühle Photo Rag, German Etching. |
| **Baryta** | A silver halide-based photographic paper with a semi-gloss surface and warm, fiber-based texture. Examples: Canson Platine Fibre Rag, Canson Baryta Photographique II. |
| **ChromaLuxe Metal** | An aluminium panel with a white polymer coating, printed using dye-sublimation. Produces vibrant, scratch-resistant prints. |
| **Dibond** | Aluminium composite panel (two thin aluminium sheets bonded to a polyethylene core). Rigid, lightweight, used for large-format display prints. |
| **Acrylic Face-Mount** | A print face-mounted behind acrylic (plexiglass). Produces high-gloss, gallery-quality depth effect. |
| **G7 Master Certification** | An industry colour management standard (IDEAlliance). G7 Master certified presses deliver consistent, neutral grey reproduction and predictable colour across multiple print runs. |
| **UltraChrome Pro12** | Epson's professional 12-colour wide-format pigment ink system, including Violet and Orange channels for expanded colour gamut. |
| **PrintCalculator** | The interactive client-side price estimator on the home and pricing pages. Computes estimates from substrate base rates × finish multiplier × volume discount. |
| **POD (Print on Demand)** | The order flow at `/order`: upload a file, configure size/paper/quantity, and submit — no minimum quantity required. |
| **Drop-shipping** | Shipping a commercial order directly to the end customer on behalf of the orderer. Available via the commercial fulfillment service. |
| **Hard proof** | A physical test print produced before a production run to verify colour accuracy. Available for any substrate at the cost of a single print plus a proofing fee. |
| **ConfigurePanel** | The Step 2 component in the order flow. Presents size, paper, and quantity inputs with live price preview. |
| **UploadZone** | The Step 1 component in the order flow. Drag-and-drop file upload area for print files. |
