# CMS Schemas

Schema contracts for CMS requests, persisted records, and emitted artifacts.

## CMS Schema Domains

- mastering session state
- edit graph nodes/edges and non-destructive operations
- color pipeline policy bindings
- profile hook references
- export + manifest + attestation payloads

## Current Backing Schemas/Migrations

- `src/schemas/cms.ts`
- `modules/chroma_master_studio/schemas/edit_graph.v1.schema.json`
- `modules/chroma_master_studio/schemas/export_spec.v1.schema.json`
- `modules/chroma_master_studio/schemas/master_manifest.v1.schema.json`
- `db/migrations/216_chroma_master_studio_cms.sql`
