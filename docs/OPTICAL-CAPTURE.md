# Layer 1: Optical Capture Workflow (Buildable Contract)

Status: LOCKED (CAPTURE-01)
Applies to: capture sessions, file storage, QC gates, certification prerequisites

If Layer 1 is not real and repeatable, everything above it becomes "crypto over vibes".
This phase is where the system earns legitimacy.

## Outcome

Physical artwork -> verified capture session -> QC gates -> approved session -> certified digital master

## Process Chain (Deterministic)

Create capture session
  -> upload files (hash verify)
    -> QC checkpoints (pass/fail + score)
      -> approve session
        -> certify master (requires approved QC)

## Canonical API Surface (MVP)

All endpoints are under `/ops/capture/*` and are protected by capabilities (see `docs/CAPS.md`).

Session lifecycle:
- `POST /ops/capture/sessions`
  - creates a session in `status=setup`
- `PATCH /ops/capture/sessions/:id/upload`
  - uploads one or more files (multipart)
  - files are content-addressed and hash-verified
  - transitions session `setup -> capturing` on first successful upload
- `POST /ops/capture/sessions/:id/qc`
  - records a QC checkpoint
  - transitions session to `status=qc` once QC begins
- `POST /ops/capture/sessions/:id/approve`
  - requires:
    - at least one QC checkpoint exists
    - zero QC checkpoints failed
  - transitions session to `status=approved`
- `GET /ops/capture/sessions`
  - list sessions
- `GET /ops/capture/sessions/:id`
  - session detail including QC checkpoints and files

## Canonical Storage Contract (Local First)

Storage backend:
- local filesystem first
- adapter pattern for future S3/R2

Determinism and integrity rules:
- Files are content-addressed (SHA-256, SHA-512).
- Files are immutable once written (no in-place mutation).
- Hash is computed from bytes received and verified from bytes written.
- If verification fails, the written file MUST be deleted and upload MUST fail.

Recommended path layout:
- `{storage_root}/{master_id}/{session_id}/{file_role}/{sha256}.{ext}`

## Canonical File Roles

MVP roles (expand only via additive change):
- `raw_source`
- `tiff_master`
- `jpeg_preview`
- `thumbnail`
- `proof`
- `metadata_sidecar`

## Canonical QC Checkpoints

MVP checkpoint types:
- `color_accuracy`
- `sharpness`
- `exposure`
- `alignment`
- `resolution`
- `grain`

## Database Contract (MVP Tables)

This contract is expressed as tables that MUST be created by migrations (no "magic DB state").

### `capture_sessions_v2`

Required fields:
- `session_id` (pk)
- `master_id` (fk -> master_assets)
- `photographer_person_id` (fk -> people)
- `session_type` (museum_grade|standard|quick_scan)
- `status` (setup|capturing|processing|qc|approved|rejected)
- `started_at`
- `completed_at` (nullable)
- counters: `raw_file_count`, `processed_file_count` (default 0)
- optional: `equipment_manifest` (json), `color_calibration_id`, `notes`

### `asset_files`

Required fields:
- `file_id` (pk)
- `master_id` (fk)
- `session_id` (fk -> capture_sessions_v2)
- `file_role`
- `file_path`
- `file_size_bytes`
- `content_hash_sha256`, `content_hash_sha512`
- lineage: `parent_file_id` (nullable)
- deprecation: `is_deprecated` (0/1), `deprecated_at` (nullable), `deprecated_by_file_id` (nullable)
- `uploaded_at`

### `qc_checkpoints`

Required fields:
- `checkpoint_id` (pk)
- `session_id` (fk -> capture_sessions_v2)
- `inspector_person_id` (fk -> people)
- `checkpoint_type`
- `passed` (0/1)
- `score` (nullable)
- `notes` (nullable)
- `created_at`

## Certification Prerequisite (Hard Rule)

Master certification MUST enforce:
- there exists at least one `capture_sessions_v2` row for that `master_id` with `status=approved`
- there exists at least one QC checkpoint for the approved session (and none failed)
- there exists at least one `asset_files` entry for the session

If any prerequisite is missing:
- certification MUST fail (4xx), and no master state must change.

