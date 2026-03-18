# Chroma Master Studio - Code Organization Map

Canonical naming update:

- `AME` (AI Metadata Engine) -> **CMS** (Chroma Master Studio)
- Legacy `ai-metadata` route names remain for compatibility while CMS naming is adopted.

This document is the canonical map of the current Chroma Master Studio footprint before new build work begins.

## Scope

Chroma Master Studio currently spans two frontend apps and a focused backend domain:

- Public studio experience: `web/chroma`
- Internal studio/ops portal: `web/chroma-portal`
- API + services for capture, intake, booking, and workflow prerequisites in `src/routes` and `src/services`

Canonical module scaffolding for this naming transition now lives at:

- `modules/chroma_master_studio/*`
- `core/{policy,profiles,approvals,attestations,events,object_storage,db}`

## Backend Organization

### Route Layer (Chroma + Capture)

- `src/routes/capture.ts` - capture session lifecycle endpoints
- `src/routes/chromaIntake.ts` - intake and master studio ingest flows
- `src/routes/chromaMasterUpload.ts` - master upload endpoints for studio workflow
- `src/routes/chromaBooking.ts` - booking, holds, checkout, and booking retrieval
- `src/routes/chromaMasterStudio.ts` - CMS sessions, edit graphs, render/export queue contracts, admin governance endpoints

### Service Layer

- `src/services/chromaAvailability.ts` - studio availability calculations
- `src/services/chromaHold.ts` - temporary hold creation/expiry logic
- `src/services/chromaCheckout.ts` - booking checkout flow
- `src/services/chromaWebhook.ts` - webhook handling around booking/payment events
- `src/services/capturePrereqs.ts` - capture/certification prerequisite enforcement
- `src/services/chromaMasterStudioService.ts` - CMS session + graph persistence, policy-gated creation, queue-state contracts
- `src/services/cmsPipeline.ts` - deterministic runtime pipeline interface contract

### Data Layer (Migrations)

- `db/migrations/007_capture_workflow.sql` - capture workflow schema
- `db/migrations/102_chroma_booking.sql` - booking and hold schema
- `db/migrations/103_chroma_seed_catalog.sql` - seeded catalog/services data
- `db/migrations/216_chroma_master_studio_cms.sql` - CMS sessions/edit-graphs/renders/manifests schema

## Frontend Organization

### Public Studio App (`web/chroma`)

- App shell/pages:
  - `web/chroma/app/layout.tsx`
  - `web/chroma/app/page.tsx`
  - `web/chroma/app/book/**`
  - `web/chroma/app/pricing/page.tsx`
  - `web/chroma/app/services/page.tsx`
  - `web/chroma/app/about/page.tsx`
  - `web/chroma/app/support/page.tsx`
- Components:
  - `web/chroma/components/*`
- Shared app-specific lib:
  - `web/chroma/lib/pricing.ts`

### Studio Operations Portal (`web/chroma-portal`)

- Core app surfaces:
  - `web/chroma-portal/app/layout.tsx`
  - `web/chroma-portal/app/page.tsx`
  - `web/chroma-portal/app/dashboard/**`
  - `web/chroma-portal/app/capture/**`
  - `web/chroma-portal/app/book/**`
- API adapters and helpers:
  - `web/chroma-portal/lib/chromaApi.ts`
  - `web/chroma-portal/hooks/useAutoRefresh.ts`
- Portal components:
  - `web/chroma-portal/components/*`

## Test Coverage (Current Chroma Domain)

### Route Tests

- `tests/routes/capture.test.ts`
- `tests/routes/chromaIntake.test.ts`
- `tests/routes/chromaMasterUpload.test.ts`
- `tests/routes/chromaBooking.test.ts`

### Service Tests

- `tests/services/capturePrereqs.test.ts`
- `tests/services/chromaAvailability.test.ts`
- `tests/services/chromaHold.test.ts`
- `tests/services/chromaCheckout.test.ts`
- `tests/services/chromaWebhook.test.ts`

## Build-Start Working Rules

To keep Chroma build work isolated and clean:

1. Prefer changes in these directories first:
   - `web/chroma/**`
   - `web/chroma-portal/**`
   - `src/routes/capture.ts`
   - `src/routes/chroma*.ts`
   - `src/services/chroma*.ts`
   - `src/services/capturePrereqs.ts`
   - `tests/routes/*chroma*`
   - `tests/services/*chroma*`
2. Keep non-Chroma refactors out of this workstream branch unless explicitly required.
3. Add new Chroma modules under existing Chroma naming (`chroma*` / `capture*`) to keep discoverability high.

## Branch for Build Continuation

Build continuation branch:

- `chroma/chroma-master-studio-build`
