/**
 * Admin Audit Log Service
 *
 * Comprehensive audit logging for all administrative actions.
 * Ensures accountability, compliance, and security monitoring.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

// ============================================================================
// Types
// ============================================================================

export type ActionCategory =
  | 'user_management'
  | 'financial'
  | 'content'
  | 'security'
  | 'system'
  | 'blockchain'
  | 'settings';

export interface AuditLogEntry {
  auditId: string;
  timestamp: string;

  // Actor information
  actorPersonId: string;
  actorEmail?: string;
  actorRole?: string;

  // Action details
  actionType: string;
  actionCategory: ActionCategory;
  resourceType: string;
  resourceId?: string;

  // Context
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;

  // Change tracking
  beforeState?: any;
  afterState?: any;
  changesSummary?: string;

  // Outcome
  success: boolean;
  failureReason?: string;
  metadata?: any;

  // Security flags
  sensitiveData?: boolean;
  requiresReview?: boolean;
  flaggedForInvestigation?: boolean;
}

export interface LogAuditParams {
  // Required
  actorPersonId: string;
  actionType: string;
  actionCategory: ActionCategory;
  resourceType: string;

  // Optional
  actorEmail?: string;
  actorRole?: string;
  resourceId?: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
  beforeState?: any;
  afterState?: any;
  changesSummary?: string;
  success?: boolean;
  failureReason?: string;
  metadata?: any;
  sensitiveData?: boolean;
  requiresReview?: boolean;
}

export interface QueryAuditLogsParams {
  limit?: number;
  offset?: number;
  actorPersonId?: string;
  actionType?: string;
  actionCategory?: ActionCategory;
  resourceType?: string;
  resourceId?: string;
  startDate?: string;
  endDate?: string;
  flaggedOnly?: boolean;
  successOnly?: boolean;
}

// ============================================================================
// Service
// ============================================================================

export class AdminAuditLogService {
  constructor(private db: Database) {}

  /**
   * Log an admin action to the audit trail
   */
  logAction(params: LogAuditParams): string {
    const auditId = `audit_${randomUUID().slice(0, 12)}`;
    const timestamp = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO admin_audit_log (
        audit_id,
        timestamp,
        actor_person_id,
        actor_email,
        actor_role,
        action_type,
        action_category,
        resource_type,
        resource_id,
        ip_address,
        user_agent,
        request_id,
        before_state,
        after_state,
        changes_summary,
        success,
        failure_reason,
        metadata,
        sensitive_data,
        requires_review,
        flagged_for_investigation
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `).run(
      auditId,
      timestamp,
      params.actorPersonId,
      params.actorEmail || null,
      params.actorRole || null,
      params.actionType,
      params.actionCategory,
      params.resourceType,
      params.resourceId || null,
      params.ipAddress || null,
      params.userAgent || null,
      params.requestId || null,
      params.beforeState ? JSON.stringify(params.beforeState) : null,
      params.afterState ? JSON.stringify(params.afterState) : null,
      params.changesSummary || null,
      params.success !== false ? 1 : 0,
      params.failureReason || null,
      params.metadata ? JSON.stringify(params.metadata) : null,
      params.sensitiveData ? 1 : 0,
      params.requiresReview ? 1 : 0,
      0 // flaggedForInvestigation - set manually via separate method
    );

    return auditId;
  }

  /**
   * Query audit logs with filters
   */
  queryLogs(params: QueryAuditLogsParams = {}): AuditLogEntry[] {
    const {
      limit = 100,
      offset = 0,
      actorPersonId,
      actionType,
      actionCategory,
      resourceType,
      resourceId,
      startDate,
      endDate,
      flaggedOnly = false,
      successOnly,
    } = params;

    let query = `
      SELECT
        audit_id as auditId,
        timestamp,
        actor_person_id as actorPersonId,
        actor_email as actorEmail,
        actor_role as actorRole,
        action_type as actionType,
        action_category as actionCategory,
        resource_type as resourceType,
        resource_id as resourceId,
        ip_address as ipAddress,
        user_agent as userAgent,
        request_id as requestId,
        before_state as beforeState,
        after_state as afterState,
        changes_summary as changesSummary,
        success,
        failure_reason as failureReason,
        metadata,
        sensitive_data as sensitiveData,
        requires_review as requiresReview,
        flagged_for_investigation as flaggedForInvestigation
      FROM admin_audit_log
      WHERE 1=1
    `;

    const queryParams: any[] = [];

    if (actorPersonId) {
      query += ' AND actor_person_id = ?';
      queryParams.push(actorPersonId);
    }

    if (actionType) {
      query += ' AND action_type = ?';
      queryParams.push(actionType);
    }

    if (actionCategory) {
      query += ' AND action_category = ?';
      queryParams.push(actionCategory);
    }

    if (resourceType) {
      query += ' AND resource_type = ?';
      queryParams.push(resourceType);
    }

    if (resourceId) {
      query += ' AND resource_id = ?';
      queryParams.push(resourceId);
    }

    if (startDate) {
      query += ' AND timestamp >= ?';
      queryParams.push(startDate);
    }

    if (endDate) {
      query += ' AND timestamp <= ?';
      queryParams.push(endDate);
    }

    if (flaggedOnly) {
      query += ' AND flagged_for_investigation = 1';
    }

    if (successOnly !== undefined) {
      query += ' AND success = ?';
      queryParams.push(successOnly ? 1 : 0);
    }

    query += ' ORDER BY timestamp DESC LIMIT ? OFFSET ?';
    queryParams.push(limit, offset);

    const rows: any[] = this.db.prepare(query).all(...queryParams);

    return rows.map(row => ({
      auditId: row.auditId,
      timestamp: row.timestamp,
      actorPersonId: row.actorPersonId,
      actorEmail: row.actorEmail,
      actorRole: row.actorRole,
      actionType: row.actionType,
      actionCategory: row.actionCategory,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      requestId: row.requestId,
      beforeState: row.beforeState ? JSON.parse(row.beforeState) : undefined,
      afterState: row.afterState ? JSON.parse(row.afterState) : undefined,
      changesSummary: row.changesSummary,
      success: row.success === 1,
      failureReason: row.failureReason,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      sensitiveData: row.sensitiveData === 1,
      requiresReview: row.requiresReview === 1,
      flaggedForInvestigation: row.flaggedForInvestigation === 1,
    }));
  }

  /**
   * Get a single audit log entry by ID
   */
  getLogEntry(auditId: string): AuditLogEntry | null {
    const results = this.queryLogs({ limit: 1, offset: 0 });
    const row: any = this.db.prepare(`
      SELECT
        audit_id as auditId,
        timestamp,
        actor_person_id as actorPersonId,
        actor_email as actorEmail,
        actor_role as actorRole,
        action_type as actionType,
        action_category as actionCategory,
        resource_type as resourceType,
        resource_id as resourceId,
        ip_address as ipAddress,
        user_agent as userAgent,
        request_id as requestId,
        before_state as beforeState,
        after_state as afterState,
        changes_summary as changesSummary,
        success,
        failure_reason as failureReason,
        metadata,
        sensitive_data as sensitiveData,
        requires_review as requiresReview,
        flagged_for_investigation as flaggedForInvestigation
      FROM admin_audit_log
      WHERE audit_id = ?
    `).get(auditId);

    if (!row) return null;

    return {
      auditId: row.auditId,
      timestamp: row.timestamp,
      actorPersonId: row.actorPersonId,
      actorEmail: row.actorEmail,
      actorRole: row.actorRole,
      actionType: row.actionType,
      actionCategory: row.actionCategory,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      requestId: row.requestId,
      beforeState: row.beforeState ? JSON.parse(row.beforeState) : undefined,
      afterState: row.afterState ? JSON.parse(row.afterState) : undefined,
      changesSummary: row.changesSummary,
      success: row.success === 1,
      failureReason: row.failureReason,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      sensitiveData: row.sensitiveData === 1,
      requiresReview: row.requiresReview === 1,
      flaggedForInvestigation: row.flaggedForInvestigation === 1,
    };
  }

  /**
   * Flag an audit log entry for investigation
   */
  flagForInvestigation(auditId: string, flagged: boolean = true): void {
    this.db.prepare(`
      UPDATE admin_audit_log
      SET flagged_for_investigation = ?
      WHERE audit_id = ?
    `).run(flagged ? 1 : 0, auditId);
  }

  /**
   * Get audit log statistics
   */
  getStatistics(startDate?: string, endDate?: string): any {
    let query = `
      SELECT
        COUNT(*) as total_actions,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful_actions,
        SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed_actions,
        SUM(CASE WHEN sensitive_data = 1 THEN 1 ELSE 0 END) as sensitive_actions,
        SUM(CASE WHEN requires_review = 1 THEN 1 ELSE 0 END) as actions_requiring_review,
        SUM(CASE WHEN flagged_for_investigation = 1 THEN 1 ELSE 0 END) as flagged_actions,
        COUNT(DISTINCT actor_person_id) as unique_actors,
        COUNT(DISTINCT action_category) as categories_used
      FROM admin_audit_log
      WHERE 1=1
    `;

    const params: any[] = [];

    if (startDate) {
      query += ' AND timestamp >= ?';
      params.push(startDate);
    }

    if (endDate) {
      query += ' AND timestamp <= ?';
      params.push(endDate);
    }

    const stats: any = this.db.prepare(query).get(...params);

    // Get breakdown by category
    let categoryQuery = `
      SELECT
        action_category,
        COUNT(*) as count,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful
      FROM admin_audit_log
      WHERE 1=1
    `;

    if (startDate) {
      categoryQuery += ' AND timestamp >= ?';
    }

    if (endDate) {
      categoryQuery += ' AND timestamp <= ?';
    }

    categoryQuery += ' GROUP BY action_category';

    const categoryBreakdown: any[] = this.db.prepare(categoryQuery).all(...params);

    return {
      ...stats,
      categoryBreakdown,
    };
  }

  /**
   * Export audit logs to CSV format
   */
  exportToCSV(params: QueryAuditLogsParams = {}): string {
    const logs = this.queryLogs({ ...params, limit: 10000 }); // Max 10k records for export

    const headers = [
      'Audit ID',
      'Timestamp',
      'Actor',
      'Action Type',
      'Category',
      'Resource Type',
      'Resource ID',
      'Success',
      'Changes Summary',
      'IP Address',
      'Flagged',
    ];

    const rows = logs.map(log => [
      log.auditId,
      log.timestamp,
      log.actorEmail || log.actorPersonId,
      log.actionType,
      log.actionCategory,
      log.resourceType,
      log.resourceId || '',
      log.success ? 'Yes' : 'No',
      log.changesSummary || '',
      log.ipAddress || '',
      log.flaggedForInvestigation ? 'Yes' : 'No',
    ]);

    const csvLines = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ];

    return csvLines.join('\n');
  }
}

/**
 * Factory function to create audit log service instance
 */
export function createAdminAuditLogService(db: Database): AdminAuditLogService {
  return new AdminAuditLogService(db);
}
