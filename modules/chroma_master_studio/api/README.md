# CMS API

Canonical API boundary for Chroma Master Studio.

## Owned API Capabilities

- mastering session lifecycle
- capture intake + master upload
- non-destructive edit graph mutations
- color/profile policy enforcement entrypoints
- master export + manifest + attestation orchestration

## Current Backing Files

- `src/routes/chromaMasterStudio.ts`
- `src/routes/capture.ts`
- `src/routes/chromaIntake.ts`
- `src/routes/chromaMasterUpload.ts`
- `src/routes/chromaBooking.ts`
- `src/routes/ai-metadata.ts` (legacy path namespace retained for compatibility)
