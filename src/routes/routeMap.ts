import { CAPABILITIES, Capability } from '../auth/capabilities.js';

export type RouteAuth = { type: 'public' } | { type: 'cap'; cap: Capability };

export type RouteEntry = {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  auth: RouteAuth;
};

// @ts-expect-error — Array literal exceeds TS union complexity limit with 400+ entries
const _routes: RouteEntry[] = [
  // ═══════════════════════════════════════════════════════════════
  // PUBLIC KERNEL ROUTES
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/', auth: { type: 'public' } },
  { method: 'GET', path: '/docs', auth: { type: 'public' } },
  { method: 'GET', path: '/docs/json', auth: { type: 'public' } },
  { method: 'GET', path: '/health', auth: { type: 'public' } },
  { method: 'GET', path: '/health/live', auth: { type: 'public' } },
  { method: 'GET', path: '/health/ready', auth: { type: 'public' } },
  { method: 'GET', path: '/health/backup', auth: { type: 'public' } },
  { method: 'GET', path: '/public/*', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/token', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/password/bootstrap', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/refresh', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/logout', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/password/request-reset', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/password/reset', auth: { type: 'public' } },

  // ── CREATOR AUTH (cookie-based sessions for artist portal) ──
  { method: 'POST', path: '/auth/creator/login', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/creator/mfa-verify', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/creator/logout', auth: { type: 'public' } },
  { method: 'GET', path: '/auth/creator/me', auth: { type: 'cap', cap: CAPABILITIES.AUTH_ME_READ } },
  { method: 'POST', path: '/webhooks/stripe', auth: { type: 'public' } },
  { method: 'POST', path: '/webhooks/stripe/chroma', auth: { type: 'public' } },

  // ── CHROMA BOOKING (src/routes/chromaBooking.ts) ──
  { method: 'GET', path: '/chroma/booking/services', auth: { type: 'public' } },
  { method: 'GET', path: '/chroma/booking/availability', auth: { type: 'public' } },
  { method: 'POST', path: '/chroma/booking/holds', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_BOOKING_CREATE } },
  { method: 'DELETE', path: '/chroma/booking/holds/:hold_id', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_BOOKING_CREATE } },
  { method: 'POST', path: '/chroma/booking/checkout', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_BOOKING_CREATE } },
  { method: 'GET', path: '/chroma/booking/bookings', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_BOOKING_READ } },
  { method: 'GET', path: '/chroma/booking/bookings/:booking_id', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_BOOKING_READ } },
  { method: 'POST', path: '/chroma/booking/bookings/:booking_id/intake', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_BOOKING_CREATE } },
  { method: 'POST', path: '/public/verify-certificate', auth: { type: 'public' } },
  { method: 'GET', path: '/public/verify-certificate', auth: { type: 'public' } },
  { method: 'GET', path: '/public/media/:file_id', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/search', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/discover', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/community/overview', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/listings/:listing_id', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/tokens/:token_id/listing', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/artists', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/artists/:id', auth: { type: 'public' } },
  { method: 'GET', path: '/marketplace/tokens/tier/:tier', auth: { type: 'public' } },
  { method: 'GET', path: '/blockchain/status/:token_id', auth: { type: 'public' } },
  { method: 'GET', path: '/blockchain/config', auth: { type: 'public' } },

  // CSP violation reports (public — browsers send automatically, no auth context)
  { method: 'POST', path: '/ops/security/csp-report', auth: { type: 'public' } },

  // Provider webhooks (public, HMAC-verified)
  { method: 'POST', path: '/webhooks/print-partner/:partner_id', auth: { type: 'public' } },

  // ═══════════════════════════════════════════════════════════════
  // AUTH (protected)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/auth/me', auth: { type: 'cap', cap: CAPABILITIES.AUTH_ME_READ } },
  { method: 'PATCH', path: '/auth/me/wallet', auth: { type: 'cap', cap: CAPABILITIES.AUTH_WALLET_WRITE } },
  { method: 'POST', path: '/auth/password/rotate', auth: { type: 'cap', cap: CAPABILITIES.AUTH_PASSWORD_WRITE } },
  { method: 'GET', path: '/auth/sessions', auth: { type: 'cap', cap: CAPABILITIES.AUTH_SESSIONS_READ } },
  {
    method: 'DELETE',
    path: '/auth/sessions/:session_id',
    auth: { type: 'cap', cap: CAPABILITIES.AUTH_SESSIONS_REVOKE },
  },
  { method: 'POST', path: '/auth/sessions/revoke-all', auth: { type: 'cap', cap: CAPABILITIES.AUTH_SESSIONS_REVOKE } },

  // MFA / TOTP
  { method: 'POST', path: '/auth/mfa/enable', auth: { type: 'cap', cap: CAPABILITIES.AUTH_MFA_WRITE } },
  { method: 'POST', path: '/auth/mfa/verify-setup', auth: { type: 'cap', cap: CAPABILITIES.AUTH_MFA_WRITE } },
  { method: 'POST', path: '/auth/mfa/verify', auth: { type: 'public' } },
  { method: 'POST', path: '/auth/mfa/disable', auth: { type: 'cap', cap: CAPABILITIES.AUTH_MFA_WRITE } },
  { method: 'GET', path: '/auth/mfa/status', auth: { type: 'cap', cap: CAPABILITIES.AUTH_MFA_READ } },
  {
    method: 'POST',
    path: '/auth/mfa/backup-codes/regenerate',
    auth: { type: 'cap', cap: CAPABILITIES.AUTH_MFA_WRITE },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS DIAGNOSTICS
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/_authz-check', auth: { type: 'cap', cap: CAPABILITIES.OPS_AUTHZ_CHECK } },

  // ═══════════════════════════════════════════════════════════════
  // OPS CONTROL TOWER
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/ops/control-tower/summary',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CONTROL_TOWER_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS CORTEX RUNTIME
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/ops/agent/mode',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'POST',
    path: '/ops/agent/mode',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'GET',
    path: '/ops/agent/catalog',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'GET',
    path: '/ops/agent/runs',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'GET',
    path: '/ops/agent/runs/:run_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'POST',
    path: '/ops/agent/runs',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'POST',
    path: '/ops/agent/runs/:run_id/actions',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },

  // ═══════════════════════════════════════════════════════════════
  // CORTEX V0.1 SUBSYSTEM
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/cortex/status',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'POST',
    path: '/cortex/mode',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'POST',
    path: '/cortex/run',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'GET',
    path: '/cortex/email/queue',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'POST',
    path: '/cortex/gmail/refresh',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'GET',
    path: '/cortex/gmail/oauth/start',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'GET',
    path: '/cortex/gmail/oauth/callback',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'POST',
    path: '/cortex/email/draft',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'GET',
    path: '/cortex/email/drafts',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'GET',
    path: '/cortex/runs/:id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'GET',
    path: '/cortex/wake/status',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ },
  },
  {
    method: 'POST',
    path: '/cortex/wake/start',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'POST',
    path: '/cortex/wake/stop',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },
  {
    method: 'POST',
    path: '/cortex/wake/trigger',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE },
  },

  // ── Cortex EFOS Provenance-Native Routes ──
  { method: 'POST', path: '/cortex/diagnose', auth: { type: 'cap', cap: CAPABILITIES.CORTEX_EFOS_WRITE } },
  { method: 'GET', path: '/cortex/printer-fleet', auth: { type: 'cap', cap: CAPABILITIES.CORTEX_EFOS_READ } },
  { method: 'POST', path: '/cortex/risk-assessment', auth: { type: 'cap', cap: CAPABILITIES.CORTEX_EFOS_READ } },
  { method: 'POST', path: '/cortex/case-file', auth: { type: 'cap', cap: CAPABILITIES.CORTEX_EFOS_WRITE } },
  { method: 'POST', path: '/cortex/poq/generate', auth: { type: 'cap', cap: CAPABILITIES.CORTEX_EFOS_WRITE } },
  { method: 'GET', path: '/cortex/poq/:certificate_id', auth: { type: 'cap', cap: CAPABILITIES.CORTEX_EFOS_READ } },
  { method: 'GET', path: '/v1/verify/:certificate_id', auth: { type: 'public' } },

  // ═══════════════════════════════════════════════════════════════
  // CORTEX COGNITIVE SUBSYSTEMS (chat, tasks, governance, core, events, goals, JCC)
  // ═══════════════════════════════════════════════════════════════

  // ── cortex.chat.routes ──
  { method: 'POST', path: '/cortex/chat', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/chat/stream', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/chat/session', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/chat/sessions', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'DELETE', path: '/cortex/chat/session', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/commands', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/runtime/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ── cortex.tasks.routes ──
  { method: 'GET', path: '/cortex/tasks/active', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/tasks/history', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/tasks/:executionId', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/tasks/:executionId/progress', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/tasks/:executionId/cancel', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/tasks/preview', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/orchestration/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/learning/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/learning/experiences', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ── cortex.governance.routes ──
  { method: 'GET', path: '/cortex/governance/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/tools', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/tools/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/governance/evaluate', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/audit', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/audit/verify', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/rules', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/governance/rules/:id/toggle', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/governance/workflows', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/workflows/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/governance/workflows/:id/execute', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/governance/executions', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/executions/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/governance/executions/:id/resume', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/governance/traces', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/traces/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/governance/traces/:id/invocations', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ── cortex.core.routes (identity, memory, authenticity, market, perception, intake, communication) ──
  { method: 'GET', path: '/cortex/core/identity/relations', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/identity/relations', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/identity/neighbors', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/identity/path', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/identity/subgraph', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/identity/degree', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/identity/hydrate', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/memory/remember', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/memory/recall', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/memory/memorize', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/memory/context', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/memory/patterns', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/memory/observe', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/authenticity/compute', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/authenticity/batch', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/authenticity/score', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/authenticity/history', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/authenticity/compare', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/market/momentum', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/market/liquidity', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/market/confidence', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/market/demand', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/market/score', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/market/trends', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/market/top-artists', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/market/most-liquid', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/perception/perceive', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/perception/features', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/perception/similar', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/intake/run', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/intake/status', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/intake/pending', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/core/intake/needs-review', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/core/intake/approve', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/intake/reject', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/cortex/core/communication/persona', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'PUT', path: '/cortex/core/communication/persona', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/core/communication/compose', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ── cortex.events.routes ──
  { method: 'GET', path: '/cortex/events/stream', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ── cortex.jcc.routes ──
  { method: 'POST', path: '/cortex/brief', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },

  // ── cortex.goals.routes ──
  { method: 'GET', path: '/cortex/goals/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/goals', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/cortex/goals', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/cortex/goals/:id/start', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },

  // ── cortex utility (memory stats, knowledge investigate) ──
  { method: 'GET', path: '/cortex/memory/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/knowledge/investigate/:entityId', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/cortex/subsystem/:slug/status', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ── cortex.runtime.routes (PTT runtime payload + checkpoints) ──
  { method: 'GET',  path: '/api/runtime/payload',          auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET',  path: '/api/runtime/mode',             auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET',  path: '/api/runtime/routing',          auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET',  path: '/api/runtime/threshold',        auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/api/runtime/rollback',         auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET',  path: '/api/checkpoints',              auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/api/checkpoints',              auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET',  path: '/api/checkpoints/:id',          auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/api/checkpoints/:id/restore',  auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'POST', path: '/api/commands',                 auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET',  path: '/api/events',                   auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS CAPTURE SESSIONS
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ops/capture/sessions',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_CREATE },
  },
  {
    method: 'PATCH',
    path: '/ops/capture/sessions/:id/upload',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/capture/sessions/:id/qc',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/capture/sessions/:id/approve',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE },
  },
  { method: 'GET', path: '/ops/capture/sessions', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_READ } },
  {
    method: 'GET',
    path: '/ops/capture/sessions/:id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS METADATA + ARC-META + PROVENANCE
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/metadata/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_METADATA_CREATE } },
  { method: 'GET', path: '/ops/metadata/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_METADATA_READ } },
  {
    method: 'POST',
    path: '/ops/arc-meta/:master_id/generate',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ARC_META_CREATE },
  },
  { method: 'GET', path: '/ops/arc-meta/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ARC_META_READ } },
  {
    method: 'POST',
    path: '/ops/provenance/:master_id/events',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PROVENANCE_CREATE },
  },
  { method: 'GET', path: '/ops/provenance/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_PROVENANCE_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS CERTIFICATIONS
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/certifications', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_CREATE } },
  {
    method: 'GET',
    path: '/ops/certifications/:cert_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ },
  },
  {
    method: 'GET',
    path: '/ops/certifications/master/:master_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ },
  },
  {
    method: 'POST',
    path: '/ops/certifications/:cert_id/physical',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_UPDATE },
  },
  {
    method: 'GET',
    path: '/ops/certifications/:cert_id/pdf',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS MASTER ASSETS
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/master-assets', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_READ } },
  {
    method: 'GET',
    path: '/ops/master-assets/:master_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_READ },
  },
  {
    method: 'GET',
    path: '/ops/master-assets/:master_id/transitions',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_READ },
  },
  { method: 'POST', path: '/ops/master-assets', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_CREATE } },
  {
    method: 'PATCH',
    path: '/ops/master-assets/:master_id/certify',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_UPDATE },
  },
  {
    method: 'PATCH',
    path: '/ops/master-assets/:master_id/activate',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_ADMIN },
  },
  {
    method: 'PATCH',
    path: '/ops/master-assets/:master_id/distribute',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_ADMIN },
  },
  {
    method: 'PATCH',
    path: '/ops/master-assets/:master_id/archive',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_ADMIN },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS MEDIA
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/media/upload', auth: { type: 'cap', cap: CAPABILITIES.OPS_MEDIA_CREATE } },
  {
    method: 'POST',
    path: '/ops/master-assets/:master_id/attach-media',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MEDIA_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/master-assets/:master_id/regenerate-derivatives',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MEDIA_UPDATE },
  },
  { method: 'GET', path: '/ops/media/:file_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_MEDIA_READ } },
  { method: 'GET', path: '/ops/media/:file_id/download', auth: { type: 'cap', cap: CAPABILITIES.OPS_MEDIA_READ } },
  { method: 'POST', path: '/ops/media/:file_id/signed-url', auth: { type: 'cap', cap: CAPABILITIES.OPS_MEDIA_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS ARCHIVE
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ops/master-assets/:master_id/calculate-fingerprint',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ARCHIVE_ADMIN },
  },
  {
    method: 'POST',
    path: '/ops/master-assets/:master_id/archive',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ARCHIVE_ADMIN },
  },
  {
    method: 'GET',
    path: '/ops/master-assets/:master_id/archive-status',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ARCHIVE_READ },
  },
  { method: 'GET', path: '/ops/master-assets/archived', auth: { type: 'cap', cap: CAPABILITIES.OPS_ARCHIVE_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS TOKENS
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/tokens', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'GET', path: '/ops/tokens/:token_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'GET', path: '/ops/tokens/:token_id/utility', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'GET', path: '/ops/tokens/:token_id/pricing', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  {
    method: 'POST',
    path: '/ops/tokens/:token_id/check-rewards',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_UPDATE },
  },
  {
    method: 'GET',
    path: '/ops/people/:person_id/rewards',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_HOLDER_REWARDS_READ },
  },
  { method: 'POST', path: '/ops/tokens', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_CREATE } },
  {
    method: 'PATCH',
    path: '/ops/tokens/:token_id/reserve',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_UPDATE },
  },
  { method: 'POST', path: '/ops/tokens/batch', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_CREATE } },

  // ═══════════════════════════════════════════════════════════════
  // OPS LISTINGS
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/listings', auth: { type: 'cap', cap: CAPABILITIES.OPS_LISTINGS_CREATE } },
  {
    method: 'POST',
    path: '/ops/listings/:listing_id/cancel',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_LISTINGS_UPDATE },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS MARKETPLACE SETTLEMENT
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ops/marketplace/manual-settle',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_SETTLE },
  },
  {
    method: 'GET',
    path: '/ops/marketplace/checkout-sessions/:id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_SETTLE },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS PRINT ORDERS
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/print-orders', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ } },
  {
    method: 'GET',
    path: '/ops/print-orders/:order_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ },
  },
  {
    method: 'GET',
    path: '/ops/print-orders/:order_id/events',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ },
  },
  { method: 'POST', path: '/ops/print-orders', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_CREATE } },
  {
    method: 'POST',
    path: '/ops/print-orders/:order_id/issue-job',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_CREATE },
  },
  {
    method: 'POST',
    path: '/ops/print-orders/:order_id/assign-partner',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/print-orders/:order_id/transition',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_UPDATE },
  },
  {
    method: 'GET',
    path: '/ops/print-orders/:order_id/transitions',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ },
  },
  {
    method: 'GET',
    path: '/ops/print-orders/:order_id/history',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ },
  },
  { method: 'POST', path: '/ops/print-orders/batch', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_CREATE } },

  // ═══════════════════════════════════════════════════════════════
  // OPS PRINT PARTNERS
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/print-partners', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_READ } },
  {
    method: 'GET',
    path: '/ops/print-partners/:partner_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_READ },
  },
  { method: 'POST', path: '/ops/print-partners', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_CREATE } },
  {
    method: 'PATCH',
    path: '/ops/print-partners/:partner_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/print-partners/:partner_id/capacity',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_UPDATE },
  },
  {
    method: 'GET',
    path: '/ops/print-partners/:partner_id/capacity',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // LAB QUEUE
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/lab/queue', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_READ } },
  { method: 'POST', path: '/lab/queue/:queue_id/claim', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  {
    method: 'POST',
    path: '/lab/queue/:queue_id/start-printing',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },
  {
    method: 'POST',
    path: '/lab/queue/:queue_id/mark-printed',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },
  { method: 'POST', path: '/lab/queue/:queue_id/qc-pass', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/lab/queue/:queue_id/qc-fail', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/lab/queue/:queue_id/pack', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  {
    method: 'POST',
    path: '/lab/queue/:queue_id/create-shipment',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },
  {
    method: 'POST',
    path: '/lab/queue/:queue_id/mark-shipped',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },
  { method: 'POST', path: '/lab/queue/:queue_id/complete', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  {
    method: 'POST',
    path: '/lab/queue/:queue_id/mark-delivered',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },
  { method: 'POST', path: '/lab/queue/:queue_id/reprint', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/lab/queue/:queue_id/fail', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },

  // Print fulfillment queue (intent layer)
  { method: 'GET', path: '/lab/fulfillment-queue', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_READ } },
  {
    method: 'POST',
    path: '/lab/fulfillment-queue/:intent_id/issue',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },
  {
    method: 'POST',
    path: '/lab/fulfillment-queue/:intent_id/cancel',
    auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS REVENUE + FINANCIALS
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/revenue/splits', auth: { type: 'cap', cap: CAPABILITIES.OPS_REVENUE_SPLITS_CREATE } },
  {
    method: 'GET',
    path: '/ops/revenue/splits/:master_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_REVENUE_SPLITS_READ },
  },
  { method: 'GET', path: '/ops/financials/transactions', auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_READ } },
  {
    method: 'GET',
    path: '/ops/financials/reconcile/order/:order_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_READ },
  },
  {
    method: 'GET',
    path: '/ops/financials/reconcile/event/:event_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_READ },
  },
  {
    method: 'GET',
    path: '/ops/financials/earnings/:artist_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_READ },
  },
  { method: 'POST', path: '/ops/financials/payouts', auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_CREATE } },
  { method: 'GET', path: '/ops/financials/config', auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_READ } },
  {
    method: 'PATCH',
    path: '/ops/financials/config/:key',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FINANCIALS_UPDATE },
  },

  // ═══════════════════════════════════════════════════════════════
  // MARKETPLACE (consumer authenticated surfaces)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/marketplace/cart', auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_CART_CREATE } },
  { method: 'GET', path: '/marketplace/cart/:id', auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_CART_READ } },
  {
    method: 'POST',
    path: '/marketplace/cart/:id/items',
    auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_CART_UPDATE },
  },
  {
    method: 'DELETE',
    path: '/marketplace/cart/items/:item_id',
    auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_CART_DELETE },
  },
  {
    method: 'POST',
    path: '/marketplace/checkout',
    auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_CHECKOUT_CREATE },
  },
  {
    method: 'POST',
    path: '/marketplace/checkout/:id/complete',
    auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_CHECKOUT_UPDATE },
  },
  { method: 'GET', path: '/marketplace/orders/:id', auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_ORDERS_READ } },
  {
    method: 'POST',
    path: '/marketplace/wishlist',
    auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_WISHLIST_CREATE },
  },
  { method: 'GET', path: '/marketplace/collector/dashboard', auth: { type: 'cap', cap: CAPABILITIES.MARKETPLACE_COLLECTOR_DASHBOARD } },

  // ═══════════════════════════════════════════════════════════════
  // BLOCKCHAIN (admin mutation surfaces)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/blockchain/mint/:token_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_ADMIN } },
  {
    method: 'POST',
    path: '/blockchain/retry/:queue_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_ADMIN },
  },
  { method: 'GET', path: '/blockchain/queue/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_ADMIN } },

  // ═══════════════════════════════════════════════════════════════
  // METRICS
  // ═══════════════════════════════════════════════════════════════
  // Prometheus metrics endpoint (capability-protected; scraper uses METRICS_SCRAPE_TOKEN via auth plugin)
  { method: 'GET', path: '/metrics', auth: { type: 'cap', cap: CAPABILITIES.OPS_METRICS_READ } },
  // JSON metrics endpoint (requires auth for sensitive data)
  { method: 'GET', path: '/metrics/json', auth: { type: 'cap', cap: CAPABILITIES.OPS_METRICS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // PROVIDER API v1
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/provider/capabilities',
    auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_CAPABILITIES_READ },
  },
  { method: 'POST', path: '/provider/quote', auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_QUOTE_CREATE } },
  { method: 'POST', path: '/provider/quote/rich', auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_QUOTE_CREATE } },
  { method: 'POST', path: '/provider/orders', auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_ORDERS_CREATE } },
  { method: 'GET', path: '/provider/orders/:id', auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_ORDERS_READ } },
  {
    method: 'POST',
    path: '/provider/orders/:id/events',
    auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_EVENTS_CREATE },
  },
  {
    method: 'POST',
    path: '/provider/assets/authorize',
    auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_ASSETS_AUTHORIZE },
  },
  { method: 'GET', path: '/provider/assets/fetch/:token', auth: { type: 'public' } },
  { method: 'GET', path: '/provider/orders/:id/ticket', auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_ORDERS_READ } },
  {
    method: 'POST',
    path: '/provider/orders/:id/package',
    auth: { type: 'cap', cap: CAPABILITIES.PROVIDER_PACKAGES_CREATE },
  },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN (src/routes/admin.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/admin/dashboard', auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET', path: '/admin/orders', auth: { type: 'cap', cap: CAPABILITIES.ADMIN_ORDERS_READ } },
  { method: 'GET', path: '/admin/orders/:order_id', auth: { type: 'cap', cap: CAPABILITIES.ADMIN_ORDERS_READ } },
  { method: 'GET', path: '/admin/health', auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },

  // ═══════════════════════════════════════════════════════════════
  // ANALYTICS (src/routes/analytics.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/analytics/funnel', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lab-sla', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/top-artists', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/defect-rates', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/revenue', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/event-counts', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  {
    method: 'GET',
    path: '/analytics/event-stream/:aggregate_type/:aggregate_id',
    auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ },
  },
  { method: 'GET', path: '/analytics/recent-events', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  {
    method: 'GET',
    path: '/analytics/correlation/:correlation_id',
    auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ },
  },
  { method: 'GET', path: '/analytics/asset-lifecycle', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // PAYMENTS (src/routes/payments.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/payments/connect/onboard',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_CONNECT_CREATE },
  },
  {
    method: 'GET',
    path: '/payments/connect/status/:artistId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_CONNECT_READ },
  },
  { method: 'GET', path: '/payments/payouts/pending', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_PAYOUTS_READ } },
  {
    method: 'GET',
    path: '/payments/payouts/artist/:artistId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_PAYOUTS_READ },
  },
  {
    method: 'POST',
    path: '/payments/payouts/create',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_PAYOUTS_CREATE },
  },
  {
    method: 'POST',
    path: '/payments/payouts/:payoutId/execute',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_PAYOUTS_UPDATE },
  },
  {
    method: 'POST',
    path: '/payments/payouts/:payoutId/cancel',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_PAYOUTS_UPDATE },
  },
  {
    method: 'GET',
    path: '/payments/payouts/:payoutId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_PAYOUTS_READ },
  },
  {
    method: 'POST',
    path: '/payments/orders/:orderId/refund',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_REFUND_CREATE },
  },
  { method: 'GET', path: '/payments/ledger/balances', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_LEDGER_READ } },
  {
    method: 'GET',
    path: '/payments/ledger/account/:accountCode',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_LEDGER_READ },
  },
  {
    method: 'GET',
    path: '/payments/ledger/transaction/:transactionId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_LEDGER_READ },
  },
  { method: 'GET', path: '/payments/ledger/validate', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_LEDGER_READ } },
  { method: 'GET', path: '/payments/splits/calculate', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_LEDGER_READ } },
  {
    method: 'GET',
    path: '/payments/reports/daily-revenue',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_REPORTS_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // RECONCILIATION (src/routes/payments.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/payments/reconciliation/recent',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_RECONCILIATION_READ },
  },
  {
    method: 'GET',
    path: '/payments/reconciliation/:reconciliationId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_RECONCILIATION_READ },
  },
  {
    method: 'POST',
    path: '/payments/reconciliation/run',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_RECONCILIATION_CREATE },
  },
  {
    method: 'POST',
    path: '/payments/reconciliation/:reconciliationId/resolve',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_RECONCILIATION_UPDATE },
  },
  {
    method: 'GET',
    path: '/payments/reconciliation/stale-payouts',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_RECONCILIATION_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // DISPUTES (src/routes/payments.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/payments/disputes', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_DISPUTES_READ } },
  {
    method: 'GET',
    path: '/payments/disputes/:disputeId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_DISPUTES_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // PAYOUT FREEZES (src/routes/payments.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/payments/freezes', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_FREEZES_READ } },
  {
    method: 'GET',
    path: '/payments/freezes/person/:personId',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_FREEZES_READ },
  },
  { method: 'POST', path: '/payments/freezes', auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_FREEZES_CREATE } },
  {
    method: 'POST',
    path: '/payments/freezes/:freezeId/lift',
    auth: { type: 'cap', cap: CAPABILITIES.PAYMENTS_FREEZES_UPDATE },
  },

  // ═══════════════════════════════════════════════════════════════
  // PAYOUTS (src/routes/payouts.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/payouts/connect/onboard', auth: { type: 'cap', cap: CAPABILITIES.PAYOUTS_CONNECT_CREATE } },
  {
    method: 'GET',
    path: '/payouts/connect/status/:person_id',
    auth: { type: 'cap', cap: CAPABILITIES.PAYOUTS_CONNECT_READ },
  },
  {
    method: 'GET',
    path: '/payouts/earnings/:person_id',
    auth: { type: 'cap', cap: CAPABILITIES.PAYOUTS_EARNINGS_READ },
  },
  { method: 'GET', path: '/payouts/history/:person_id', auth: { type: 'cap', cap: CAPABILITIES.PAYOUTS_HISTORY_READ } },
  {
    method: 'POST',
    path: '/ops/payouts/initiate/:person_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUTS_CREATE },
  },
  { method: 'GET', path: '/ops/payouts/pending', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUTS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS PERFORMANCE (src/routes/performance.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/performance/metrics', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_READ } },
  { method: 'GET', path: '/ops/performance/queries', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_READ } },
  { method: 'GET', path: '/ops/performance/cache', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_READ } },
  {
    method: 'GET',
    path: '/ops/performance/slow-queries',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_READ },
  },
  { method: 'GET', path: '/ops/performance/health', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_READ } },
  { method: 'POST', path: '/ops/performance/reset', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_ADMIN } },
  { method: 'PUT', path: '/ops/performance/threshold', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_ADMIN } },
  { method: 'GET', path: '/ops/performance/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_PERFORMANCE_READ } },

  // ═══════════════════════════════════════════════════════════════
  // CMS (legacy /ai-metadata paths) (src/routes/ai-metadata.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ai-metadata/derivatives/:masterId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CREATE },
  },
  {
    method: 'GET',
    path: '/ai-metadata/derivatives/:masterId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ },
  },
  {
    method: 'POST',
    path: '/ai-metadata/vision/:masterId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CREATE },
  },
  { method: 'GET', path: '/ai-metadata/vision/:masterId', auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ } },
  { method: 'POST', path: '/ai-metadata/ocr/:masterId', auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CREATE } },
  { method: 'GET', path: '/ai-metadata/ocr/:masterId', auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ } },
  {
    method: 'POST',
    path: '/ai-metadata/embeddings/:masterId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CREATE },
  },
  {
    method: 'POST',
    path: '/ai-metadata/process/:masterId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CREATE },
  },
  { method: 'GET', path: '/ai-metadata/search', auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ } },
  { method: 'GET', path: '/ai-metadata/search/facets', auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ } },
  {
    method: 'GET',
    path: '/ai-metadata/metadata/:masterId/revisions',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ },
  },
  {
    method: 'POST',
    path: '/ai-metadata/metadata/:masterId/certify/:revisionId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CERTIFY },
  },
  {
    method: 'POST',
    path: '/ai-metadata/metadata/:masterId/reject/:revisionId',
    auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_CERTIFY },
  },
  { method: 'GET', path: '/ai-metadata/stats', auth: { type: 'cap', cap: CAPABILITIES.AI_METADATA_READ } },

  // ═══════════════════════════════════════════════════════════════
  // PRINT COGS (src/routes/printCOGS.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/print/calculate-cogs', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },
  { method: 'GET', path: '/ops/print/pricing-matrix', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },
  { method: 'GET', path: '/ops/print/papers', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },
  { method: 'GET', path: '/ops/print/tiers', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },
  { method: 'GET', path: '/ops/print/sizes', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },
  {
    method: 'POST',
    path: '/ops/print/record-actual-costs',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_CREATE },
  },
  { method: 'GET', path: '/ops/print/cost-variance', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },
  { method: 'GET', path: '/ops/print/cost-configs', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_COGS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // MARKETPLACE PRICING (src/routes/marketplacePricing.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ops/marketplace/pricing/calculate',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_READ },
  },
  {
    method: 'POST',
    path: '/ops/marketplace/pricing/create',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_CREATE },
  },
  {
    method: 'GET',
    path: '/ops/marketplace/catalog',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_READ },
  },
  {
    method: 'POST',
    path: '/ops/marketplace/sale',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_CREATE },
  },
  {
    method: 'GET',
    path: '/ops/marketplace/pricing/:id/forecast',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_READ },
  },
  {
    method: 'PUT',
    path: '/ops/marketplace/artist/:id/momentum',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_UPDATE },
  },
  {
    method: 'GET',
    path: '/ops/marketplace/pricing/escalation-candidates',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_READ },
  },
  {
    method: 'GET',
    path: '/ops/marketplace/artist/:id/performance',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // DIGITAL TOKEN PRICING (src/routes/digitalTokenPricing.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ops/digital/pricing/calculate',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_READ },
  },
  {
    method: 'POST',
    path: '/ops/digital/pricing/create',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_CREATE },
  },
  { method: 'GET', path: '/ops/digital/catalog', auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_READ } },
  {
    method: 'POST',
    path: '/ops/digital/mint/:id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_CREATE },
  },
  {
    method: 'GET',
    path: '/ops/digital/pricing/:id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_READ },
  },
  { method: 'GET', path: '/ops/digital/tiers', auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_READ } },
  { method: 'GET', path: '/ops/digital/revenue', auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_READ } },
  {
    method: 'GET',
    path: '/ops/digital/master/:id/pricing',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_DIGITAL_PRICING_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // TIME-BASED UTILITY (src/routes/timeBasedUtility.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/time/hold/start', auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_CREATE } },
  {
    method: 'POST',
    path: '/ops/time/hold/update/:id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_CREATE },
  },
  { method: 'POST', path: '/ops/time/transfer/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_CREATE } },
  { method: 'GET', path: '/ops/time/hold/:token_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_READ } },
  {
    method: 'GET',
    path: '/ops/time/utilities/:token_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_READ },
  },
  {
    method: 'GET',
    path: '/ops/time/summary/:token_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_READ },
  },
  { method: 'GET', path: '/ops/time/states', auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_READ } },
  { method: 'GET', path: '/ops/time/distribution', auth: { type: 'cap', cap: CAPABILITIES.OPS_TIME_UTILITY_READ } },

  // ═══════════════════════════════════════════════════════════════
  // ENTERPRISE LICENSING (src/routes/enterpriseLicensing.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/api/enterprise/license-types',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ },
  },
  {
    method: 'GET',
    path: '/api/enterprise/license-types/:typeCode',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ },
  },
  {
    method: 'POST',
    path: '/api/enterprise/clients',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_CREATE },
  },
  {
    method: 'GET',
    path: '/api/enterprise/clients/:clientId',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_READ },
  },
  { method: 'GET', path: '/api/enterprise/clients', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_READ } },
  {
    method: 'POST',
    path: '/api/enterprise/clients/:clientId/verify',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_CREATE },
  },
  {
    method: 'POST',
    path: '/api/enterprise/calculate-fee',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ },
  },
  {
    method: 'POST',
    path: '/api/enterprise/licenses',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_CREATE },
  },
  {
    method: 'GET',
    path: '/api/enterprise/licenses/:agreementId',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ },
  },
  { method: 'GET', path: '/api/enterprise/licenses', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ } },
  {
    method: 'POST',
    path: '/api/enterprise/licenses/:agreementId/activate',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_UPDATE },
  },
  {
    method: 'POST',
    path: '/api/enterprise/licenses/:agreementId/terminate',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_UPDATE },
  },
  {
    method: 'POST',
    path: '/api/enterprise/usage/track',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_USAGE_CREATE },
  },
  {
    method: 'GET',
    path: '/api/enterprise/usage/:agreementId/stats',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_USAGE_READ },
  },
  {
    method: 'GET',
    path: '/api/enterprise/subscription-plans',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_READ },
  },
  {
    method: 'POST',
    path: '/api/enterprise/subscriptions',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_CREATE },
  },
  {
    method: 'POST',
    path: '/api/enterprise/subscriptions/:subscriptionId/process-billing',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_UPDATE },
  },
  {
    method: 'POST',
    path: '/api/enterprise/subscriptions/:subscriptionId/cancel',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_UPDATE },
  },
  {
    method: 'GET',
    path: '/api/enterprise/reports/revenue-summary',
    auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_REPORTS_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // DEVELOPER PORTAL (src/routes/developerPortal.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/api/developers', auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_CREATE } },
  { method: 'GET', path: '/api/developers/:developerId', auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_READ } },
  {
    method: 'PATCH',
    path: '/api/developers/:developerId/tier',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_UPDATE },
  },
  {
    method: 'POST',
    path: '/api/developers/:developerId/suspend',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_UPDATE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/stats',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_READ },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/onboarding',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_READ },
  },
  {
    method: 'POST',
    path: '/api/developers/:developerId/keys',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_KEYS_CREATE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/keys',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_KEYS_READ },
  },
  { method: 'POST', path: '/api/auth/verify-key', auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_AUTH_VERIFY } },
  {
    method: 'DELETE',
    path: '/api/developers/:developerId/keys/:keyId',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_KEYS_DELETE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/usage/current',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_USAGE_READ },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/usage/:year/:month',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_USAGE_READ },
  },
  {
    method: 'POST',
    path: '/api/internal/log-request',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_INTERNAL_LOG },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/rate-limit',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_RATE_LIMIT_READ },
  },
  {
    method: 'POST',
    path: '/api/developers/:developerId/webhooks',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_WEBHOOKS_CREATE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/webhooks',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_WEBHOOKS_READ },
  },
  {
    method: 'GET',
    path: '/api/webhooks/:endpointId',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_WEBHOOKS_READ },
  },
  {
    method: 'DELETE',
    path: '/api/webhooks/:endpointId',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_WEBHOOKS_DELETE },
  },
  {
    method: 'GET',
    path: '/api/webhooks/events/types',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_WEBHOOKS_READ },
  },
  { method: 'GET', path: '/api/plans', auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_PLANS_READ } },
  { method: 'GET', path: '/api/plans/:planCode', auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_PLANS_READ } },
  {
    method: 'POST',
    path: '/api/developers/:developerId/subscription',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_SUBSCRIPTION_CREATE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/subscription',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_SUBSCRIPTION_READ },
  },
  {
    method: 'POST',
    path: '/api/developers/:developerId/tickets',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_TICKETS_CREATE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/tickets',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_TICKETS_READ },
  },
  { method: 'GET', path: '/api/tickets/:ticketId', auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_TICKETS_READ } },
  {
    method: 'PATCH',
    path: '/api/tickets/:ticketId/status',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_TICKETS_UPDATE },
  },
  {
    method: 'GET',
    path: '/api/developers/:developerId/dashboard',
    auth: { type: 'cap', cap: CAPABILITIES.DEVELOPER_DASHBOARD_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // BUSINESS METRICS (src/routes/businessMetrics.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/metrics/business', auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ } },
  { method: 'GET', path: '/ops/metrics/gmv', auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ } },
  {
    method: 'GET',
    path: '/ops/metrics/conversion',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ },
  },
  { method: 'GET', path: '/ops/metrics/revenue', auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ } },
  {
    method: 'GET',
    path: '/ops/metrics/marketplace',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ },
  },
  { method: 'GET', path: '/ops/metrics/artists', auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ } },
  { method: 'GET', path: '/ops/metrics/period', auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ } },
  { method: 'GET', path: '/ops/metrics/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_BUSINESS_METRICS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // ERROR TRACKING (src/routes/errorTracking.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/errors/recent', auth: { type: 'cap', cap: CAPABILITIES.OPS_ERRORS_READ } },
  { method: 'GET', path: '/ops/errors/:error_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ERRORS_READ } },
  { method: 'GET', path: '/ops/errors/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_ERRORS_READ } },
  { method: 'POST', path: '/ops/errors/:error_id/resolve', auth: { type: 'cap', cap: CAPABILITIES.OPS_ERRORS_UPDATE } },
  { method: 'GET', path: '/ops/alerts/active', auth: { type: 'cap', cap: CAPABILITIES.OPS_ALERTS_READ } },
  {
    method: 'POST',
    path: '/ops/alerts/:alert_id/acknowledge',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_ALERTS_UPDATE },
  },
  { method: 'GET', path: '/ops/errors/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_ERRORS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // PAYOUT MONITORING (src/routes/payoutMonitoring.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/payouts/health', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ } },
  { method: 'GET', path: '/ops/payouts/failed', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ } },
  {
    method: 'GET',
    path: '/ops/ledger/reconciliation',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ },
  },
  { method: 'GET', path: '/ops/payouts/velocity', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ } },
  { method: 'GET', path: '/ops/payouts/escrowed', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ } },
  {
    method: 'GET',
    path: '/ops/payouts/eligibility',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ },
  },
  { method: 'GET', path: '/ops/financial/health', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ } },
  {
    method: 'GET',
    path: '/ops/payouts/anomalies',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ },
  },
  { method: 'GET', path: '/ops/payouts/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_PAYOUT_MONITORING_READ } },

  // ═══════════════════════════════════════════════════════════════
  // DASHBOARDS (src/routes/dashboards.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/dashboard/overview', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },
  { method: 'GET', path: '/ops/dashboard/health', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },
  { method: 'GET', path: '/ops/dashboard/components', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },
  { method: 'GET', path: '/ops/dashboard/timeseries', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },
  { method: 'GET', path: '/ops/dashboard/issues', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },
  { method: 'GET', path: '/ops/dashboard/alerts', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },
  { method: 'GET', path: '/ops/dashboard/summary', auth: { type: 'cap', cap: CAPABILITIES.OPS_DASHBOARD_READ } },

  // ═══════════════════════════════════════════════════════════════
  // ML MODULES (src/routes/mlModules.ts)
  // ═══════════════════════════════════════════════════════════════

  // Preflight Risk Scoring
  {
    method: 'POST',
    path: '/ml/preflight/:queue_id/score',
    auth: { type: 'cap', cap: CAPABILITIES.ML_PREFLIGHT_CREATE },
  },
  { method: 'GET', path: '/ml/preflight/:queue_id', auth: { type: 'cap', cap: CAPABILITIES.ML_PREFLIGHT_READ } },
  { method: 'GET', path: '/ml/preflight/order/:order_id', auth: { type: 'cap', cap: CAPABILITIES.ML_PREFLIGHT_READ } },
  { method: 'GET', path: '/ml/preflight/stats', auth: { type: 'cap', cap: CAPABILITIES.ML_PREFLIGHT_READ } },

  // Defect Detection
  { method: 'POST', path: '/ml/defect/:qc_id/classify', auth: { type: 'cap', cap: CAPABILITIES.ML_DEFECT_CREATE } },
  { method: 'GET', path: '/ml/defect/:qc_id', auth: { type: 'cap', cap: CAPABILITIES.ML_DEFECT_READ } },
  { method: 'GET', path: '/ml/defect/trend', auth: { type: 'cap', cap: CAPABILITIES.ML_DEFECT_READ } },
  { method: 'GET', path: '/ml/defect/stats', auth: { type: 'cap', cap: CAPABILITIES.ML_DEFECT_READ } },

  // Turnaround Prediction
  {
    method: 'POST',
    path: '/ml/turnaround/:queue_id/predict',
    auth: { type: 'cap', cap: CAPABILITIES.ML_TURNAROUND_CREATE },
  },
  {
    method: 'POST',
    path: '/ml/turnaround/:queue_id/actual',
    auth: { type: 'cap', cap: CAPABILITIES.ML_TURNAROUND_CREATE },
  },
  { method: 'GET', path: '/ml/turnaround/:queue_id', auth: { type: 'cap', cap: CAPABILITIES.ML_TURNAROUND_READ } },
  { method: 'GET', path: '/ml/turnaround/accuracy', auth: { type: 'cap', cap: CAPABILITIES.ML_TURNAROUND_READ } },

  // Recommendation Engine
  {
    method: 'POST',
    path: '/ml/recommendations/interact',
    auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_CREATE },
  },
  {
    method: 'POST',
    path: '/ml/recommendations/:person_id/generate',
    auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_CREATE },
  },
  {
    method: 'GET',
    path: '/ml/recommendations/:person_id',
    auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_READ },
  },
  {
    method: 'GET',
    path: '/ml/recommendations/similar/:master_id',
    auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_READ },
  },
  {
    method: 'GET',
    path: '/ml/recommendations/stats',
    auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_READ },
  },

  // Shared ML Recommendations Log
  { method: 'GET', path: '/ml/recommendations-log', auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_READ } },
  {
    method: 'POST',
    path: '/ml/recommendations-log/:id/accept',
    auth: { type: 'cap', cap: CAPABILITIES.ML_RECOMMENDATIONS_ADMIN },
  },

  // ═══════════════════════════════════════════════════════════════
  // COMPLIANCE & AUDIT EXPORT
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/compliance/summary', auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_EXPORT_READ } },
  {
    method: 'GET',
    path: '/ops/compliance/audit-export',
    auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_EXPORT_READ },
  },
  {
    method: 'GET',
    path: '/ops/compliance/financial-export',
    auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_EXPORT_READ },
  },
  {
    method: 'GET',
    path: '/ops/compliance/user-data/:person_id',
    auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_USER_DATA_READ },
  },
  {
    method: 'GET',
    path: '/ops/compliance/data-retention',
    auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_EXPORT_READ },
  },
  {
    method: 'POST',
    path: '/ops/compliance/erasure/:person_id',
    auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_USER_DATA_DELETE },
  },
  {
    method: 'GET',
    path: '/ops/compliance/erasure/:person_id/log',
    auth: { type: 'cap', cap: CAPABILITIES.COMPLIANCE_USER_DATA_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS SECURITY (src/routes/security.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/security/blocklist', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECURITY_READ } },
  { method: 'POST', path: '/ops/security/blocklist', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECURITY_ADMIN } },
  {
    method: 'DELETE',
    path: '/ops/security/blocklist/:ip',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_SECURITY_ADMIN },
  },
  { method: 'GET', path: '/ops/security/abuse-events', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECURITY_READ } },
  { method: 'GET', path: '/ops/security/abuse-events/:ip', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECURITY_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS OBSERVABILITY (src/routes/observability.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/ops/observability/requests',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_OBSERVABILITY_READ },
  },
  {
    method: 'GET',
    path: '/ops/observability/performance',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_OBSERVABILITY_READ },
  },
  { method: 'GET', path: '/ops/observability/errors', auth: { type: 'cap', cap: CAPABILITIES.OPS_OBSERVABILITY_READ } },
  { method: 'GET', path: '/ops/observability/slow', auth: { type: 'cap', cap: CAPABILITIES.OPS_OBSERVABILITY_READ } },
  {
    method: 'POST',
    path: '/ops/observability/rollup',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_OBSERVABILITY_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS QUALITY SCORING (src/routes/qualityScoring.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/quality/scores/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_READ } },
  {
    method: 'GET',
    path: '/ops/quality/scores/:master_id/history',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_READ },
  },
  { method: 'GET', path: '/ops/quality/thresholds', auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_READ } },
  { method: 'GET', path: '/ops/quality/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_READ } },
  { method: 'GET', path: '/ops/quality/alerts', auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_READ } },
  {
    method: 'POST',
    path: '/ops/quality/alerts/:alert_id/acknowledge',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_WRITE },
  },
  { method: 'GET', path: '/ops/quality/tier-distribution', auth: { type: 'cap', cap: CAPABILITIES.OPS_QUALITY_READ } },

  // ═══════════════════════════════════════════════════════════════
  // OPS KYC/AML (src/routes/kycVerification.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/kyc/verifications', auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_READ } },
  { method: 'GET', path: '/ops/kyc/verifications/me', auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_READ } },
  { method: 'GET', path: '/ops/kyc/limits/me', auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_READ } },
  { method: 'POST', path: '/ops/kyc/check-transaction', auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_READ } },
  { method: 'POST', path: '/ops/kyc/webhooks/persona', auth: { type: 'public' } },
  { method: 'GET', path: '/ops/kyc/admin/pending-reviews', auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_ADMIN } },
  {
    method: 'POST',
    path: '/ops/kyc/admin/verifications/:id/approve',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_ADMIN },
  },
  {
    method: 'POST',
    path: '/ops/kyc/admin/verifications/:id/reject',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_ADMIN },
  },
  { method: 'GET', path: '/ops/kyc/admin/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_KYC_ADMIN } },

  // NOTE: aiValuation.ts and aiBudget.ts routes removed — files do not exist yet.
  // NOTE: /ops/blockchain/* entries removed — actual routes use /blockchain/* (already mapped above).

  // ═══════════════════════════════════════════════════════════════
  // VERIFICATION — PUBLIC TRUTH ORACLE (src/routes/verification.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/verify/passport/:passport_id', auth: { type: 'public' } },
  { method: 'GET', path: '/verify/passport/:passport_id/rights-now', auth: { type: 'public' } },
  { method: 'GET', path: '/verify/passport/:passport_id/lineage', auth: { type: 'public' } },
  { method: 'POST', path: '/verify/fingerprint-match', auth: { type: 'public' } },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN PASSPORTS (src/routes/adminPassports.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/admin/passports/issue', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_ISSUE } },
  { method: 'GET', path: '/admin/passports/:id', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_READ } },
  { method: 'POST', path: '/admin/passports/:id/revoke', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_ADMIN } },
  { method: 'POST', path: '/admin/passports/:id/supersede', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_ADMIN } },
  { method: 'POST', path: '/admin/passports/:id/disputes/open', auth: { type: 'cap', cap: CAPABILITIES.DISPUTE_OPEN } },
  { method: 'POST', path: '/admin/disputes/:id/resolve', auth: { type: 'cap', cap: CAPABILITIES.DISPUTE_RESOLVE } },
  { method: 'POST', path: '/admin/rights-policies/publish', auth: { type: 'cap', cap: CAPABILITIES.RIGHTS_POLICY_PUBLISH } },
  { method: 'POST', path: '/admin/signer-keys/register', auth: { type: 'cap', cap: CAPABILITIES.SIGNER_KEYS_ADMIN } },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN EVIDENCE BUNDLES (src/routes/adminEvidence.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/admin/evidence/capture-sessions', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_WRITE } },
  { method: 'GET', path: '/admin/evidence/capture-sessions/:session_id', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_READ } },
  { method: 'POST', path: '/admin/evidence/capture-sessions/:session_id/calibration', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_WRITE } },
  { method: 'POST', path: '/admin/evidence/capture-sessions/:session_id/qc-report', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_WRITE } },
  { method: 'GET', path: '/admin/evidence/master-assets/:master_asset_id/packet', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_READ } },
  { method: 'GET', path: '/admin/evidence/stats', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_READ } },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN FINGERPRINTS (src/routes/adminEvidence.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/admin/fingerprints/register', auth: { type: 'cap', cap: CAPABILITIES.FINGERPRINT_ADMIN } },
  { method: 'PUT', path: '/admin/fingerprints/:master_asset_id', auth: { type: 'cap', cap: CAPABILITIES.FINGERPRINT_ADMIN } },
  { method: 'GET', path: '/admin/fingerprints/:master_asset_id', auth: { type: 'cap', cap: CAPABILITIES.FINGERPRINT_ADMIN } },
  { method: 'GET', path: '/admin/fingerprints/stats', auth: { type: 'cap', cap: CAPABILITIES.FINGERPRINT_ADMIN } },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN PARTNER KEYS + WEBHOOKS (src/routes/adminPartnerKeys.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/admin/partner-keys/issue', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'GET', path: '/admin/partner-keys', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'GET', path: '/admin/partner-keys/stats', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'GET', path: '/admin/partner-keys/:key_id', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'POST', path: '/admin/partner-keys/:key_id/suspend', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'POST', path: '/admin/partner-keys/:key_id/activate', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'POST', path: '/admin/partner-keys/:key_id/revoke', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'POST', path: '/admin/partner-keys/:key_id/webhooks', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'GET', path: '/admin/partner-keys/:key_id/webhooks', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },
  { method: 'DELETE', path: '/admin/partner-webhooks/:subscription_id', auth: { type: 'cap', cap: CAPABILITIES.PARTNER_KEYS_ADMIN } },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN RIGHTS SNAPSHOTTER (src/routes/adminPartnerKeys.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/admin/rights-snapshotter/run', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_ADMIN } },
  { method: 'GET', path: '/admin/rights-snapshotter/stats', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_ADMIN } },
  { method: 'GET', path: '/admin/rights-snapshotter/runs', auth: { type: 'cap', cap: CAPABILITIES.PASSPORT_ADMIN } },

  // ═══════════════════════════════════════════════════════════════
  // ADMIN ETL CONTROL PLANE (src/routes/adminEtl.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/admin/etl/jobs', auth: { type: 'cap', cap: CAPABILITIES.ETL_ADMIN } },
  { method: 'GET', path: '/admin/etl/stats', auth: { type: 'cap', cap: CAPABILITIES.ETL_ADMIN } },
  { method: 'GET', path: '/admin/etl/jobs/:run_id', auth: { type: 'cap', cap: CAPABILITIES.ETL_ADMIN } },
  { method: 'POST', path: '/admin/etl/jobs/:run_id/replay', auth: { type: 'cap', cap: CAPABILITIES.ETL_ADMIN } },
  { method: 'GET', path: '/admin/etl/verify-cache/stats', auth: { type: 'cap', cap: CAPABILITIES.ETL_ADMIN } },

  // ═══════════════════════════════════════════════════════════════
  // OPS ADMIN API (src/routes/adminApi.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/users', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/users/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/transactions', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/transactions/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/analytics/financial', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/analytics/revenue', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/analytics/users', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/blockchain/transactions', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/blockchain/minting', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/blockchain/gas-metrics', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/activities/recent', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/certifications/requests', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/featured', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/health/services', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/logs/errors', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/monitoring/performance', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/audit', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/audit/export', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/audit/statistics', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'POST', path: '/ops/audit/:id/flag', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/ops/sessions', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'DELETE', path: '/ops/sessions/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'DELETE', path: '/ops/sessions', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_WRITE } },
  { method: 'GET', path: '/ops/sessions/statistics', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },
  { method: 'GET', path: '/ops/settings', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_READ } },

  // ═══════════════════════════════════════════════════════════════
  // FRAUD DETECTION (src/routes/fraudDetection.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/fraud-detection/scan', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_CREATE } },
  {
    method: 'GET',
    path: '/ops/fraud-detection/results/:master_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ },
  },
  { method: 'GET', path: '/ops/fraud-detection/assignees', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },
  { method: 'GET', path: '/ops/fraud-detection/review-queue', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },
  {
    method: 'GET',
    path: '/ops/fraud-detection/review-queue/:review_id/events',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ },
  },
  {
    method: 'GET',
    path: '/ops/fraud-detection/review-queue/:review_id/events/export.csv',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ },
  },
  {
    method: 'POST',
    path: '/ops/fraud-detection/review-queue/bulk-assign',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/fraud-detection/review-queue/bulk-resolve',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/fraud-detection/review-queue/:review_id/assign',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/fraud-detection/review-queue/:review_id/resolve',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_UPDATE },
  },
  { method: 'GET', path: '/ops/fraud-detection/config', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },
  { method: 'PUT', path: '/ops/fraud-detection/config/:key', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_UPDATE } },

  // ═══════════════════════════════════════════════════════════════
  // FRAUD DETECTION STATS (src/routes/fraudDetectionStats.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/fraud-detection/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },
  { method: 'GET', path: '/ops/fraud-detection/high-risk', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },
  { method: 'GET', path: '/ops/fraud-detection/duplicates', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },
  { method: 'GET', path: '/ops/fraud-detection/scans', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRAUD_DETECTION_READ } },

  // ═══════════════════════════════════════════════════════════════
  // EXHIBITION LOANS (src/routes/exhibitionLoans.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/exhibition-loans', auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_CREATE } },
  { method: 'GET', path: '/ops/exhibition-loans', auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_READ } },
  {
    method: 'GET',
    path: '/ops/exhibition-loans/:loan_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_READ },
  },
  {
    method: 'POST',
    path: '/ops/exhibition-loans/:loan_id/approve',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/exhibition-loans/:loan_id/status',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/exhibition-loans/:loan_id/impact',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/exhibition-loans/:loan_id/claim',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_UPDATE },
  },
  {
    method: 'POST',
    path: '/ops/exhibition-loans/:loan_id/vote',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_UPDATE },
  },
  { method: 'GET', path: '/ops/exhibition-loans/active', auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_READ } },
  { method: 'GET', path: '/ops/exhibition-loans/stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // EXHIBITION LOAN STATS (src/routes/exhibitionLoanStats.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/ops/exhibition-loans/metrics',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_READ },
  },
  {
    method: 'GET',
    path: '/ops/exhibition-loans/votes/pending',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_EXHIBITION_LOANS_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // OPS INSTITUTIONS (src/routes/exhibitionLoans.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ops/institutions', auth: { type: 'cap', cap: CAPABILITIES.OPS_INSTITUTIONS_READ } },
  { method: 'POST', path: '/ops/institutions', auth: { type: 'cap', cap: CAPABILITIES.OPS_INSTITUTIONS_CREATE } },

  // ═══════════════════════════════════════════════════════════════
  // FRACTIONAL OWNERSHIP (src/routes/fractionalOwnership.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/fractional-listings', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_CREATE } },
  { method: 'GET', path: '/ops/fractional-listings', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },
  {
    method: 'GET',
    path: '/ops/fractional-listings/:listing_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },
  {
    method: 'POST',
    path: '/ops/fractional-listings/:listing_id/launch',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_CREATE },
  },
  { method: 'GET', path: '/ops/fractional-listings/active', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },
  { method: 'POST', path: '/ops/fractional-shares/purchase', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_CREATE } },
  { method: 'GET', path: '/ops/fractional-shares/my-holdings', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },
  {
    method: 'GET',
    path: '/ops/fractional-shares/:shareholder_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },
  { method: 'GET', path: '/ops/fractional-shares/transactions', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },
  {
    method: 'POST',
    path: '/ops/fractional-governance/proposals',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_GOVERNANCE },
  },
  {
    method: 'GET',
    path: '/ops/fractional-governance/proposals/:proposal_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },
  {
    method: 'POST',
    path: '/ops/fractional-governance/proposals/:proposal_id/vote',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_GOVERNANCE },
  },
  {
    method: 'POST',
    path: '/ops/fractional-governance/proposals/:proposal_id/finalize',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_GOVERNANCE },
  },
  { method: 'POST', path: '/ops/fractional-dividends', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_CREATE } },
  { method: 'GET', path: '/ops/fractional-dividends', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },
  { method: 'GET', path: '/ops/fractional-dividends/my-dividends', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },
  { method: 'GET', path: '/ops/fractional-stats', auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ } },

  // ═══════════════════════════════════════════════════════════════
  // FRACTIONAL OWNERSHIP STATS (src/routes/fractionalOwnershipStats.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/ops/fractional-ownership/metrics',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },
  {
    method: 'GET',
    path: '/ops/fractional-ownership/listings',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },
  {
    method: 'GET',
    path: '/ops/fractional-ownership/transactions',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },
  {
    method: 'GET',
    path: '/ops/fractional-ownership/top-shareholders',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // CHROMA INTAKE & DERIVATIVES (src/routes/chromaIntake.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/chroma/intake', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'POST', path: '/chroma/master/lock', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'GET', path: '/chroma/master/:id/lock-status', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'GET', path: '/chroma/skus', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'GET', path: '/chroma/skus/:code', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'POST', path: '/chroma/skus/readiness', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'GET', path: '/chroma/pricing-policy', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'POST', path: '/arc/derivatives/spec', auth: { type: 'cap', cap: CAPABILITIES.ARC_DERIVATIVES_CREATE } },
  { method: 'POST', path: '/arc/derivatives/enqueue', auth: { type: 'cap', cap: CAPABILITIES.ARC_DERIVATIVES_CREATE } },
  { method: 'GET', path: '/arc/derivatives/:specId', auth: { type: 'cap', cap: CAPABILITIES.ARC_DERIVATIVES_READ } },
  { method: 'GET', path: '/chroma/validation/:id', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'GET', path: '/chroma/remediation', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },

  // ═══════════════════════════════════════════════════════════════
  // CHROMA DEVELOP (EditRecipe v1) (src/routes/chromaDevelop.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/chroma/raw-assets/initiate-upload', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'POST', path: '/chroma/raw-assets/complete-upload', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'GET', path: '/chroma/raw-assets', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'GET', path: '/chroma/raw-assets/:id', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'POST', path: '/chroma/edit-recipes', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'PUT', path: '/chroma/edit-recipes/:id', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'POST', path: '/chroma/edit-recipes/:id/lock', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'GET', path: '/chroma/edit-recipes', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'POST', path: '/chroma/renders', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_CREATE } },
  { method: 'GET', path: '/chroma/renders', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },
  { method: 'GET', path: '/chroma/render-jobs/:id', auth: { type: 'cap', cap: CAPABILITIES.CHROMA_INTAKE_READ } },

  // ═══════════════════════════════════════════════════════════════
  // CHROMA MASTER STUDIO (CMS) (src/routes/chromaMasterStudio.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/cms/sessions/:id/segment', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_READ } },
  { method: 'POST', path: '/cms/sessions/:id/nl-edit', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_UPDATE } },
  { method: 'POST', path: '/cms/sessions', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_CREATE } },
  { method: 'GET', path: '/cms/sessions', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_READ } },
  { method: 'GET', path: '/cms/sessions/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_READ } },
  { method: 'PATCH', path: '/cms/sessions/:id/status', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_UPDATE } },
  { method: 'POST', path: '/cms/sessions/:id/graphs', auth: { type: 'cap', cap: CAPABILITIES.CMS_GRAPHS_CREATE } },
  { method: 'GET', path: '/cms/sessions/:id/graphs', auth: { type: 'cap', cap: CAPABILITIES.CMS_GRAPHS_READ } },
  { method: 'GET', path: '/cms/graphs/:graph_id', auth: { type: 'cap', cap: CAPABILITIES.CMS_GRAPHS_READ } },
  { method: 'POST', path: '/cms/merge', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_CREATE } },
  { method: 'GET', path: '/cms/merge/:id/download', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'POST', path: '/cms/sessions/:id/render/preview', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_CREATE } },
  { method: 'GET', path: '/cms/renders/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'GET', path: '/cms/renders/:id/verify', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'POST', path: '/cms/sessions/:id/export', auth: { type: 'cap', cap: CAPABILITIES.CMS_EXPORT_CREATE } },
  { method: 'GET', path: '/cms/sessions/:id/manifests', auth: { type: 'cap', cap: CAPABILITIES.CMS_MANIFEST_READ } },
  { method: 'GET', path: '/cms/manifests/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_MANIFEST_READ } },
  { method: 'GET', path: '/admin/cms/sessions', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'GET', path: '/admin/cms/sessions/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'POST', path: '/admin/cms/evidence', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_WRITE } },
  { method: 'POST', path: '/admin/cms/evidence/:evidence_id/attach', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_WRITE } },
  { method: 'GET', path: '/admin/cms/evidence/by-link', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_READ } },
  { method: 'GET', path: '/admin/cms/evidence/:evidence_id', auth: { type: 'cap', cap: CAPABILITIES.EVIDENCE_READ } },
  { method: 'POST', path: '/admin/cms/evidence/:evidence_id/verify-hash', auth: { type: 'cap', cap: CAPABILITIES.CMS_METRICS_ADMIN } },

  // CMS Color Spec Governance
  { method: 'POST', path: '/admin/cms/color-specs', auth: { type: 'cap', cap: CAPABILITIES.CMS_COLOR_SPEC_ADMIN } },
  { method: 'GET', path: '/admin/cms/color-specs', auth: { type: 'cap', cap: CAPABILITIES.CMS_COLOR_SPEC_ADMIN } },
  { method: 'GET', path: '/admin/cms/color-specs/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_COLOR_SPEC_ADMIN } },

  // CMS Color Metrics Governance
  { method: 'POST', path: '/admin/cms/metrics-packs', auth: { type: 'cap', cap: CAPABILITIES.CMS_METRICS_ADMIN } },
  { method: 'GET', path: '/admin/cms/metrics-packs', auth: { type: 'cap', cap: CAPABILITIES.CMS_SCORECARD_READ } },
  { method: 'GET', path: '/admin/cms/metrics-packs/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_SCORECARD_READ } },
  { method: 'POST', path: '/admin/cms/sessions/:id/measurements', auth: { type: 'cap', cap: CAPABILITIES.CMS_MEASUREMENT_CREATE } },
  { method: 'GET', path: '/admin/cms/sessions/:id/measurements', auth: { type: 'cap', cap: CAPABILITIES.CMS_MEASUREMENT_CREATE } },
  { method: 'POST', path: '/admin/cms/sessions/:id/compute-scorecard', auth: { type: 'cap', cap: CAPABILITIES.CMS_SCORECARD_CREATE } },
  { method: 'GET', path: '/admin/cms/sessions/:id/scorecards', auth: { type: 'cap', cap: CAPABILITIES.CMS_SCORECARD_READ } },
  { method: 'GET', path: '/admin/cms/sessions/:id/scorecards/latest', auth: { type: 'cap', cap: CAPABILITIES.CMS_SCORECARD_READ } },

  // CMS Incidents
  { method: 'POST', path: '/admin/incidents', auth: { type: 'cap', cap: CAPABILITIES.CMS_INCIDENT_CREATE } },
  { method: 'GET', path: '/admin/incidents', auth: { type: 'cap', cap: CAPABILITIES.CMS_INCIDENT_READ } },
  { method: 'GET', path: '/admin/incidents/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_INCIDENT_READ } },
  { method: 'PATCH', path: '/admin/incidents/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_INCIDENT_UPDATE } },

  // CMS Edit Recipes
  { method: 'POST', path: '/admin/cms/sessions/:id/edit-recipes', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_CREATE } },
  { method: 'GET', path: '/admin/cms/sessions/:id/edit-recipes', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_READ } },
  { method: 'GET', path: '/admin/cms/sessions/:id/committed-recipes', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_READ } },
  { method: 'POST', path: '/admin/cms/sessions/:id/active-recipe', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_CREATE } },
  { method: 'POST', path: '/admin/cms/edit-recipes/:id/commit', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_CREATE } },
  { method: 'GET', path: '/admin/cms/edit-recipes/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_READ } },

  // CMS LUT Objects (generic fetch by object_key) + LUT bake factories
  { method: 'GET', path: '/cms/luts/object', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'POST', path: '/cms/luts/curves', auth: { type: 'cap', cap: CAPABILITIES.CMS_GRAPHS_CREATE } },
  { method: 'POST', path: '/cms/luts/hsl', auth: { type: 'cap', cap: CAPABILITIES.CMS_GRAPHS_CREATE } },
  { method: 'GET', path: '/admin/cms/luts/hsl/:hash', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'GET', path: '/admin/cms/adjustment-lut', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'POST', path: '/admin/cms/luts/hsl', auth: { type: 'cap', cap: CAPABILITIES.CMS_GRAPHS_CREATE } },
  { method: 'POST', path: '/admin/cms/sessions/:id/adjust-lut-registry/lock', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_CREATE } },
  { method: 'GET', path: '/admin/cms/sessions/:id/adjust-lut-registry', auth: { type: 'cap', cap: CAPABILITIES.CMS_RECIPE_READ } },

  // CMS Proof Renders
  { method: 'POST', path: '/admin/cms/renders/proof', auth: { type: 'cap', cap: CAPABILITIES.CMS_PROOF_RENDER_CREATE } },
  { method: 'GET', path: '/admin/cms/softproof/lut', auth: { type: 'cap', cap: CAPABILITIES.CMS_RENDER_READ } },
  { method: 'POST', path: '/admin/cms/renders/:id/verify-fingerprint', auth: { type: 'cap', cap: CAPABILITIES.CMS_INCIDENT_CREATE } },
  { method: 'POST', path: '/admin/cms/sessions/:id/unquarantine', auth: { type: 'cap', cap: CAPABILITIES.CMS_INCIDENT_CREATE } },
  { method: 'POST', path: '/admin/cms/sessions/:id/unquarantine-override/request', auth: { type: 'cap', cap: CAPABILITIES.CMS_METRICS_ADMIN } },
  { method: 'POST', path: '/admin/cms/unquarantine-override/execute', auth: { type: 'cap', cap: CAPABILITIES.CMS_METRICS_ADMIN } },
  { method: 'GET', path: '/admin/cms/approvals', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'GET', path: '/admin/cms/approvals/pending-count', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'GET', path: '/admin/cms/approvals/:id', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'GET', path: '/admin/cms/sessions/:id/quarantine', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'GET', path: '/admin/cms/sessions/:id/parity', auth: { type: 'cap', cap: CAPABILITIES.CMS_ADMIN_READ } },
  { method: 'POST', path: '/admin/cms/approvals/:id/decide', auth: { type: 'cap', cap: CAPABILITIES.CMS_APPROVER } },
  { method: 'POST', path: '/admin/cms/approvals/decide-bulk', auth: { type: 'cap', cap: CAPABILITIES.CMS_APPROVER } },

  // CMS Notifications (cooldown audit + retry)
  { method: 'GET', path: '/admin/cms/notifications', auth: { type: 'cap', cap: CAPABILITIES.CMS_METRICS_ADMIN } },
  { method: 'POST', path: '/admin/cms/notifications/:id/retry', auth: { type: 'cap', cap: CAPABILITIES.CMS_METRICS_ADMIN } },

  // NOTE: printPricing.ts routes removed — file exists but is NOT registered in server.ts.

  // ── Chroma Master Artist ──────────────────────────────────
  { method: 'POST', path: '/chroma-artist/documents', auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_CREATE } },
  { method: 'GET', path: '/chroma-artist/documents', auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_READ } },
  { method: 'GET', path: '/chroma-artist/documents/:docId', auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_READ } },
  { method: 'PATCH', path: '/chroma-artist/documents/:docId', auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_UPDATE } },
  { method: 'POST', path: '/chroma-artist/documents/:docId/versions', auth: { type: 'cap', cap: CAPABILITIES.CMA_VERSIONS_CREATE } },
  { method: 'GET', path: '/chroma-artist/documents/:docId/versions', auth: { type: 'cap', cap: CAPABILITIES.CMA_VERSIONS_READ } },
  { method: 'POST', path: '/chroma-artist/exports', auth: { type: 'cap', cap: CAPABILITIES.CMA_EXPORT_CREATE } },
  { method: 'GET', path: '/chroma-artist/exports/:exportId', auth: { type: 'cap', cap: CAPABILITIES.CMA_EXPORT_READ } },
  // ── chroma-artist layer routes ────────────────────────────────────
  { method: 'GET',    path: '/chroma-artist/documents/:docId/layers',                       auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_READ } },
  { method: 'POST',   path: '/chroma-artist/documents/:docId/layers',                       auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_UPDATE } },
  { method: 'PATCH',  path: '/chroma-artist/documents/:docId/layers/:layerId',              auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_UPDATE } },
  { method: 'DELETE', path: '/chroma-artist/documents/:docId/layers/:layerId',              auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_UPDATE } },
  { method: 'GET',    path: '/chroma-artist/documents/:docId/layers/:layerId/pixels',       auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_READ } },
  { method: 'PUT',    path: '/chroma-artist/documents/:docId/layers/:layerId/pixels',       auth: { type: 'cap', cap: CAPABILITIES.CMA_DOCUMENTS_UPDATE } },

  // ═══════════════════════════════════════════════════════════════
  // PRICING (src/routes/pricing.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/pricing/papers', auth: { type: 'cap', cap: CAPABILITIES.PRICING_READ } },
  { method: 'GET', path: '/pricing/papers/:version', auth: { type: 'cap', cap: CAPABILITIES.PRICING_READ } },
  { method: 'GET', path: '/pricing/papers/active', auth: { type: 'cap', cap: CAPABILITIES.PRICING_READ } },
  { method: 'POST', path: '/pricing/calculate', auth: { type: 'cap', cap: CAPABILITIES.PRICING_CREATE } },
  { method: 'GET', path: '/pricing/constants', auth: { type: 'cap', cap: CAPABILITIES.PRICING_READ } },
  { method: 'POST', path: '/pricing/quotes/request', auth: { type: 'cap', cap: CAPABILITIES.PRICING_CREATE } },
  { method: 'GET', path: '/pricing/quotes/requests', auth: { type: 'cap', cap: CAPABILITIES.PRICING_READ } },
  {
    method: 'POST',
    path: '/pricing/quotes/generate',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_MARKETPLACE_PRICING_CREATE },
  },
  { method: 'GET', path: '/pricing/quotes/:id', auth: { type: 'cap', cap: CAPABILITIES.PRICING_READ } },

  // ═══════════════════════════════════════════════════════════════
  // SECONDARY MARKETPLACE (src/routes/secondaryMarketplace.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/ops/marketplace/orders', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_CREATE } },
  { method: 'GET', path: '/ops/marketplace/orders', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_READ } },
  {
    method: 'DELETE',
    path: '/ops/marketplace/orders/:order_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_DELETE },
  },
  {
    method: 'GET',
    path: '/ops/marketplace/orderbook/:listing_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_READ },
  },
  { method: 'GET', path: '/ops/marketplace/trades', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_READ } },
  {
    method: 'GET',
    path: '/ops/marketplace/price-history/:listing_id',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_READ },
  },
  { method: 'GET', path: '/ops/marketplace/statistics', auth: { type: 'cap', cap: CAPABILITIES.OPS_SECONDARY_MARKET_READ } },

  // ═══════════════════════════════════════════════════════════════
  // BLOCKCHAIN (additional routes from src/routes/blockchain.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/blockchain/events', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },
  { method: 'GET', path: '/blockchain/wallet/balance', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },
  { method: 'GET', path: '/blockchain/wallet/history', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },
  { method: 'GET', path: '/blockchain/wallet/alerts', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },
  { method: 'GET', path: '/blockchain/health/rpc', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },
  { method: 'GET', path: '/blockchain/health/events', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },
  { method: 'GET', path: '/blockchain/health/gas', auth: { type: 'cap', cap: CAPABILITIES.OPS_BLOCKCHAIN_READ } },

  // ═══════════════════════════════════════════════════════════════
  // CERTIFICATIONS (additional routes from src/routes/certification.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'POST',
    path: '/ops/certifications/:cert_id/revoke',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_REVOKE },
  },
  {
    method: 'GET',
    path: '/ops/certifications/:cert_id/blockchain-status',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ },
  },
  { method: 'GET', path: '/public/pdf-signing-keys', auth: { type: 'public' } },

  // ═══════════════════════════════════════════════════════════════
  // ML MODULES (additional routes from src/routes/mlModules.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/ml/weights', auth: { type: 'cap', cap: CAPABILITIES.ML_WEIGHTS_READ } },
  { method: 'POST', path: '/ml/retrain', auth: { type: 'cap', cap: CAPABILITIES.ML_RETRAIN_TRIGGER } },

  // ═══════════════════════════════════════════════════════════════
  // FRACTIONAL GOVERNANCE STATS (GET from fractionalOwnershipStats.ts)
  // ═══════════════════════════════════════════════════════════════
  {
    method: 'GET',
    path: '/ops/fractional-governance/proposals',
    auth: { type: 'cap', cap: CAPABILITIES.OPS_FRACTIONAL_READ },
  },

  // ═══════════════════════════════════════════════════════════════
  // DATA LAKE ANALYTICS (src/routes/dataLakeAnalytics.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/analytics/lake/user-growth', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/revenue', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/artworks', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/nfts', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/top-artists', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/top-buyers', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/stats', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },
  { method: 'GET', path: '/analytics/lake/writer-stats', auth: { type: 'cap', cap: CAPABILITIES.ANALYTICS_READ } },

  // ═══════════════════════════════════════════════════════════════
  // COMPANY-NAMESPACED ROUTE ALIASES
  // These are the same route files registered under company prefixes:
  //   /v1/arc/*    → ARC (Verification & Licensing)
  //   /v1/chroma/* → CHROMA (Digital Capture Studio)
  //   /v1/eagle/*  → EAGLE (Fulfillment & Production)
  // After v1 strip, paths resolve to /arc/*, /chroma/*, /eagle/*
  // ═══════════════════════════════════════════════════════════════

  // ── ARC / Certifications (certification.ts under /arc/certifications) ──
  { method: 'POST', path: '/arc/certifications/ops/certifications', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_CREATE } },
  { method: 'GET', path: '/arc/certifications/ops/certifications/:cert_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ } },
  { method: 'GET', path: '/arc/certifications/ops/certifications/master/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ } },
  { method: 'POST', path: '/arc/certifications/ops/certifications/:cert_id/physical', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_UPDATE } },
  { method: 'GET', path: '/arc/certifications/ops/certifications/:cert_id/pdf', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ } },
  { method: 'POST', path: '/arc/certifications/ops/certifications/:cert_id/revoke', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_REVOKE } },
  { method: 'GET', path: '/arc/certifications/ops/certifications/:cert_id/blockchain-status', auth: { type: 'cap', cap: CAPABILITIES.OPS_CERTIFICATIONS_READ } },
  { method: 'POST', path: '/arc/certifications/public/verify-certificate', auth: { type: 'public' } },
  { method: 'GET', path: '/arc/certifications/public/verify-certificate', auth: { type: 'public' } },
  { method: 'GET', path: '/arc/certifications/public/pdf-signing-keys', auth: { type: 'public' } },

  // ── ARC / Tokens (tokens.ts under /arc/tokens) ──
  { method: 'POST', path: '/arc/tokens/ops/tokens', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_CREATE } },
  { method: 'GET', path: '/arc/tokens/ops/tokens', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'POST', path: '/arc/tokens/ops/tokens/batch', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_CREATE } },
  { method: 'GET', path: '/arc/tokens/ops/tokens/:token_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'PATCH', path: '/arc/tokens/ops/tokens/:token_id/reserve', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_UPDATE } },
  { method: 'GET', path: '/arc/tokens/ops/tokens/:token_id/utility', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'GET', path: '/arc/tokens/ops/tokens/:token_id/pricing', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_READ } },
  { method: 'POST', path: '/arc/tokens/ops/tokens/:token_id/check-rewards', auth: { type: 'cap', cap: CAPABILITIES.OPS_TOKENS_UPDATE } },
  { method: 'GET', path: '/arc/tokens/ops/people/:person_id/rewards', auth: { type: 'cap', cap: CAPABILITIES.OPS_HOLDER_REWARDS_READ } },
  { method: 'GET', path: '/arc/tokens/marketplace/tokens/tier/:tier', auth: { type: 'public' } },

  // ── ARC / Enterprise Licensing (enterpriseLicensing.ts under /arc/licensing) ──
  { method: 'GET', path: '/arc/licensing/api/enterprise/license-types', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/license-types/:typeCode', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/licenses', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_CREATE } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/licenses', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/licenses/:agreementId', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/licenses/:agreementId/activate', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_UPDATE } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/licenses/:agreementId/terminate', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_UPDATE } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/clients', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_CREATE } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/clients', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_READ } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/clients/:clientId', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_READ } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/clients/:clientId/verify', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_CLIENT_CREATE } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/calculate-fee', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_LICENSE_READ } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/usage/track', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_USAGE_CREATE } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/usage/:agreementId/stats', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_USAGE_READ } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/subscription-plans', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_READ } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/subscriptions', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_CREATE } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/subscriptions/:subscriptionId/process-billing', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_UPDATE } },
  { method: 'POST', path: '/arc/licensing/api/enterprise/subscriptions/:subscriptionId/cancel', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_SUBSCRIPTION_UPDATE } },
  { method: 'GET', path: '/arc/licensing/api/enterprise/reports/revenue-summary', auth: { type: 'cap', cap: CAPABILITIES.ENTERPRISE_REPORTS_READ } },

  // ── CHROMA / Master Asset Upload (chromaMasterUpload.ts under /chroma/masters) ──
  { method: 'POST', path: '/chroma/masters/upload', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_CREATE } },

  // ── CHROMA / Master Assets (masterAssets.ts under /chroma/masters) ──
  { method: 'POST', path: '/chroma/masters/ops/master-assets', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_CREATE } },
  { method: 'GET', path: '/chroma/masters/ops/master-assets', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_READ } },
  { method: 'GET', path: '/chroma/masters/ops/master-assets/:master_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_READ } },
  { method: 'PATCH', path: '/chroma/masters/ops/master-assets/:master_id/certify', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_UPDATE } },
  { method: 'PATCH', path: '/chroma/masters/ops/master-assets/:master_id/activate', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_ADMIN } },
  { method: 'PATCH', path: '/chroma/masters/ops/master-assets/:master_id/distribute', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_ADMIN } },
  { method: 'PATCH', path: '/chroma/masters/ops/master-assets/:master_id/archive', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_ADMIN } },
  { method: 'GET', path: '/chroma/masters/ops/master-assets/:master_id/transitions', auth: { type: 'cap', cap: CAPABILITIES.OPS_MASTER_ASSETS_READ } },

  // ── CHROMA / Capture Sessions (capture.ts under /chroma/sessions) ──
  { method: 'POST', path: '/chroma/sessions/ops/capture/sessions', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_CREATE } },
  { method: 'GET', path: '/chroma/sessions/ops/capture/sessions', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_READ } },
  { method: 'GET', path: '/chroma/sessions/ops/capture/sessions/:id', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_READ } },
  { method: 'PATCH', path: '/chroma/sessions/ops/capture/sessions/:id/upload', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE } },
  { method: 'POST', path: '/chroma/sessions/ops/capture/sessions/:id/qc', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE } },
  { method: 'POST', path: '/chroma/sessions/ops/capture/sessions/:id/approve', auth: { type: 'cap', cap: CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE } },

  // ── EAGLE / Customer Portal (eagleCustomer.ts) ──
  { method: 'GET', path: '/eagle/customer/me', auth: { type: 'public' } },
  { method: 'POST', path: '/eagle/customer/me', auth: { type: 'public' } },
  { method: 'PATCH', path: '/eagle/customer/me', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/customer/me/:id', auth: { type: 'public' } },
  { method: 'POST', path: '/eagle/customer/assets/upload', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/customer/assets/:id/preview', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/customer/specs', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/customer/specs/:id', auth: { type: 'public' } },
  { method: 'POST', path: '/eagle/customer/specs', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/customer/orders', auth: { type: 'public' } },
  { method: 'POST', path: '/eagle/customer/orders', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/customer/orders/:id', auth: { type: 'public' } },
  { method: 'POST', path: '/eagle/customer/orders/:id/items', auth: { type: 'public' } },
  { method: 'DELETE', path: '/eagle/customer/orders/:orderId/items/:itemId', auth: { type: 'public' } },

  // ── EAGLE / Lab Queue (lab.ts under /eagle/queue) ──
  { method: 'GET', path: '/eagle/queue/lab/queue', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_READ } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/claim', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/start-printing', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/mark-printed', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/qc-pass', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/qc-fail', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/pack', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/create-shipment', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/mark-shipped', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/complete', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/mark-delivered', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/reprint', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/queue/:queue_id/fail', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'GET', path: '/eagle/queue/lab/fulfillment-queue', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_READ } },
  { method: 'POST', path: '/eagle/queue/lab/fulfillment-queue/:intent_id/issue', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },
  { method: 'POST', path: '/eagle/queue/lab/fulfillment-queue/:intent_id/cancel', auth: { type: 'cap', cap: CAPABILITIES.LAB_QUEUE_UPDATE } },

  // ── EAGLE / Print Fulfillment (printOrders.ts under /eagle/fulfillment) ──
  { method: 'POST', path: '/eagle/fulfillment/ops/print-orders', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_CREATE } },
  { method: 'GET', path: '/eagle/fulfillment/ops/print-orders', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ } },
  { method: 'POST', path: '/eagle/fulfillment/ops/print-orders/batch', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_CREATE } },
  { method: 'GET', path: '/eagle/fulfillment/ops/print-orders/:order_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ } },
  { method: 'POST', path: '/eagle/fulfillment/ops/print-orders/:order_id/assign-partner', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_UPDATE } },
  { method: 'POST', path: '/eagle/fulfillment/ops/print-orders/:order_id/issue-job', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_CREATE } },
  { method: 'POST', path: '/eagle/fulfillment/ops/print-orders/:order_id/transition', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_UPDATE } },
  { method: 'GET', path: '/eagle/fulfillment/ops/print-orders/:order_id/transitions', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ } },
  { method: 'GET', path: '/eagle/fulfillment/ops/print-orders/:order_id/history', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ } },
  { method: 'GET', path: '/eagle/fulfillment/ops/print-orders/:order_id/events', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_ORDERS_READ } },

  // ── EAGLE / Print Partners (printPartners.ts under /eagle/partners) ──
  { method: 'GET', path: '/eagle/partners/ops/print-partners', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_READ } },
  { method: 'POST', path: '/eagle/partners/ops/print-partners', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_CREATE } },
  { method: 'GET', path: '/eagle/partners/ops/print-partners/:partner_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_READ } },
  { method: 'PATCH', path: '/eagle/partners/ops/print-partners/:partner_id', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_UPDATE } },
  { method: 'POST', path: '/eagle/partners/ops/print-partners/:partner_id/capacity', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_UPDATE } },
  { method: 'GET', path: '/eagle/partners/ops/print-partners/:partner_id/capacity', auth: { type: 'cap', cap: CAPABILITIES.OPS_PRINT_PARTNERS_READ } },

  // ── EAGLE / Print Orchestrator (eaglePrint.ts under /eagle/print) ──
  // Presets + ICC (admin)
  { method: 'GET', path: '/eagle/print/presets', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/print/presets', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN } },
  { method: 'POST', path: '/eagle/print/icc-profiles', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN } },
  // Jobs CRUD
  { method: 'POST', path: '/eagle/print/jobs', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'GET', path: '/eagle/print/jobs', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'GET', path: '/eagle/print/jobs/:job_id', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  // Items
  { method: 'POST', path: '/eagle/print/jobs/:job_id/items', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  // Lifecycle
  { method: 'POST', path: '/eagle/print/jobs/:job_id/commit', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/print/jobs/:job_id/impose', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/print/jobs/:job_id/render', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/print/jobs/:job_id/submit', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/print/jobs/:job_id/cancel', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/print/jobs/:job_id/qc/pass', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/print/jobs/:job_id/qc/fail', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  // Preview + Events
  { method: 'GET', path: '/eagle/print/jobs/:job_id/preview.svg', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'GET', path: '/eagle/print/jobs/:job_id/events', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  // Agent
  { method: 'GET', path: '/eagle/print/agent/work', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/print/agent/work/:job_id/accept', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/print/agent/events', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },

  // ── EAGLE / EFOS Config + Immutable Job Packages (eagleConfig.ts under /eagle/config) ──
  { method: 'GET', path: '/eagle/config/printers/status', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'GET', path: '/eagle/config/printers/cups-queues', auth: { type: 'public' } },
  { method: 'GET', path: '/eagle/config/sites', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/config/sites/topology', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'GET', path: '/eagle/config/sites/:site_id/topology', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/config/pipeline/stages/start', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/stages/complete', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/stages/fail', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/package-pull', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/validate-lock', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/render-derivative', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/rip-spool', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/print-dispatch', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/telemetry-correlate', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/qc-gate', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/ship-closeout', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/exception-create', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/pipeline/workers/exception-resolve', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'GET', path: '/eagle/config/pipeline/:job_id/:job_version', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/config/dispatch/gate/evaluate', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/dispatch/select-target', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/dispatch/reservations/:reservation_id/release', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/dispatch/reservations/:reservation_id/consume', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/telemetry/events', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/telemetry/correlate', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/ship/closeout', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/hotfolders/intake', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'GET', path: '/eagle/config/preset-bundles', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/config/preset-bundles', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN } },
  { method: 'POST', path: '/eagle/config/media/catalog', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN } },
  { method: 'POST', path: '/eagle/config/media/aliases', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN } },
  { method: 'POST', path: '/eagle/config/media/resolve', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_AGENT } },
  { method: 'POST', path: '/eagle/config/job-packages/validate', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/config/job-packages/seal', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'GET', path: '/eagle/config/job-packages', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'GET', path: '/eagle/config/job-packages/:job_id/:job_version', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'GET', path: '/eagle/config/qc/records', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/config/qc/records', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'GET', path: '/eagle/config/exceptions', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/eagle/config/exceptions', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/eagle/config/exceptions/:exception_id/resolve', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },

  // ═══════════════════════════════════════════════════════════════
  // ARC TRUST GATE + DERIVATIVE FACTORY + RIGHTS LEDGER
  // ═══════════════════════════════════════════════════════════════

  // ── Trust Gate ──
  { method: 'POST', path: '/arc/assets/:asset_id/provenance/assign', auth: { type: 'cap', cap: CAPABILITIES.ARC_TRUST_GATE_ADMIN } },
  { method: 'GET', path: '/arc/assets/:asset_id/provenance', auth: { type: 'cap', cap: CAPABILITIES.ARC_TRUST_GATE_READ } },
  { method: 'POST', path: '/arc/chroma/capture-sessions', auth: { type: 'cap', cap: CAPABILITIES.ARC_TRUST_GATE_ADMIN } },
  { method: 'POST', path: '/arc/chroma/capture-sessions/:id/attach-master', auth: { type: 'cap', cap: CAPABILITIES.ARC_TRUST_GATE_ADMIN } },
  { method: 'POST', path: '/arc/artists/:artist_id/verify', auth: { type: 'cap', cap: CAPABILITIES.ARC_TRUST_GATE_ADMIN } },

  // ── Derivative Factory ──
  { method: 'POST', path: '/arc/recipes', auth: { type: 'cap', cap: CAPABILITIES.ARC_RECIPES_ADMIN } },
  { method: 'POST', path: '/arc/recipes/:recipe_id/approve', auth: { type: 'cap', cap: CAPABILITIES.ARC_RECIPES_ADMIN } },
  { method: 'POST', path: '/arc/derivatives/generate', auth: { type: 'cap', cap: CAPABILITIES.ARC_RECIPES_ADMIN } },
  { method: 'GET', path: '/arc/derivative-assets/:derivative_asset_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_RECIPES_READ } },

  // ── Rights Ledger Lite ──
  { method: 'POST', path: '/arc/rights/grants', auth: { type: 'cap', cap: CAPABILITIES.ARC_RIGHTS_ADMIN } },
  { method: 'GET', path: '/arc/rights/grants', auth: { type: 'cap', cap: CAPABILITIES.ARC_RIGHTS_READ } },

  // ── Asset Passport + Utility Schedule ──
  { method: 'GET', path: '/arc/assets/:asset_id/passport', auth: { type: 'cap', cap: CAPABILITIES.ARC_PASSPORT_READ } },
  { method: 'GET', path: '/arc/assets/:asset_id/passport/public', auth: { type: 'public' } },
  { method: 'GET', path: '/arc/assets/:asset_id/utility', auth: { type: 'public' } },
  { method: 'POST', path: '/arc/utility/schedules', auth: { type: 'cap', cap: CAPABILITIES.ARC_UTILITY_ADMIN } },
  { method: 'PATCH', path: '/arc/utility/schedules/:schedule_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_UTILITY_ADMIN } },
  { method: 'DELETE', path: '/arc/utility/schedules/:schedule_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_UTILITY_ADMIN } },

  // ── Licensing Deal Room ──
  { method: 'POST', path: '/arc/licensing/deals', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_ADMIN } },
  { method: 'GET', path: '/arc/licensing/deals', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_READ } },
  { method: 'GET', path: '/arc/licensing/deals/:deal_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_READ } },
  { method: 'GET', path: '/arc/licensing/deals/:deal_id/events', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_READ } },
  { method: 'PATCH', path: '/arc/licensing/deals/:deal_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_ADMIN } },
  { method: 'POST', path: '/arc/licensing/deals/:deal_id/assets', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_ADMIN } },
  { method: 'DELETE', path: '/arc/licensing/deals/:deal_id/assets/:asset_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_ADMIN } },
  { method: 'POST', path: '/arc/licensing/deals/:deal_id/terms', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_ADMIN } },
  { method: 'POST', path: '/arc/licensing/contacts', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_ADMIN } },
  { method: 'GET', path: '/arc/licensing/contacts', auth: { type: 'cap', cap: CAPABILITIES.ARC_LICENSING_READ } },

  // ── ARC Contracts ──
  { method: 'POST', path: '/arc/licensing/templates', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'GET', path: '/arc/licensing/templates', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/templates/:template_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'POST', path: '/arc/licensing/templates/:template_id/activate', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'POST', path: '/arc/licensing/templates/:template_id/deactivate', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'GET', path: '/arc/licensing/metrics', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/deals/:deal_id/contract-snapshot', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'POST', path: '/arc/licensing/deals/:deal_id/documents/generate', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'POST', path: '/arc/licensing/deals/:deal_id/documents/upload', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'GET', path: '/arc/licensing/deals/:deal_id/documents', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/documents/:doc_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/documents/:doc_id/timeline', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/documents/:doc_id/download', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'POST', path: '/arc/licensing/documents/:doc_id/signed-url', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/public/licensing/documents/:doc_id', auth: { type: 'public' } },
  { method: 'PATCH', path: '/arc/licensing/documents/:doc_id/status', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'POST', path: '/arc/licensing/documents/:doc_id/void', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'GET', path: '/arc/licensing/deals/:deal_id/approvals', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/approvals', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'POST', path: '/arc/licensing/deals/:deal_id/approvals', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'PATCH', path: '/arc/licensing/approvals/:approval_id', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },

  // ── ARC Signatures (E-Sign + Reducer) ──
  { method: 'POST', path: '/arc/licensing/deals/:deal_id/signatures/send', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'GET', path: '/arc/licensing/deals/:deal_id/signatures', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'GET', path: '/arc/licensing/signatures/:envelope_id/webhook-events', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_READ } },
  { method: 'POST', path: '/arc/licensing/signatures/:envelope_id/replay', auth: { type: 'cap', cap: CAPABILITIES.ARC_CONTRACTS_ADMIN } },
  { method: 'POST', path: '/arc/licensing/signatures/webhook', auth: { type: 'public' } },

  // ═══════════════════════════════════════════════════════════════
  // BILLING — Customer (src/routes/billing.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'GET', path: '/billing/invoices', auth: { type: 'cap', cap: CAPABILITIES.BILLING_INVOICES_READ } },
  { method: 'GET', path: '/billing/invoices/:invoice_id', auth: { type: 'cap', cap: CAPABILITIES.BILLING_INVOICES_READ } },
  { method: 'POST', path: '/billing/invoices/:invoice_id/pay', auth: { type: 'cap', cap: CAPABILITIES.BILLING_INVOICES_PAY } },
  { method: 'GET', path: '/billing/invoices/:invoice_id/receipt', auth: { type: 'cap', cap: CAPABILITIES.BILLING_INVOICES_READ } },

  // ═══════════════════════════════════════════════════════════════
  // BILLING — Admin (src/routes/adminBilling.ts)
  // ═══════════════════════════════════════════════════════════════
  { method: 'POST', path: '/admin/invoices', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/invoices', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_READ } },
  { method: 'GET', path: '/admin/invoices/:invoice_id', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_READ } },
  { method: 'POST', path: '/admin/invoices/:invoice_id/issue', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_ISSUE } },
  { method: 'POST', path: '/admin/invoices/:invoice_id/void', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_VOID } },
  { method: 'GET', path: '/admin/invoices/:invoice_id/emails', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_READ } },
  { method: 'POST', path: '/admin/invoices/:invoice_id/email/resend', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_RESEND } },
  { method: 'GET', path: '/admin/billing/exceptions', auth: { type: 'cap', cap: CAPABILITIES.BILLING_EXCEPTIONS_READ } },
  { method: 'POST', path: '/admin/billing/exceptions/:exception_id/resolve', auth: { type: 'cap', cap: CAPABILITIES.BILLING_EXCEPTIONS_RESOLVE } },
  { method: 'GET', path: '/admin/eagle/integrity-findings', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_READ } },
  { method: 'POST', path: '/admin/eagle/integrity-findings/:finding_id/resolve', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/admin/eagle/integrity-sweep/run', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },
  { method: 'POST', path: '/admin/eagle/pipeline-conductor/run', auth: { type: 'cap', cap: CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE } },

  // ── Estimates (admin) ──
  { method: 'POST', path: '/admin/estimates', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/estimates', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_READ } },
  { method: 'GET', path: '/admin/estimates/:estimate_id', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/estimates/:estimate_id', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_CREATE } },
  { method: 'POST', path: '/admin/estimates/:estimate_id/send', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_SEND } },
  { method: 'POST', path: '/admin/estimates/:estimate_id/accept', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_SEND } },
  { method: 'POST', path: '/admin/estimates/:estimate_id/decline', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_SEND } },
  { method: 'POST', path: '/admin/estimates/:estimate_id/convert', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_CONVERT } },

  // ── Credit Notes (admin) ──
  { method: 'POST', path: '/admin/credit-notes', auth: { type: 'cap', cap: CAPABILITIES.CREDIT_NOTE_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/credit-notes', auth: { type: 'cap', cap: CAPABILITIES.CREDIT_NOTE_ADMIN_READ } },
  { method: 'GET', path: '/admin/credit-notes/:credit_note_id', auth: { type: 'cap', cap: CAPABILITIES.CREDIT_NOTE_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/credit-notes/:credit_note_id', auth: { type: 'cap', cap: CAPABILITIES.CREDIT_NOTE_ADMIN_UPDATE } },
  { method: 'POST', path: '/admin/credit-notes/:credit_note_id/issue', auth: { type: 'cap', cap: CAPABILITIES.CREDIT_NOTE_ADMIN_ISSUE } },
  { method: 'POST', path: '/admin/credit-notes/:credit_note_id/void', auth: { type: 'cap', cap: CAPABILITIES.CREDIT_NOTE_ADMIN_VOID } },

  // ── Vendors (admin) ──
  { method: 'POST', path: '/admin/vendors', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/vendors', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_ADMIN_READ } },
  { method: 'GET', path: '/admin/vendors/:vendor_id', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/vendors/:vendor_id', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_ADMIN_UPDATE } },
  { method: 'DELETE', path: '/admin/vendors/:vendor_id', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_ADMIN_UPDATE } },

  // ── Products & Services (admin) ──
  { method: 'POST', path: '/admin/products', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/products', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_READ } },
  { method: 'GET', path: '/admin/products/inventory/summary', auth: { type: 'cap', cap: CAPABILITIES.INVENTORY_ADMIN_READ } },
  { method: 'GET', path: '/admin/products/inventory/low-stock', auth: { type: 'cap', cap: CAPABILITIES.INVENTORY_ADMIN_READ } },
  { method: 'GET', path: '/admin/products/:product_id', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/products/:product_id', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_UPDATE } },
  { method: 'DELETE', path: '/admin/products/:product_id', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_DELETE } },
  { method: 'GET', path: '/admin/products/:product_id/transactions', auth: { type: 'cap', cap: CAPABILITIES.INVENTORY_ADMIN_READ } },
  { method: 'POST', path: '/admin/products/:product_id/adjust', auth: { type: 'cap', cap: CAPABILITIES.INVENTORY_ADMIN_ADJUST } },
  { method: 'POST', path: '/admin/products/:product_id/attachments', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_UPDATE } },
  { method: 'GET', path: '/admin/products/:product_id/attachments', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_READ } },
  { method: 'DELETE', path: '/admin/products/:product_id/attachments/:attachment_id', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_UPDATE } },

  // ── Product Categories (admin) ──
  { method: 'POST', path: '/admin/product-categories', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_CATEGORY_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/product-categories', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_CATEGORY_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/product-categories/:category_id', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_CATEGORY_ADMIN_UPDATE } },
  { method: 'DELETE', path: '/admin/product-categories/:category_id', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_CATEGORY_ADMIN_UPDATE } },

  // ── Purchase Orders (admin) ──
  { method: 'POST', path: '/admin/purchase-orders', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/purchase-orders', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_READ } },
  { method: 'GET', path: '/admin/purchase-orders/:po_id', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/purchase-orders/:po_id', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_UPDATE } },
  { method: 'POST', path: '/admin/purchase-orders/:po_id/send', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_SEND } },
  { method: 'POST', path: '/admin/purchase-orders/:po_id/receive', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_RECEIVE } },
  { method: 'DELETE', path: '/admin/purchase-orders/:po_id', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_UPDATE } },

  // ── Customers (admin) ──
  { method: 'POST', path: '/admin/customers', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/customers', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_READ } },
  { method: 'GET', path: '/admin/customers/:account_id', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/customers/:account_id', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_UPDATE } },
  { method: 'POST', path: '/admin/customers/:account_id/notes', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_NOTES_CREATE } },
  { method: 'GET', path: '/admin/customers/:account_id/notes', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_NOTES_READ } },
  { method: 'GET', path: '/admin/customers/:account_id/activity', auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_READ } },

  // ── Tax Rates (admin) ──
  { method: 'POST', path: '/admin/tax-rates', auth: { type: 'cap', cap: CAPABILITIES.TAX_RATE_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/tax-rates', auth: { type: 'cap', cap: CAPABILITIES.TAX_RATE_ADMIN_READ } },
  { method: 'GET', path: '/admin/tax-rates/:tax_rate_id', auth: { type: 'cap', cap: CAPABILITIES.TAX_RATE_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/tax-rates/:tax_rate_id', auth: { type: 'cap', cap: CAPABILITIES.TAX_RATE_ADMIN_UPDATE } },
  { method: 'DELETE', path: '/admin/tax-rates/:tax_rate_id', auth: { type: 'cap', cap: CAPABILITIES.TAX_RATE_ADMIN_UPDATE } },

  // ── Recurring Invoices (admin) ──
  { method: 'POST', path: '/admin/recurring', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_CREATE } },
  { method: 'GET', path: '/admin/recurring', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_READ } },
  { method: 'GET', path: '/admin/recurring/:schedule_id', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_READ } },
  { method: 'PATCH', path: '/admin/recurring/:schedule_id', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_UPDATE } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/activate', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_ACTIVATE } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/pause', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_ACTIVATE } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/resume', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_ACTIVATE } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/cancel', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_CANCEL } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/generate', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_GENERATE } },
  { method: 'GET', path: '/admin/recurring/:schedule_id/history', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_READ } },

  // ── Expense Management (Phase 3) ──────────────────────────────────────────
  { method: 'POST',   path: '/admin/expenses',                            auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_CREATE } },
  { method: 'GET',    path: '/admin/expenses',                            auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_READ } },
  { method: 'GET',    path: '/admin/expenses/summary',                    auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_READ } },
  { method: 'GET',    path: '/admin/expenses/:expense_id',                auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_READ } },
  { method: 'PATCH',  path: '/admin/expenses/:expense_id',                auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_UPDATE } },
  { method: 'POST',   path: '/admin/expenses/:expense_id/submit',         auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_UPDATE } },
  { method: 'POST',   path: '/admin/expenses/:expense_id/approve',        auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_APPROVE } },
  { method: 'POST',   path: '/admin/expenses/:expense_id/reject',         auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_APPROVE } },
  { method: 'POST',   path: '/admin/expenses/:expense_id/pay',            auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_PAY } },
  { method: 'DELETE', path: '/admin/expenses/:expense_id',                auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_UPDATE } },
  { method: 'POST',   path: '/admin/expense-categories',                  auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_CATEGORY_ADMIN } },
  { method: 'GET',    path: '/admin/expense-categories',                  auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_READ } },
  { method: 'PATCH',  path: '/admin/expense-categories/:category_id',     auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_CATEGORY_ADMIN } },
  { method: 'DELETE', path: '/admin/expense-categories/:category_id',     auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_CATEGORY_ADMIN } },

  // ── Financial Reports (Phase 3) ────────────────────────────────────────────
  { method: 'GET', path: '/admin/reports/profit-loss',   auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET', path: '/admin/reports/ar-aging',      auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET', path: '/admin/reports/revenue',       auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET', path: '/admin/reports/expenses',      auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET', path: '/admin/reports/cash-flow',     auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET', path: '/admin/reports/tax-liability', auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },

  // ── Batch 1: Ops Admin Enhancements ─────────────────────────────────────────
  { method: 'POST', path: '/ops/users/:id/suspend',    auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_USERS_SUSPEND } },
  { method: 'POST', path: '/ops/users/:id/reactivate', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_USERS_SUSPEND } },
  { method: 'GET',    path: '/ops/settings',              auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_SETTINGS_READ } },
  { method: 'PATCH',  path: '/ops/settings',              auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_SETTINGS_WRITE } },
  { method: 'GET',    path: '/ops/notifications',         auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_NOTIFICATIONS_READ } },
  { method: 'POST',   path: '/ops/notifications',         auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_NOTIFICATIONS_WRITE } },
  { method: 'POST',   path: '/ops/notifications/:id/read', auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_NOTIFICATIONS_READ } },
  { method: 'GET',  path: '/admin/reports/customer-acquisition',  auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET',  path: '/admin/reports/customer-ltv',          auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET',  path: '/admin/reports/product-profitability', auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'GET',  path: '/admin/reports/vendor-aging',          auth: { type: 'cap', cap: CAPABILITIES.REPORTS_FINANCIAL_READ } },
  { method: 'POST', path: '/admin/reports/schedules',    auth: { type: 'cap', cap: CAPABILITIES.REPORTS_SCHEDULE_CREATE } },
  { method: 'GET',  path: '/admin/reports/schedules',    auth: { type: 'cap', cap: CAPABILITIES.REPORTS_SCHEDULE_READ } },
  { method: 'DELETE', path: '/admin/reports/schedules/:schedule_id', auth: { type: 'cap', cap: CAPABILITIES.REPORTS_SCHEDULE_CREATE } },

  // ── Batch 2: Billing Enhancements ──────────────────────────────────────────
  { method: 'POST', path: '/admin/invoices/:invoice_id/duplicate',  auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_DUPLICATE } },
  { method: 'POST', path: '/admin/invoices/:invoice_id/reminder',   auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_REMINDER } },
  { method: 'POST', path: '/admin/invoices/:invoice_id/late-fee',   auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_LATE_FEE } },
  { method: 'DELETE', path: '/admin/invoices/:invoice_id/late-fee/:late_fee_id', auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_LATE_FEE } },
  { method: 'GET',  path: '/admin/billing/reconciliation',          auth: { type: 'cap', cap: CAPABILITIES.BILLING_RECON_READ } },
  { method: 'POST', path: '/admin/billing/reconciliation',          auth: { type: 'cap', cap: CAPABILITIES.BILLING_RECON_CREATE } },
  { method: 'PATCH', path: '/admin/billing/reconciliation/:reconciliation_id', auth: { type: 'cap', cap: CAPABILITIES.BILLING_RECON_UPDATE } },
  { method: 'GET',  path: '/admin/billing/dunning',                 auth: { type: 'cap', cap: CAPABILITIES.BILLING_DUNNING_READ } },
  { method: 'POST', path: '/admin/billing/dunning/:dunning_id/escalate', auth: { type: 'cap', cap: CAPABILITIES.BILLING_DUNNING_ESCALATE } },
  { method: 'POST', path: '/admin/billing/dunning/:dunning_id/cancel',   auth: { type: 'cap', cap: CAPABILITIES.BILLING_DUNNING_CANCEL } },
  { method: 'POST', path: '/admin/invoices/batch-generate',         auth: { type: 'cap', cap: CAPABILITIES.BILLING_ADMIN_BATCH } },
  { method: 'POST', path: '/admin/expenses/batch-approve',          auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_BATCH } },
  { method: 'POST', path: '/admin/expenses/batch-reject',           auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_ADMIN_BATCH } },
  { method: 'GET',  path: '/admin/expenses/budget-check',           auth: { type: 'cap', cap: CAPABILITIES.EXPENSE_BUDGET_READ } },

  // ── Batch 3: Customer & Vendor Enhancements ───────────────────────────────
  { method: 'GET',  path: '/admin/customers/:account_id/health',    auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_HEALTH_READ } },
  { method: 'POST', path: '/admin/customers/:account_id/health',    auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_HEALTH_COMPUTE } },
  { method: 'POST', path: '/admin/customers/merge',                 auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_MERGE } },
  { method: 'POST', path: '/admin/customers/:account_id/archive',   auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_ARCHIVE } },
  { method: 'POST', path: '/admin/customers/:account_id/restore',   auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_ARCHIVE } },
  { method: 'POST', path: '/admin/customers/bulk-update',           auth: { type: 'cap', cap: CAPABILITIES.CUSTOMER_ADMIN_BULK } },
  { method: 'GET',  path: '/admin/vendors/:vendor_id/contacts',     auth: { type: 'cap', cap: CAPABILITIES.VENDOR_CONTACTS_READ } },
  { method: 'POST', path: '/admin/vendors/:vendor_id/contacts',     auth: { type: 'cap', cap: CAPABILITIES.VENDOR_CONTACTS_CREATE } },
  { method: 'GET',  path: '/admin/vendors/:vendor_id/performance',  auth: { type: 'cap', cap: CAPABILITIES.VENDOR_PERFORMANCE_READ } },
  { method: 'POST', path: '/admin/vendors/:vendor_id/performance',  auth: { type: 'cap', cap: CAPABILITIES.VENDOR_PERFORMANCE_CREATE } },
  { method: 'GET',  path: '/admin/vendors/:vendor_id/compliance',   auth: { type: 'cap', cap: CAPABILITIES.VENDOR_COMPLIANCE_READ } },
  { method: 'POST', path: '/admin/vendors/:vendor_id/compliance',   auth: { type: 'cap', cap: CAPABILITIES.VENDOR_COMPLIANCE_CREATE } },
  { method: 'PATCH', path: '/admin/vendors/:vendor_id/compliance/:compliance_id', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_COMPLIANCE_UPDATE } },
  { method: 'GET',  path: '/admin/vendors/:vendor_id/payment-history', auth: { type: 'cap', cap: CAPABILITIES.VENDOR_ADMIN_READ } },

  // ── Batch 4: Product & PO Enhancements ─────────────────────────────────────
  { method: 'POST', path: '/admin/products/bulk-import',             auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_IMPORT } },
  { method: 'GET',  path: '/admin/products/bulk-export',             auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_EXPORT } },
  { method: 'POST', path: '/admin/products/:product_id/lifecycle',   auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_LIFECYCLE } },
  { method: 'GET',  path: '/admin/products/:product_id/margin',      auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_COST_READ } },
  { method: 'GET',  path: '/admin/products/:product_id/cost-history', auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_COST_READ } },
  { method: 'GET',  path: '/admin/products/sku-check/:sku',          auth: { type: 'cap', cap: CAPABILITIES.PRODUCT_ADMIN_READ } },
  { method: 'POST', path: '/admin/purchase-orders/:po_id/receive-partial', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_RECEIVE } },
  { method: 'GET',  path: '/admin/purchase-orders/:po_id/receipts',   auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_READ } },
  { method: 'GET',  path: '/admin/purchase-orders/:po_id/backorders', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_READ } },
  { method: 'GET',  path: '/admin/purchase-orders/:po_id/three-way-match', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_MATCH } },
  { method: 'POST', path: '/admin/purchase-orders/:po_id/three-way-match', auth: { type: 'cap', cap: CAPABILITIES.PURCHASE_ORDER_ADMIN_MATCH } },

  // ── Batch 5: Estimate & Recurring Enhancements ────────────────────────────
  { method: 'GET',  path: '/admin/estimates/:estimate_id/versions',  auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_READ } },
  { method: 'GET',  path: '/admin/estimates/analytics',              auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ANALYTICS_READ } },
  { method: 'POST', path: '/admin/estimates/:estimate_id/followups', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_FOLLOWUP } },
  { method: 'GET',  path: '/admin/estimates/:estimate_id/followups', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_FOLLOWUP } },
  { method: 'PATCH', path: '/admin/estimates/:estimate_id/followups/:followup_id', auth: { type: 'cap', cap: CAPABILITIES.ESTIMATE_ADMIN_FOLLOWUP } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/prorate',   auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_PRORATE } },
  { method: 'PATCH', path: '/admin/recurring/:schedule_id/plan-change', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_ADMIN_PRORATE } },
  { method: 'GET',  path: '/admin/recurring/:schedule_id/failures',  auth: { type: 'cap', cap: CAPABILITIES.RECURRING_FAILURES_READ } },
  { method: 'POST', path: '/admin/recurring/:schedule_id/failures/:failure_id/retry', auth: { type: 'cap', cap: CAPABILITIES.RECURRING_FAILURES_RETRY } },

  // ── Batch 6: ETL & Derivative Governance Enhancements ─────────────────────
  { method: 'POST', path: '/admin/etl/jobs/bulk-replay',             auth: { type: 'cap', cap: CAPABILITIES.ETL_ADMIN_BULK } },
  { method: 'GET',  path: '/admin/etl/performance',                  auth: { type: 'cap', cap: CAPABILITIES.ETL_PERFORMANCE_READ } },
  { method: 'POST', path: '/admin/derivatives/dlq/bulk-retry',      auth: { type: 'cap', cap: CAPABILITIES.DERIVATIVE_DLQ_BULK } },
  { method: 'POST', path: '/admin/derivatives/dlq/bulk-skip',       auth: { type: 'cap', cap: CAPABILITIES.DERIVATIVE_DLQ_BULK } },
  { method: 'GET',  path: '/admin/derivatives/config/history',      auth: { type: 'cap', cap: CAPABILITIES.DERIVATIVE_CONFIG_HISTORY_READ } },

  // ── Batch 7: Cross-Cutting (Invites, Roles, Maintenance, Credit Limits) ──
  { method: 'POST', path: '/ops/users/invite',                      auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_USERS_INVITE } },
  { method: 'GET',  path: '/ops/users/:id/roles',                   auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_USERS_ROLES } },
  { method: 'PATCH', path: '/ops/users/:id/roles',                  auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_USERS_ROLES } },
  { method: 'POST', path: '/ops/maintenance/enable',                auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_MAINTENANCE } },
  { method: 'POST', path: '/ops/maintenance/disable',               auth: { type: 'cap', cap: CAPABILITIES.OPS_ADMIN_MAINTENANCE } },
  { method: 'GET',  path: '/admin/billing/credit-limits',           auth: { type: 'cap', cap: CAPABILITIES.BILLING_CREDIT_LIMIT_READ } },
  { method: 'POST', path: '/admin/billing/credit-limits',           auth: { type: 'cap', cap: CAPABILITIES.BILLING_CREDIT_LIMIT_CREATE } },
  { method: 'PATCH', path: '/admin/billing/credit-limits/:credit_limit_id', auth: { type: 'cap', cap: CAPABILITIES.BILLING_CREDIT_LIMIT_UPDATE } },

  // ── EFOS RIP ChannelSets ──────────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/rip/channelsets',                          auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHANNELSET_READ } },
  { method: 'POST', path: '/efos/rip/channelsets',                          auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHANNELSET_ADMIN } },
  { method: 'GET',  path: '/efos/rip/channelsets/:id',                      auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHANNELSET_READ } },
  { method: 'POST', path: '/efos/rip/channelsets/:id/approve',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHANNELSET_APPROVE } },
  { method: 'POST', path: '/efos/rip/channelsets/:id/archive',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHANNELSET_ADMIN } },

  // ── EFOS Color Pipeline Configs (CPC) ────────────────────────────────────────
  { method: 'GET',  path: '/efos/color/pipelines',                          auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_READ } },
  { method: 'POST', path: '/efos/color/pipelines',                          auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },
  { method: 'GET',  path: '/efos/color/pipelines/:id',                      auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_READ } },
  { method: 'POST', path: '/efos/color/pipelines/:id/approve',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_APPROVE } },
  { method: 'POST', path: '/efos/color/pipelines/:id/archive',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },
  { method: 'POST', path: '/efos/color/pipelines/:id/jobs',                 auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_CREATE } },

  // ── EFOS Color Policies ────────────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/color/policies',                           auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_READ } },
  { method: 'GET',  path: '/efos/color/policies/:policy_id',                auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_READ } },
  { method: 'POST', path: '/efos/color/policies',                           auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },
  { method: 'PUT',  path: '/efos/color/policies/:policy_id',                auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },
  { method: 'POST', path: '/efos/color/policies/:policy_id/activate',       auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },
  { method: 'POST', path: '/efos/color/policies/:policy_id/retire',         auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },

  // ── EFOS ICC Profile Registry ──────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/color/icc/profiles',                       auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_READ } },
  { method: 'GET',  path: '/efos/color/icc/profiles/:profile_id',           auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_READ } },
  { method: 'POST', path: '/efos/color/icc/profiles',                       auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_ADMIN } },
  { method: 'POST', path: '/efos/color/icc/profiles/:profile_id/approve',   auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_PROFILE_APPROVE } },
  { method: 'POST', path: '/efos/color/icc/profiles/:profile_id/disable',   auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_ADMIN } },

  // ── EFOS ICC Bundles ───────────────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/color/icc/bundles',                        auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_READ } },
  { method: 'GET',  path: '/efos/color/icc/bundles/:bundle_id',             auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_READ } },
  { method: 'POST', path: '/efos/color/icc/bundles',                        auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_ADMIN } },
  { method: 'POST', path: '/efos/color/icc/bundles/:bundle_id/sign',        auth: { type: 'cap', cap: CAPABILITIES.EFOS_ICC_REGISTRY_ADMIN } },

  // ── EFOS Color Transform Specs ─────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/color/transform-specs',                    auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_READ } },
  { method: 'GET',  path: '/efos/color/transform-specs/:spec_id',           auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_READ } },
  { method: 'POST', path: '/efos/color/transform-specs',                    auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },
  { method: 'POST', path: '/efos/color/transform-specs/:spec_id/archive',   auth: { type: 'cap', cap: CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN } },

  // ── EFOS Printers + Media registries ─────────────────────────────────────────
  { method: 'GET',  path: '/efos/printers',                                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_READ } },
  { method: 'POST', path: '/efos/printers',                                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_ADMIN } },
  { method: 'GET',  path: '/efos/media',                                     auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_READ } },
  { method: 'POST', path: '/efos/media',                                     auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_ADMIN } },

  // ── EFOS Calibration States ───────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/calibrations',                              auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_READ } },
  { method: 'POST', path: '/efos/calibrations',                              auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_ADMIN } },
  { method: 'GET',  path: '/efos/calibrations/:id',                          auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_READ } },
  { method: 'POST', path: '/efos/calibrations/:id/approve',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_APPROVE } },
  { method: 'POST', path: '/efos/calibrations/:id/archive',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_ADMIN } },
  { method: 'POST', path: '/efos/calibrations/:id/artifacts',                auth: { type: 'cap', cap: CAPABILITIES.EFOS_CALIBRATION_ADMIN } },

  // ── EFOS RIP Engine ───────────────────────────────────────────────────────────
  { method: 'POST', path: '/efos/rip/upload',                          auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_CREATE } },
  { method: 'POST', path: '/efos/rip/jobs',                            auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_CREATE } },
  { method: 'GET',  path: '/efos/rip/jobs',                            auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id',                    auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/events',             auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/artifacts',          auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'POST', path: '/efos/rip/jobs/:job_id/claim',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  { method: 'POST', path: '/efos/rip/jobs/:job_id/process',            auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  { method: 'POST', path: '/efos/rip/jobs/:job_id/cancel',             auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  { method: 'POST', path: '/efos/rip/jobs/:job_id/incidents/sla-ready-unanchored', auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  { method: 'GET',  path: '/efos/rip/queue/stats',                     auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'POST', path: '/efos/rip/transport-profiles',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_TRANSPORT_ADMIN } },
  { method: 'GET',  path: '/efos/rip/transport-profiles',              auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/transport-profiles/:id',          auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'POST', path: '/efos/rip/transport-profiles/:id/activate', auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_TRANSPORT_ADMIN } },
  { method: 'POST', path: '/efos/rip/transport-profiles/:id/deprecate',auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_TRANSPORT_ADMIN } },
  { method: 'POST', path: '/efos/rip/transport-profiles/:id/preflight',auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  // Stage 2 additions
  { method: 'GET',  path: '/efos/rip/worker/status',                                    auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/manifest',                            auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/print-manifest',                      auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/print-manifest/verify',               auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/attestation',                         auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'POST', path: '/efos/rip/jobs/:job_id/attestation/anchor',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  { method: 'POST', path: '/efos/rip/jobs/:job_id/attestation/rotate',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },
  { method: 'GET',  path: '/efos/rip/jobs/:job_id/attestation/verify',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'POST', path: '/efos/rip/transport-profiles/:id/preflight-manifest',         auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_OPERATE } },

  // ── EFOS Chain/Network Registry ─────────────────────────────────────────────
  { method: 'GET',    path: '/efos/chain-networks',                                        auth: { type: 'cap', cap: CAPABILITIES.EFOS_RIP_JOBS_READ } },
  { method: 'GET',    path: '/admin/efos/chain-networks',                                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHAIN_REGISTRY_ADMIN } },
  { method: 'POST',   path: '/admin/efos/chain-networks',                                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHAIN_REGISTRY_ADMIN } },
  { method: 'PATCH',  path: '/admin/efos/chain-networks/:chain/:network',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHAIN_REGISTRY_ADMIN } },
  { method: 'DELETE', path: '/admin/efos/chain-networks/:chain/:network',                  auth: { type: 'cap', cap: CAPABILITIES.EFOS_CHAIN_REGISTRY_ADMIN } },

  // ── EFOS Derivative Resize ────────────────────────────────────────────────────
  { method: 'POST', path: '/efos/derivatives/resize/plan',                                 auth: { type: 'cap', cap: CAPABILITIES.EFOS_DERIVATIVE_RESIZE_PLAN } },
  { method: 'POST', path: '/efos/derivatives/resize/render',                               auth: { type: 'cap', cap: CAPABILITIES.EFOS_DERIVATIVE_RESIZE_RENDER } },
  { method: 'GET',  path: '/efos/derivatives/resize/jobs/:job_id/verify',                   auth: { type: 'cap', cap: CAPABILITIES.EFOS_DERIVATIVE_RESIZE_VERIFY } },
  { method: 'GET',  path: '/efos/derivatives/resize/jobs/:job_id/proof/:tile_index',        auth: { type: 'cap', cap: CAPABILITIES.EFOS_DERIVATIVE_RESIZE_VERIFY } },

  // ── EFOS Derivative Manifest ───────────────────────────────────────────────────
  { method: 'GET',  path: '/efos/derivatives/:job_id/manifest',                            auth: { type: 'cap', cap: CAPABILITIES.EFOS_DERIVATIVE_MANIFEST_READ } },

  // ── Hub Community (forum, workspaces, reputation) ──────────────────────────
  { method: 'GET', path: '/hub/feed', auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
  { method: 'GET', path: '/hub/feed/stream', auth: { type: 'cap', cap: CAPABILITIES.HUB_FEED_READ } },
  { method: 'GET', path: '/hub/atlas', auth: { type: 'cap', cap: CAPABILITIES.HUB_ATLAS_READ } },

  // ── Enterprise Fleet Dispatch ──
  { method: 'POST', path: '/ef/dispatch',         auth: { type: 'cap', cap: CAPABILITIES.EF_DISPATCH_WRITE } },
  { method: 'GET',  path: '/ef/dispatch/:job_id', auth: { type: 'cap', cap: CAPABILITIES.EF_DISPATCH_READ } },
  { method: 'GET',  path: '/ef/sidecar/health',   auth: { type: 'cap', cap: CAPABILITIES.EF_SIDECAR_HEALTH } },
  { method: 'POST', path: '/hub/workspaces',                           auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET',  path: '/hub/workspaces',                           auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET',  path: '/hub/workspaces/:id',                      auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'POST', path: '/hub/workspaces/:id/members',              auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'DELETE', path: '/hub/workspaces/:id/members/:personId',  auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'POST', path: '/hub/workspaces/:id/assets',               auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'PATCH', path: '/hub/workspaces/:id/assets/:masterId',    auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET',  path: '/hub/forum/threads',                       auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'POST', path: '/hub/forum/threads',                       auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET',  path: '/hub/forum/threads/:id',                   auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'POST', path: '/hub/forum/threads/:id/replies',           auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'POST', path: '/hub/forum/votes',                         auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'PATCH', path: '/hub/forum/threads/:id/accept',           auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'PATCH', path: '/hub/forum/threads/:id/moderate',         auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET',  path: '/hub/reputation/leaderboard',              auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
  { method: 'GET',  path: '/hub/reputation/:personId',                auth: { type: 'cap', cap: CAPABILITIES.ADMIN_DASHBOARD_READ } },
];

export const ROUTE_MAP: RouteEntry[] = _routes;
