/**
 * EFOS Profiles — ICC Profile Registry, Provenance & Governance
 *
 * Barrel export for the profile subsystem:
 *
 *   load_profile_bytes  — DB-verified ICC byte loader for CmmAdapter
 *   profile_ingest      — ICC header parsing + registry upsert service
 *   profile_snapshot    — audit-grade profile refs for job snapshots
 *   profile_approval    — governance-grade admin approval service
 */

export { makeLoadProfileBytes } from './load_profile_bytes.js';
export type { ProfileRow, LoadProfileBytesOptions } from './load_profile_bytes.js';

export { parseIccHeader, ingestProfile } from './profile_ingest.js';
export type {
  IccHeaderSummary,
  IngestProfileArgs,
  IngestProfileResult,
} from './profile_ingest.js';

export { loadProfileMeta, buildSnapshotProfileBlock, SnapshotProfileError } from './profile_snapshot.js';
export type {
  SnapshotProfileRef,
  SnapshotProfileBlock,
  SnapshotProfileErrorCode,
} from './profile_snapshot.js';

export { approveProfile, archiveProfile } from './profile_approval.js';
export type {
  ProfileApprovalEventV1,
  ApproveProfileArgs,
  ApproveProfileResult,
} from './profile_approval.js';
