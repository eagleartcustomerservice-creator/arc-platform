/**
 * Admin IP Whitelist Service
 *
 * Restricts admin portal access to approved IP addresses.
 * Provides security layer for administrative operations.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

// ============================================================================
// Types
// ============================================================================

export interface WhitelistEntry {
  id: string;
  ipAddress: string;
  description: string;
  createdBy: string;
  createdAt: string;
  expiresAt?: string;
  enabled: boolean;
}

// ============================================================================
// Service
// ============================================================================

export class AdminIpWhitelistService {
  private whitelistCache: Set<string> = new Set();
  private lastCacheUpdate: number = 0;
  private readonly cacheTTL = 60_000; // 1 minute cache

  constructor(private db: Database) {
    this.refreshCache();
  }

  /**
   * Check if an IP address is whitelisted for admin access
   */
  isWhitelisted(ipAddress: string): boolean {
    // Refresh cache if stale
    if (Date.now() - this.lastCacheUpdate > this.cacheTTL) {
      this.refreshCache();
    }

    // Check cache
    if (this.whitelistCache.has(ipAddress)) {
      return true;
    }

    // Check if IP matches CIDR range in whitelist
    for (const whitelistedIp of this.whitelistCache) {
      if (this.matchesCIDR(ipAddress, whitelistedIp)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Add an IP address to the whitelist
   */
  addToWhitelist(params: {
    ipAddress: string;
    description: string;
    createdBy: string;
    expiresAt?: string;
  }): string {
    const id = `wl_${randomUUID().slice(0, 12)}`;
    const createdAt = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO admin_ip_whitelist (
        id, ip_address, description, created_by, created_at, expires_at, enabled
      ) VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      id,
      params.ipAddress,
      params.description,
      params.createdBy,
      createdAt,
      params.expiresAt || null
    );

    this.refreshCache();

    return id;
  }

  /**
   * Remove an IP address from the whitelist
   */
  removeFromWhitelist(id: string): void {
    this.db.prepare('DELETE FROM admin_ip_whitelist WHERE id = ?').run(id);
    this.refreshCache();
  }

  /**
   * Enable/disable a whitelist entry
   */
  setEnabled(id: string, enabled: boolean): void {
    this.db.prepare('UPDATE admin_ip_whitelist SET enabled = ? WHERE id = ?').run(
      enabled ? 1 : 0,
      id
    );
    this.refreshCache();
  }

  /**
   * List all whitelist entries
   */
  list(): WhitelistEntry[] {
    const rows: any[] = this.db.prepare(`
      SELECT
        id,
        ip_address as ipAddress,
        description,
        created_by as createdBy,
        created_at as createdAt,
        expires_at as expiresAt,
        enabled
      FROM admin_ip_whitelist
      ORDER BY created_at DESC
    `).all();

    return rows.map(row => ({
      id: row.id,
      ipAddress: row.ipAddress,
      description: row.description,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      enabled: row.enabled === 1,
    }));
  }

  /**
   * Refresh the in-memory cache of whitelisted IPs
   */
  private refreshCache(): void {
    const rows: any[] = this.db.prepare(`
      SELECT ip_address
      FROM admin_ip_whitelist
      WHERE enabled = 1
        AND (expires_at IS NULL OR expires_at > datetime('now'))
    `).all();

    this.whitelistCache = new Set(rows.map(row => row.ip_address));
    this.lastCacheUpdate = Date.now();
  }

  /**
   * Check if an IP address matches a CIDR range
   * Simple implementation - only supports basic CIDR notation (e.g., 192.168.1.0/24)
   */
  private matchesCIDR(ip: string, cidr: string): boolean {
    // If no CIDR notation, exact match only
    if (!cidr.includes('/')) {
      return ip === cidr;
    }

    const [network, bits] = cidr.split('/');
    const mask = ~((1 << (32 - parseInt(bits))) - 1);

    const ipNum = this.ipToNumber(ip);
    const networkNum = this.ipToNumber(network);

    return (ipNum & mask) === (networkNum & mask);
  }

  /**
   * Convert IP address string to number
   */
  private ipToNumber(ip: string): number {
    const parts = ip.split('.').map(Number);
    return (parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3];
  }
}

/**
 * Factory function to create admin IP whitelist service instance
 */
export function createAdminIpWhitelistService(db: Database): AdminIpWhitelistService {
  return new AdminIpWhitelistService(db);
}
