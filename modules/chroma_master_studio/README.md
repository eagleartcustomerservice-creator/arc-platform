# Chroma Master Studio (CMS)

CMS is the first-class module for capture-to-mastering in `arc-core`.

## Responsibilities

- mastering sessions
- non-destructive edit graph
- color pipeline configuration + profile hooks
- master export + manifests + attestations

## Downstream Integration

- feeds Derivative Engine
- feeds EFOS/RIP

## Module Layout

- `modules/chroma_master_studio/api` - API surface and route contracts
- `modules/chroma_master_studio/worker` - async mastering/export workers
- `modules/chroma_master_studio/schemas` - request/event/schema contracts
- `modules/chroma_master_studio/manifests` - master/manifest/attestation artifacts
- `modules/chroma_master_studio/runtime` - deterministic pipeline runtime contracts
- `modules/chroma_master_studio/ui` - CMS UI module mapping

## Current Implementation Mapping

Current runtime implementation remains in existing paths and is mapped into CMS boundaries:

- API routes: `src/routes/chromaMasterStudio.ts`, `src/routes/capture.ts`, `src/routes/chromaIntake.ts`, `src/routes/chromaMasterUpload.ts`, `src/routes/chromaBooking.ts`, `src/routes/ai-metadata.ts`
- Services: `src/services/chromaMasterStudioService.ts`, `src/services/cmsPipeline.ts`, `src/services/chroma*.ts`, `src/services/capturePrereqs.ts`, `src/services/aiMetadataService.ts`
- UI: `web/admin/app/cms/**`, `web/admin/components/cms/**`, `web/chroma/**`, `web/chroma-portal/**`
