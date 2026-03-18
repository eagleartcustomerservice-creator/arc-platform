# CMS Ownership Map

This file pins the canonical ownership split for Chroma Master Studio (CMS).

## CMS Owns

1. Mastering sessions
2. Non-destructive edit graph
3. Color pipeline config + profile registry hooks
4. Master export + manifests + attestations

## Ownership to Current Code Mapping

| CMS concern | Current implementation anchors |
|---|---|
| Mastering sessions | `src/routes/capture.ts`, `src/routes/chromaIntake.ts`, `src/services/chromaAvailability.ts`, `src/services/chromaHold.ts`, `src/services/chromaCheckout.ts` |
| Non-destructive edit graph | `src/routes/ai-metadata.ts` + metadata revision workflow in `src/services/metadataRevision.ts` |
| Color pipeline config + profile hooks | `packages/efos/src/services/efosIccProfileService.ts`, `packages/efos/src/efos/profiles/*`, `packages/efos/src/efos/color/*` |
| Master export + manifests + attestations | `src/services/objectStorage.ts`, `src/services/mediaSigning.ts`, `packages/efos/src/services/efosManifestWriter.ts`, `packages/efos/src/services/efosManifestSigning.ts`, `packages/efos/src/services/efosAttestationService.ts` |

## CMS Feeds

1. Derivative Engine
2. EFOS/RIP

| Downstream consumer | Current implementation anchors |
|---|---|
| Derivative Engine | `src/services/derivativeRenderingEngine.ts`, `src/services/derivativeRenderer.ts`, `src/jobs/derivativeWorker.ts` |
| EFOS/RIP | `packages/efos/src/services/efosRipService.ts`, `packages/efos/src/services/efosRipPipeline.ts`, `packages/efos/src/jobs/efosRipWorker.ts` |

