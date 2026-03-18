/**
 * EFOS Build Identity Provider
 *
 * Single source of truth for the running engine's identity.
 * Values sourced from environment variables at startup (set by CI/CD).
 * Locked on first print attempt per job; mismatch = terminal fail.
 */

import type { EfosBuildIdentity } from '../types/efosRip.js';

export const BUILD_INFO: EfosBuildIdentity = {
  engine_build_id: process.env.EFOS_ENGINE_BUILD_ID ?? 'dev',
  engine_git_sha: process.env.EFOS_GIT_SHA ?? 'unknown',
  engine_build_time: process.env.EFOS_BUILD_TIME ?? new Date().toISOString(),
  rip_version: 'rip.v2',
  color_pipeline_version: 'color.v1',
  transport_pipeline_version: 'transport.v1',
};
