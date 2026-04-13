---
chapter: 12
title: "Chroma Public"
part: "3 — Creative"
cluster: "Chroma Capture"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 12 — Chroma Public

**Part:** 3 — Creative | **Cluster:** Chroma Capture | **Last updated:** 2026-04-05

---

## 1. Overview

Chroma Public (`web/chroma`, port **3900**) is the public-facing storefront for **Chroma Capture Labs** — ARC's fine art digitization service. It allows any visitor (no account required to browse) to learn about capture services, compare pricing, and book a session online.

The site's purpose is to convert artists, galleries, and collectors into paying clients. It presents three capture tiers (Standard, Pro, Quick Scan) across two ownership models (Eagle-Retained and Artist IP Buyout), accepts bookings with Stripe-powered checkout, and explains how Chroma's digital masters feed into the broader ARC ecosystem.

Chroma Public is fully static-renderable for marketing content and dynamically loads service catalog and availability data from the ARC backend at runtime. It has no authentication wall — anyone can browse, price, and book. Authentication is required only to create a booking hold (log in before checkout).

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Artist / Creator | Full public access; must log in to complete hold | Books sessions for their own artwork |
| Collector / Gallerist | Full public access; must log in to complete hold | Books sessions for works in their collection |
| Institutional client | Full public access; must log in to complete hold | Museums, archives, estates |
| Chroma operator | Via Eagle Portal, not this storefront | Manages schedule and capacity on the backend |
| Anonymous visitor | Browse only — no hold creation | Can view pricing, services, and available dates |

No capabilities are required to browse the storefront. The capability `cap:chroma.booking.create` is implicitly required server-side to create a hold (any authenticated user with a valid JWT is treated as having this access).

---

## 3. Architecture

```
Browser → Next.js 15 (port 3900)
              │
              ├── Static pages: /, /services, /pricing, /about, /support
              └── Dynamic pages: /book, /book/[serviceId], /book/checkout, /book/confirmation
                        │
                        └── ARC API (port 3000)
                                ├── GET  /v1/chroma/booking/services         — public
                                ├── GET  /v1/chroma/booking/availability     — public
                                ├── POST /v1/chroma/booking/holds            — auth required
                                ├── GET  /v1/chroma/booking/holds/:id        — auth required
                                └── POST /v1/chroma/booking/checkout         — auth required (Stripe)
```

**Key dependencies:**

- `@arc/shared/lib/api-client` — typed API client with `configureApi()` + `request()` helpers
- `@arc/shared/lib/types` — `ChromaServiceDTO`, `ChromaAvailableSlotDTO`, `ChromaBookingHoldDTO`
- `@arc/shared/components` — `BookingCalendar` shared calendar widget
- `web/chroma/lib/pricing.ts` — local pricing logic (no API call needed; matrix is embedded in the client)
- **Stripe Checkout** — backend creates a Stripe Checkout Session; browser redirects to `stripe.com` to complete payment

**Backend services:**

- `ChromaAvailabilityService` — reads `chroma_services`, `chroma_resources`, `chroma_bookings`, `chroma_booking_holds` to compute open slots
- `ChromaHoldService` — manages 10-minute exclusive holds in `chroma_booking_holds`

**Database tables:** `chroma_services`, `chroma_resources`, `chroma_locations`, `chroma_bookings`, `chroma_booking_holds`, `chroma_booking_intake`

---

## 4. Interface Walkthrough

### NavBar

Sticky top bar (`components/NavBar.tsx`) present on every page.

| Element | Description |
|---------|-------------|
| **CHROMA Studio** logo | Links to `/` |
| **Services** | Links to `/services` |
| **Pricing** | Links to `/pricing` |
| **About** | Links to `/about` |
| **Support** | Links to `/support` |
| **Book a Session** (blue gradient button) | Links to `/book`; also in mobile hamburger menu |
| Active link highlight | Teal (`#00b4d8`) background on current route |
| Hamburger menu | Collapses to icon on mobile |

### Home Page (`/`)

Five sections:

1. **Hero** — Full-width gradient with large CHROMA logo (upper-right, desktop only). Headline: "Museum-Grade Digital Capture for Fine Art." Three trust badges inline: Insured & Bonded, Blockchain Certified, Sub-Pixel Accuracy. CTAs: **Book a Session** → `/book` and **View Pricing** → `/pricing`.

2. **TrustStrip** — Four horizontal trust signals in a 2×2 grid (mobile) / 4-column strip (desktop): Museum-Grade, Fully Insured, Blockchain Verified, Sub-Pixel Capture.

3. **ServiceHighlights** — Three cards for the capture tiers:
   - *Standard Capture* (teal) — 100MP, color-calibrated, print-ready, digital certificate
   - *Pro Capture* (gold) — 150MP+, multi-spectral, texture/depth, 3D surface data
   - *Quick Scan* (green) — fast turnaround, batch, basic color, web-ready

4. **HowItWorks** — Four-step horizontal process flow: **01 Book → 02 Bring → 03 Capture → 04 Receive**. Connected with horizontal divider lines on desktop.

5. **CTA Section** — "Ready to Digitize Your Art?" call-to-action block with Book and Compare Pricing buttons.

### Services Page (`/services`)

Three detailed service cards (Standard / Pro / Quick Scan), each with:
- **Specifications table** — Resolution, Color Accuracy (Delta E), Output Formats, Color Profile, Turnaround
- **Included items** checklist
- **Best For** description
- **Book Now** button

Below the service cards: a six-step **Our Process** grid — Intake & Assessment → Preparation → Capture → Processing → Quality Control → Delivery.

| Service | Resolution | Color Accuracy | Turnaround |
|---------|-----------|----------------|-----------|
| Standard Capture | Up to 100MP | ΔE < 2 | 3–5 business days |
| Pro Capture | 150MP+ | ΔE < 1 | 5–7 business days |
| Quick Scan | Up to 50MP | ΔE < 3 | 1–2 business days |

### Pricing Page (`/pricing`)

Four sections:

1. **PricingCalculator** (left column, 2/5 width) — interactive widget where user enters dimensions (width + height in inches) and selects capture level and ownership model; displays calculated price in real time using the embedded `pricing.ts` matrix.

2. **Full Price Table** (right column, 3/5 width) — 4-row × 4-column matrix by size tier × ownership model × capture level:

| Size Tier | Longest Side | Eagle-Retained Std | Eagle-Retained Pro | Buyout Std | Buyout Pro |
|-----------|-------------|--------------------|--------------------|------------|------------|
| Small | ≤ 24" | $150 | $300 | $400 | $650 |
| Medium | 25–48" | $250 | $450 | $600 | $900 |
| Large | 49–72" | $400 | $700 | $850 | $1,200 |
| Oversize | 73"+ | $600 | $1,000 | $1,200 | $1,800 |

3. **Ownership Models** comparison via `RightsSummary` component:
   - *Eagle-Retained* — lower cost; Eagle retains reproduction/licensing rights; artist receives print-ready files + personal use license
   - *Artist IP Buyout* — full ownership; artist retains all IP, commercial reproduction rights, RAW files, unlimited resolution exports

4. **Capture Levels** — Standard vs Pro feature cards side by side.

### Book Page (`/book`)

Service catalog fetched live from `GET /v1/chroma/booking/services`. Each service card shows: session type badge (Museum Grade / Standard / Quick Scan), name, description, duration (minutes), max artwork count, price, and **Book Now** CTA linking to `/book/[serviceId]`.

Loading state: 3 pulse-skeleton cards. Error state: red error banner. Empty state: "No capture services available at this time."

### Calendar Picker (`/book/[serviceId]`)

Two-panel layout:

- **BookingCalendar** (shared component) — month-view calendar with dot indicators on dates that have available slots. Navigation arrows to move between months. Minimum selectable date is tomorrow. Fetches `GET /v1/chroma/booking/availability?service_id=…&start_date=…&end_date=…` on each month change.
- **Time Slot Grid** — below calendar, shows available slots for the selected date as buttons (e.g. "9:00 AM – 10:30 AM"). Clicking a slot triggers `POST /v1/chroma/booking/holds` to create a 10-minute exclusive hold, then redirects to `/book/checkout?hold_id=…`.

Back link: `← Back to services`.

### Checkout Page (`/book/checkout?hold_id=…`)

Holds the slot while the customer reviews and pays:

- **Countdown timer** — color-coded: teal (> 2 min remaining), amber (< 2 min), red ("Your hold has expired"). Countdown is a 1-second `setInterval`.
- **Booking summary card** — Service name, Date, Time window, Duration, Price.
- **Pay with Stripe** button — calls `POST /v1/chroma/booking/checkout` which returns a Stripe `checkout_url`; browser is immediately redirected to Stripe. Full-screen loading overlay shown during redirect.
- On expiry: "Hold Expired" disabled button + "Select a new time slot" button (navigates back).

### Confirmation Page (`/book/confirmation?hold_id=…`)

Displayed after Stripe redirects back with `?success=true`. Shows booking reference and session details. Prompts user to complete the **pre-session intake form** (artwork title, medium, dimensions, year, special requirements, artist statement, insurance value, fragile/crating flags).

Intake form submits to `POST /v1/chroma/booking/:booking_id/intake`. On success, booking status transitions to `intake_complete`.

### About Page (`/about`)

- Stats strip: 10K+ Artworks Captured, 150MP+ Max Resolution, <1 ΔE Color Accuracy, 100% Insured
- Technology section: four feature cards — Multi-Spectral Imaging, Color Science (X-Rite calibration, ΔE < 1), Blockchain Provenance, Environmental Control
- ARC ecosystem panel: CHROMA (capture) + ARC (marketplace) + EAGLE (fulfillment) relationship

### Support Page (`/support`)

- **FAQAccordion** — 9 questions covering artwork types, session preparation, ownership models, insurance, cancellation, file formats, and blockchain provenance
- **Session Preparation Checklist** — 8 items artists should complete before their session
- Contact information block

---

## 5. Key Workflows

### Workflow 1 — Booking a Capture Session

1. Visit the Chroma storefront (port 3900).
2. Click **Book a Session** in the NavBar or hero CTA.
3. Review service cards on `/book`. Compare Standard, Pro, and Quick Scan tiers.
4. Click **Book Now** on the desired service.
5. On the calendar picker, navigate to the target month. Click a date with available slots (dot indicator).
6. Select a time slot. The system places a 10-minute exclusive hold immediately.
7. On the checkout page, verify the booking summary and note the countdown timer.
8. Click **Pay with Stripe**. Browser redirects to Stripe Checkout.
9. Complete payment on Stripe. On success, browser returns to `/book/confirmation`.
10. On the confirmation page, fill in the intake form with artwork details. Submit.
11. Booking status advances to `intake_complete`.

### Workflow 2 — Comparing Pricing Before Booking

1. Navigate to `/pricing`.
2. In the **PricingCalculator**, enter artwork width and height in inches.
3. Select **Capture Level** (Standard or Pro) and **Ownership Model** (Eagle-Retained or Artist Buyout).
4. The calculated price updates instantly — no API call needed; the price matrix is embedded in the client.
5. Compare against the **Full Price Table** to understand all size tiers.
6. Scroll to **Ownership Models** to review what rights each option includes and excludes.
7. Click **Book Your Session** when ready.

### Workflow 3 — Recovering an Expired Hold

1. If the 10-minute hold expires (countdown reaches 0:00), the Pay button becomes disabled ("Hold Expired").
2. Click **Select a new time slot** to return to the calendar.
3. Select a new available time slot — a fresh 10-minute hold is created.
4. Proceed to checkout immediately.

### Workflow 4 — Submitting the Pre-Session Intake Form

1. After booking confirmation, complete the intake form on the confirmation page.
2. Fill in: Artwork Title (required), Medium, Dimensions, Year, Special Requirements, Artist Statement.
3. Check **Fragile** or **Requires Crating** if applicable.
4. Enter Insurance Value (USD) for high-value pieces.
5. Submit. Booking status changes from `confirmed` to `intake_complete`.
6. The intake form can be re-submitted (upsert) at any time before the session date.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `3900` | Next.js dev server port |
| Pricing matrix | `web/chroma/lib/pricing.ts` | See price table above | Embedded in client; update the file to change prices |
| Hold duration | `ChromaHoldService` backend | 10 minutes | Time window for exclusive slot hold before expiry |
| Max availability window | `chromaBooking.ts` validation | 30 days | Maximum date range per availability query |
| Stripe success URL | `checkout/page.tsx` | `${origin}/book/confirmation?hold_id=…` | Stripe redirects here on payment success |
| Stripe cancel URL | `checkout/page.tsx` | `${origin}/book/checkout?hold_id=…` | Stripe redirects here on payment cancel |
| `STRIPE_SECRET_KEY` | Backend `.env` | — | Required for Stripe Checkout session creation |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| "No capture services available at this time." | `GET /services` returned empty array | Verify `chroma_services` has rows with `status = 'active'` |
| `MISSING_PARAMS` on availability call | `service_id`, `start_date`, or `end_date` absent | Calendar component must pass all three query params |
| `INVALID_RANGE` | Date range > 30 days or end < start | Calendar should query one month at a time only |
| `SERVICE_NOT_FOUND` | `service_id` from URL not in DB | Service deactivated; user should return to `/book` |
| `SLOT_ALREADY_HELD` | Another user holds the slot | Slot is taken; user must pick a different time |
| `SLOT_ALREADY_BOOKED` | Slot already has a confirmed booking | Stale availability data; refresh and reselect |
| `IDEMPOTENCY_KEY_REUSED` | Same key submitted twice with different params | Client bug; normally not user-visible |
| `AUTH_REQUIRED` on hold creation | User not logged in | Redirect to login, then back to `/book/[serviceId]` |
| "Your hold has expired" | 10 minutes elapsed before completing checkout | Click "Select a new time slot" and choose again |
| "Hold Expired" / `HOLD_NOT_FOUND` | `hold_id` in URL is stale or invalid | Navigate to `/book` and restart the booking flow |
| "Failed to create checkout session" | Stripe API error or missing `STRIPE_SECRET_KEY` | Check backend logs; verify `STRIPE_SECRET_KEY` is set |
| `INVALID_STATUS` on intake submit | Booking not in `confirmed` or `intake_complete` state | Operator must manually advance booking status |
| `FORBIDDEN` on booking detail | Requesting booking owned by a different person | User must be logged in as the booking owner |

---

## 8. Troubleshooting

**Problem:** Service catalog shows empty or loading spinner that never resolves.
**Check:** `GET /v1/chroma/booking/services` in browser devtools. Look for a CORS error or 500 response.
**Fix:** Verify `NEXT_PUBLIC_API_URL` in `.env.local` points to the running API. Confirm that at least one `chroma_services` row has `status = 'active'`.

---

**Problem:** Calendar shows no available dates (no dot indicators).
**Check:** Call `GET /v1/chroma/booking/availability?service_id=…&start_date=…&end_date=…` directly. Confirm `slots` array is non-empty.
**Fix:** Verify `chroma_resources` records exist for the service, the resource schedule has open slots in the queried month, and holds/bookings haven't exhausted capacity.

---

**Problem:** Clicking a time slot shows an error banner instead of redirecting to checkout.
**Check:** Is the user logged in? The hold endpoint requires authentication. DevTools Network will show a 401.
**Fix:** Redirect to the login page first. On return, the calendar retains the selected service.

---

**Problem:** Stripe redirect never happens — page shows "Creating checkout session..." indefinitely.
**Check:** Backend logs for Stripe errors. Verify `STRIPE_SECRET_KEY` is configured.
**Fix:** Set `STRIPE_SECRET_KEY` in the backend `.env`. In development, use a Stripe test key (`sk_test_…`).

---

**Problem:** Pricing calculator displays $0 or unexpected amount.
**Check:** Width and height fields must be positive numbers. Confirm the `pricing.ts` module loaded.
**Fix:** Enter valid dimensions (> 0). `getTierFromDimensions()` falls back to the `oversize` tier when the longest side exceeds 72".

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Capture session** | A scheduled appointment at the Chroma studio to digitize artwork using precision imaging equipment |
| **Standard Capture** | 100MP digitization with color calibration; ΔE < 2; TIFF/JPEG output; 3–5 business day turnaround |
| **Pro Capture** | 150MP+ museum-grade digitization with multi-spectral imaging, texture mapping, and 3D surface data; ΔE < 1; 5–7 days |
| **Quick Scan** | 50MP efficient capture for documentation and cataloging; ΔE < 3; 1–2 day turnaround |
| **Eagle-Retained** | Ownership model where Eagle retains reproduction and licensing rights; lower session price |
| **Artist IP Buyout** | Ownership model where the artist retains full IP and commercial reproduction rights; higher price |
| **Booking hold** | A 10-minute exclusive reservation on a time slot, created before Stripe checkout; expires automatically if unused |
| **Intake form** | Pre-session form submitted after booking confirmation with artwork details and handling requirements |
| **Digital master** | The high-resolution digital file produced during a capture session; becomes a `master_asset` in ARC |
| **ΔE (Delta E)** | Color accuracy metric; lower is better — ΔE < 1 is museum-grade, < 2 is professional, < 3 is acceptable |
| **Blockchain provenance** | On-chain record created for each digital master with unique hash, timestamp, and ownership record |
| **ChromaAvailabilityService** | Backend service that computes open time slots from resource schedules, bookings, and active holds |
| **ChromaHoldService** | Backend service that manages exclusive 10-minute slot holds in `chroma_booking_holds` |
| **`chroma_booking_intake`** | DB table storing pre-session artwork information submitted by the client |
