/**
 * @arc/shared type re-exports
 *
 * Central export point for shared types consumed by both ARC Core and EFOS.
 */
export type { Actor } from '../auth/token.js';
export type { Capability } from '../auth/capabilities.js';
export type { Action } from '../auth/actions.js';
export type {
  LabelEntry,
  SuccessResponse,
  ErrorResponse,
  PaginationMeta,
  ApiResponse,
  ErrorCode,
  NormalizedValidationError,
} from '../utils/response.js';
