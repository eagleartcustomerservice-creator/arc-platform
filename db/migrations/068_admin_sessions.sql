-- ================================================================================
-- Migration: Admin Sessions
-- Version: 068
-- Description: Session tracking for admin users with timeout and concurrency limits
-- ================================================================================

-- Admin Sessions Table
-- Tracks active admin sessions with timeout and concurrency control
CREATE TABLE IF NOT EXISTS admin_sessions (
  -- Primary identifier
  session_id TEXT PRIMARY KEY,                  -- Session ID (from JWT jti claim)

  -- User information
  person_id TEXT NOT NULL,                      -- Admin user person ID
  email TEXT,                                   -- User email for quick reference

  -- Session metadata
  created_at TEXT NOT NULL DEFAULT (datetime('now')),  -- When session was created
  last_activity_at TEXT NOT NULL DEFAULT (datetime('now')),  -- Last request timestamp
  expires_at TEXT NOT NULL,                     -- When session expires (absolute)
  idle_timeout_minutes INTEGER NOT NULL DEFAULT 30,     -- Idle timeout in minutes

  -- Client information
  ip_address TEXT,                              -- IP address of the client
  user_agent TEXT,                              -- Browser/client user agent
  device_fingerprint TEXT,                      -- Optional device fingerprint

  -- Status
  is_active INTEGER NOT NULL DEFAULT 1,         -- 1 = active, 0 = terminated
  termination_reason TEXT,                      -- Reason for termination (if applicable)
  terminated_at TEXT,                           -- When session was terminated

  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE,

  CHECK (is_active IN (0, 1))
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_admin_sessions_person ON admin_sessions(person_id, is_active);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_activity ON admin_sessions(last_activity_at DESC) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS idx_admin_sessions_active ON admin_sessions(is_active, person_id);

-- ================================================================================
-- Migration Notes
-- ================================================================================
--
-- Session Lifecycle:
-- 1. Session created when admin logs in (JWT issued with jti claim)
-- 2. last_activity_at updated on each request
-- 3. Session expires if:
--    - Idle timeout reached (last_activity_at + idle_timeout_minutes < now)
--    - Absolute timeout reached (expires_at < now)
--    - User logs out (manually terminated)
--    - Admin manually revokes session
--    - Concurrent session limit exceeded (oldest session terminated)
--
-- Timeout Configuration:
-- - Idle timeout: 30 minutes by default (configurable per session)
-- - Absolute timeout: 8 hours by default (set on session creation)
-- - Both timeouts are enforced on every request via middleware
--
-- Concurrent Session Limits:
-- - Max 3 concurrent sessions per admin user (configurable)
-- - When limit exceeded, oldest inactive session is terminated
-- - Active sessions (recent activity) are preserved
--
-- Session Cleanup:
-- - Expired sessions are soft-deleted (is_active = 0, termination_reason set)
-- - Hard deletion happens via scheduled cleanup job (after 90 days)
-- - Preserves session history for audit purposes
--
-- Environment Configuration:
-- - ADMIN_SESSION_IDLE_TIMEOUT=30 (minutes)
-- - ADMIN_SESSION_ABSOLUTE_TIMEOUT=480 (minutes = 8 hours)
-- - ADMIN_MAX_CONCURRENT_SESSIONS=3
--
-- ================================================================================
