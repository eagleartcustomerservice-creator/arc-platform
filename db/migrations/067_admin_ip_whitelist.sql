-- ================================================================================
-- Migration: Admin IP Whitelist
-- Version: 067
-- Description: IP address whitelist for admin portal access restriction
-- ================================================================================

-- Admin IP Whitelist Table
-- Controls which IP addresses are allowed to access admin routes
CREATE TABLE IF NOT EXISTS admin_ip_whitelist (
  -- Primary identifier
  id TEXT PRIMARY KEY,                          -- Whitelist entry ID (e.g., 'wl_xxx')

  -- IP information
  ip_address TEXT NOT NULL UNIQUE,              -- IP address or CIDR range (e.g., '203.0.113.42' or '10.0.0.0/24')
  description TEXT NOT NULL,                    -- Human-readable description of the IP/range

  -- Metadata
  created_by TEXT NOT NULL,                     -- Person ID who added this entry
  created_at TEXT NOT NULL DEFAULT (datetime('now')),  -- When the entry was created
  expires_at TEXT,                              -- Optional expiration date (NULL = never expires)
  enabled INTEGER NOT NULL DEFAULT 1,           -- 1 = active, 0 = disabled

  FOREIGN KEY (created_by) REFERENCES people(person_id) ON DELETE CASCADE,

  CHECK (enabled IN (0, 1))
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_admin_ip_whitelist_enabled ON admin_ip_whitelist(enabled, expires_at);
CREATE INDEX IF NOT EXISTS idx_admin_ip_whitelist_created ON admin_ip_whitelist(created_at DESC);

-- Sample data for development/testing
-- INSERT INTO admin_ip_whitelist (id, ip_address, description, created_by, enabled) VALUES
--   ('wl_sample_001', '127.0.0.1', 'Localhost (development)', 'admin-001', 1),
--   ('wl_sample_002', '10.0.0.0/8', 'Internal network', 'admin-001', 1),
--   ('wl_sample_003', '203.0.113.0/24', 'Office network', 'admin-001', 1);

-- ================================================================================
-- Migration Notes
-- ================================================================================
--
-- IP Address Format:
-- - Single IP: 203.0.113.42
-- - CIDR range: 10.0.0.0/24, 192.168.0.0/16
--
-- Common CIDR ranges:
-- - /32: Single IP (e.g., 203.0.113.42/32)
-- - /24: 256 IPs (e.g., 192.168.1.0/24 = 192.168.1.0-255)
-- - /16: 65,536 IPs (e.g., 10.0.0.0/16 = 10.0.0.0 - 10.0.255.255)
-- - /8: 16,777,216 IPs (e.g., 10.0.0.0/8 = entire 10.x.x.x range)
--
-- Best Practices:
-- - Always add a descriptive note (e.g., "John's VPN", "Office WiFi", "Home network")
-- - Use expiration dates for temporary access
-- - Disable entries instead of deleting them (for audit trail)
-- - Review whitelist regularly and remove unused entries
-- - Use CIDR ranges for VPNs and office networks
-- - Be specific with ranges to minimize attack surface
--
-- Environment Configuration:
-- - Set ADMIN_IP_WHITELIST_ENABLED=true to enable IP whitelisting
-- - Set ADMIN_IP_WHITELIST_BYPASS=true to allow bypass (development only)
-- - Set ADMIN_IP_WHITELIST_DEFAULT=127.0.0.1,10.0.0.0/8 for default allowed IPs
--
-- ================================================================================
