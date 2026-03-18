# CMS Worker

Asynchronous execution boundary for mastering operations.

## Owned Worker Responsibilities

- mastering session progression jobs
- edit graph materialization/checkpoint tasks
- master export generation
- manifest emission and attestation scheduling

## Current Backing Services/Jobs

- `src/services/chromaMasterStudioService.ts`
- `src/services/cmsPipeline.ts`
- `src/services/aiMetadataService.ts`
- `src/services/chromaWebhook.ts`
- `src/services/capturePrereqs.ts`
- `src/jobs/derivativeWorker.ts` (downstream consumer handoff)

## CMS v1 Worker Scaffold (TIFF-first)

- `sql.ts` - FIFO claim/update SQL for `cms_renders`
- `streamHash.ts` - async stream tee + sha256 hashing helpers
- `tiffBackendSharp.ts` - TIFF decode/op/encode backend (uses `sharp` if installed)
- `manifest.ts` - canonical master manifest builder + hash
- `worker.ts` - poll/claim/process loop with preview + master paths

## Approval Gates Wired

Master export now enforces:

- `cpc` policy exists and is `approved`
- `cpc.output_profile_sha256` exists in `profiles` and is `approved`
- profile kind must be ICC (`icc_*`)

If any gate fails, render row is marked `failed` with deterministic CMS error codes.
