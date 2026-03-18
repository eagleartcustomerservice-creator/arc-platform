# Canonical Positioning: CMS

## Rename

- Legacy name: **AME** (AI Metadata Engine)
- Canonical name: **Chroma Master Studio (CMS)**

CMS is the first-class capture-to-mastering environment in `arc-core`.

## What CMS Is

CMS replaces the Imaging Edge + Photoshop portion of the workflow with:

- policy-locked color
- deterministic output
- audit + provenance

## Ownership Boundary

CMS owns:

- mastering sessions
- non-destructive edit graph
- color pipeline config + profile registry hooks
- master export + manifests + attestations

## Downstream Feeds

CMS feeds:

- Derivative Engine
- EFOS/RIP

## Canonical Repo Placement

```text
modules/
  chroma_master_studio/
    api/
    worker/
    schemas/
    manifests/
    runtime/
    ui/
core/
  policy/
  profiles/
  approvals/
  attestations/
  events/
  object_storage/
  db/
```
