---
chapter: 16
title: "Trust Center"
part: "4 — Governance"
cluster: "Governance"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 16 — Trust Center

**Part:** 4 — Governance | **Cluster:** Governance | **Last updated:** 2026-04-05

---

## 1. Overview

The Trust Center (`web/public-portal`, port **3400**) is the ARC platform's public-facing trust and authenticity portal. Its official title is **"ARC — Authenticated Reproduction Certification"**. It is entirely unauthenticated — no login required for any page.

The portal serves three distinct audiences:

1. **The public** — anyone wanting to verify whether an artwork or document is ARC-authenticated
2. **Prospective clients** — collectors, creators, and institutions learning what ARC provides
3. **Licensees** — rights buyers who use the embedded Licensing Hub to find licensable assets, submit inquiries, manage deals and contracts, monitor compliance, and submit usage reports

The Trust Center is the ARC platform's "front door." It makes provenance verification a one-field lookup, explains the four-step trust workflow (Capture → Verify → License → Fulfill), and provides a structured licensing management interface — all without requiring an account.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Public / Anonymous | Full access to all pages | No login required anywhere |
| Collectors | Primarily the Verify page and For Collectors section | Verifying artwork authenticity |
| Artists / Creators | For Creators section and Licensing Hub | Understanding rights models |
| Institutions | For Institutions section | Understanding institutional programs |
| Licensees | Licensing Hub (catalog, deals, contracts, invoices, compliance) | Managing licensing relationships |
| ARC operators | Not a primary user | Operators work in the admin portal |

No capabilities or authentication tokens are required. Backend routes under `/portal/*` are explicitly public (no auth plugin applied).

---

## 3. Architecture

```
Browser → Next.js 15 (port 3400)
              │
              ├── Public pages: /, /for-collectors, /for-creators,
              │                 /for-institutions, /how-it-works
              │
              ├── /verify           — universal artifact lookup
              │
              └── /licensing/*      — Licensing Hub
                        │
                        └── ARC API (port 3000)
                                 ├── GET  /v1/portal/verify/:identifier  — public
                                 ├── POST /v1/portal/verify              — public (hash lookups)
                                 ├── POST /v1/portal/licensing/request   — public (lead capture)
                                 ├── GET  /v1/portal/stats               — public
                                 └── GET  /v1/portal/catalog/featured    — public
```

**Backend services:**

- `PublicVerificationService` — resolves an identifier (token ID, certificate ID, passport ID, public reference) against the master asset database; returns a `VerificationResult` with confidence scores, evidence trail, and provenance chain
- `PortalLicensingService` — creates licensing inquiry records from the request form

**Database tables accessed (read-only via public endpoints):** `master_assets`, `arc_certificates`, `arc_passports`, `arc_tokens`, `arc_blockchain_records`, `license_agreements`, `licensing_inquiries`

---

## 4. Interface Walkthrough

### Global Navigation

Sticky top bar (defined in `app/layout.tsx`) with the ARC gold logo and seven nav links:

| Link | Destination |
|------|------------|
| Home | `/` |
| Collectors | `/for-collectors` |
| Creators | `/for-creators` |
| Institutions | `/for-institutions` |
| How It Works | `/how-it-works` |
| Verify | `/verify` |
| Licensing | `/licensing` |

Right side: **Get Verified** CTA button (links to `/for-creators`).

### Home Page (`/`)

Four sections:

1. **Hero** — ARC branding with stats strip: **12,400+** Verified Assets, **340+** Organizations, **1.2M+** Verifications, **47** Countries. Primary CTA: "Verify an Artwork" → `/verify`. Secondary: "For Institutions" → `/for-institutions`.

2. **Process Overview** — four-step flow:
   - **01 Capture** — High-resolution forensic imaging; SHA-256 fingerprint from raw image data
   - **02 Verify** — Multi-layer authentication; blockchain anchoring for tamper detection
   - **03 License** — Rights codified by territory, channel, and duration; smart contract enforcement
   - **04 Fulfill** — Museum-quality reproductions with full chain-of-custody from master to print

3. **Audience Cards** — For Collectors, For Creators, For Institutions — each with a brief description and a "Learn More" link.

4. **Verify CTA Section** — prompts direct verification with input field.

### For Collectors (`/for-collectors`)

Explains the collector value proposition: verified provenance, insurance documentation, secondary market transparency, authentication APIs. Lists specific collector use cases and how the ARC certificate/passport system works.

### For Creators (`/for-creators`)

Explains the artist/creator value proposition: IP protection, licensing revenue, blockchain certification, reproduction control. Covers how to get work verified and what the ownership models mean.

### For Institutions (`/for-institutions`)

Explains institutional programs: bulk ingestion pipelines, API access, estate programs, museum certification, educational licensing tiers.

### How It Works (`/how-it-works`)

Detailed 4-step breakdown (Capture → Verify → License → Fulfill) with technical specifics for each step:

| Step | Key Details |
|------|-------------|
| **Capture** | SHA-256 fingerprint from raw image; EXIF metadata extraction; GPS + device + timestamp sealing; chain-of-custody begins |
| **Verify** | Passport registration (unique ARC identifier); Certificate of Authenticity; AI-assisted attribution analysis; cross-reference against databases; blockchain anchoring |
| **License** | Granular rights definition (territory, duration, media type); deal room with tracked negotiations; multi-party approval workflows; contract hashing and digital signing; automated compliance monitoring |
| **Fulfill** | Production order integration with Eagle; chain-of-custody from digital master to print; quality verification; delivery tracking |

### Verify Page (`/verify`)

The universal artifact lookup tool.

**Input field:** Accepts any of: ARC identifier (token ID, certificate ID, passport ID), public reference code, or SHA-256 hash.

**Verification result** includes:

| Field | Description |
|-------|-------------|
| `status` | `verified` / `revoked` / `pending` / `disputed` / `expired` / `not_found` |
| `entity_type` | Type of matched entity (artwork, certificate, token, etc.) |
| `title`, `artist`, `medium`, `year` | Artwork metadata if found |
| **Evidence Trail** | Ordered list of verification events: type, description, hash, timestamp, verified flag |
| **Provenance Chain** | Ordered list of provenance events: event type, description, actor, timestamp, cryptographic signature, blockchain anchoring TX |
| **Confidence Scores** | Five dimensions — Overall, Capture Integrity, Provenance Depth, Rights Clarity, Chain Anchoring (each 0–100%) |
| `verification_hash` | Hash of this verification result for auditability |
| `summary` | Human-readable plain-English summary |
| `what_this_means` | Explanation of the result for non-technical users |

**Status badge colors:**
- Verified → green
- Revoked → red
- Pending / Disputed → amber
- Expired → blue/info
- Not Found → grey

**API call:** `GET /v1/portal/verify/:identifier` (unauthenticated). On search, the page fetches the result directly from the API (no auth headers).

### Licensing Hub (`/licensing/*`)

A full licensing management interface embedded within the Trust Center. Layout: left sidebar (desktop) / horizontal tab bar (mobile) with ten sections:

| Section | Path | Description |
|---------|------|-------------|
| Overview | `/licensing` | Landing page with hub sections, value prop, pricing tiers |
| Catalog | `/licensing/catalog` | Browse licensable assets by artist, right type, territory |
| Request Access | `/licensing/request` | Submit licensing inquiry (contact name, email, request type) |
| Deal Room | `/licensing/deals` | Manage active licensing negotiations |
| Contracts | `/licensing/contracts` | Version-controlled signed contracts |
| Invoices | `/licensing/invoices` | Payment tracking and billing |
| Usage Reports | `/licensing/usage-reports` | Submit periodic usage evidence |
| Compliance | `/licensing/compliance` | Monitor expirations, cap breaches, territory violations |
| Teams | `/licensing/teams` | Manage org members and permissions |
| Settings | `/licensing/settings` | Account and notification settings |

**Catalog right types:** Reproduction, Display, Distribution, Derivative Works, Commercial Use, Educational, Digital, Print, Broadcast.

**Sidebar footer:** "+ New Request" button links to `/licensing/request`.

---

## 5. Key Workflows

### Workflow 1 — Verifying an Artwork's Authenticity

1. Navigate to `/verify` (or click "Verify an Artwork" on the home page).
2. Enter the ARC identifier, public reference code, certificate number, or SHA-256 hash in the search field.
3. Press Enter or click the Verify button.
4. Review the verification result:
   - Check the **Status badge** (green Verified = authenticated; red Revoked = authentication withdrawn)
   - Review **Confidence Scores** — five dimensions showing depth of verification
   - Inspect the **Evidence Trail** — each item shows its hash and whether it has been independently verified
   - Inspect the **Provenance Chain** — each event shows the actor and blockchain anchoring TX if available
5. The `verification_hash` on the result can be independently verified to confirm the response was not tampered with.

### Workflow 2 — Submitting a Licensing Inquiry

1. Navigate to `/licensing/request`.
2. Fill in: Contact Name (required), Contact Email (required), Request Type (required), artwork preferences, territory, intended use, and budget.
3. Submit. The form calls `POST /v1/portal/licensing/request` (no auth required).
4. A `licensing_inquiries` record is created. ARC staff review and respond within 48 hours.
5. Once approved, the licensee receives access to the Deal Room for their specific negotiation.

### Workflow 3 — Managing a License Deal

1. Navigate to `/licensing/deals`.
2. Find the active deal in the deal list.
3. Review the deal terms, messages, and revision history.
4. Accept or negotiate: reply with counterproposal or accept the current terms.
5. On acceptance, the system advances the deal to contract stage.
6. Navigate to `/licensing/contracts` to sign the contract.

### Workflow 4 — Submitting a Usage Report

1. Navigate to `/licensing/usage-reports`.
2. Locate the license that requires a usage report (overdue reports are flagged in `/licensing/compliance`).
3. Submit the usage report with quantity, territory, and evidence.
4. The compliance dashboard in `/licensing/compliance` shows this report as filed.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL (used by the verify page) |
| `PORT` | `package.json` dev script | `3400` | Next.js dev server port |
| Home page stats | `app/page.tsx` | 12,400+ / 340+ / 1.2M+ / 47 | Hardcoded display stats (aesthetic only; live stats via `/v1/portal/stats`) |
| Licensing sidebar nav | `app/licensing/layout.tsx` | 10 sections | Hardcoded nav array |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Verify page shows red error banner | `GET /v1/portal/verify/:identifier` failed (network or API error) | Check `NEXT_PUBLIC_API_URL`; ensure `portalPublicRoutes` is registered in server.ts |
| Status: Not Found | Identifier not in any ARC database | Check the identifier is correct; assets must have been ingested into ARC to appear |
| Status: Revoked | Asset's authentication was revoked by rights holder | Contact the rights holder or ARC admin |
| `BAD_REQUEST` on verify POST | Neither `identifier` nor `hash` provided in request body | Ensure the form field is not empty before submit |
| Licensing request returns `BAD_REQUEST` | Missing `contact_name`, `contact_email`, or `request_type` | All three fields are required |
| Catalog shows empty results | No assets in `portal_catalog_listings` table | Assets must be listed by an ARC admin before they appear in the public catalog |

---

## 8. Troubleshooting

**Problem:** Verify page shows "Not Found" for a known-good ARC identifier.
**Check:** Confirm the identifier format. The verify service accepts: ARC token ID (UUID), certificate ID, passport ID, and public reference codes. It does not accept unregistered SHA-256 hashes.
**Fix:** Try submitting via `POST /v1/portal/verify` with `{ "hash": "..." }` — the POST endpoint supports additional hash-based lookups. If still not found, the asset may not have been ingested yet.

---

**Problem:** Confidence scores all show 0%.
**Check:** The asset was found (status is not "not_found") but evidence trail is empty.
**Fix:** The asset exists in the database but has not gone through the verification pipeline (no evidence records, no provenance chain, no blockchain anchoring). An ARC operator must process the asset through the full pipeline.

---

**Problem:** Licensing catalog is empty.
**Check:** `GET /v1/portal/catalog/featured` — check the response directly.
**Fix:** Assets must be explicitly listed in the portal catalog by an ARC admin. The catalog is curated, not auto-populated from all master assets.

---

**Problem:** Licensing request form submits successfully but no inquiry email is received by the contact.
**Check:** The form submission creates a `licensing_inquiries` record. Email delivery depends on the backend email service being configured.
**Fix:** Verify the backend `SMTP_HOST` / `SENDGRID_API_KEY` (whichever email service is configured) is set. Check the `licensing_inquiries` table for the created record.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **ARC identifier** | The unique reference for an asset in the ARC platform; can be a token ID, certificate ID, passport ID, or human-readable public reference |
| **Verification result** | The structured response from `PublicVerificationService.verify()` containing status, confidence scores, evidence trail, and provenance chain |
| **Confidence score** | 0–100% measure of verification completeness across five dimensions: overall, capture integrity, provenance depth, rights clarity, chain anchoring |
| **Evidence trail** | Ordered list of cryptographic evidence records associated with an asset (capture hash, certification record, blockchain record, etc.) |
| **Provenance chain** | Ordered list of ownership and custody events from creation to current owner, with actor signatures and optional blockchain TX |
| **Verification hash** | SHA-256 hash of the verification result itself; allows independent verification that the response was not tampered with |
| **Chain anchoring** | The process of recording a cryptographic hash on a public blockchain to make it immutable and independently verifiable |
| **Licensing inquiry** | A lead-capture form submission from a prospective licensee; creates a `licensing_inquiries` record for ARC staff review |
| **Deal Room** | The deal negotiation interface in the Licensing Hub; tracks messages, revisions, and approval status |
| **Usage report** | Periodic submission from a licensee documenting actual usage of licensed content; required for compliance monitoring |
| **`PublicVerificationService`** | Backend service that resolves identifiers against the ARC database and computes confidence scores |
| **`PortalLicensingService`** | Backend service that creates and manages licensing inquiry records from public form submissions |
