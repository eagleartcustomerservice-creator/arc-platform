/**
 * Audit Logging Utility for Admin Portal
 *
 * Simple file-based audit logging for tracking admin actions.
 * In production, this should write to a database table or centralized logging system.
 *
 * TODO: Production enhancements
 * - Write to database audit_logs table
 * - Include user authentication context
 * - Add structured logging (JSON format)
 * - Integrate with observability system
 * - Add log rotation and retention policies
 */

import { appendFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

export interface AuditLogEntry {
  timestamp: string;
  action: string;
  user_id?: string;
  ip_address?: string;
  details?: Record<string, unknown>;
  result: 'success' | 'failure';
  error_message?: string;
  duration_ms?: number;
}

/**
 * Write an audit log entry
 */
export function writeAuditLog(entry: AuditLogEntry): void {
  try {
    // In development, write to logs/ directory
    // In production, this should write to a database
    const logDir = resolve(process.cwd(), '../../logs');
    const logFile = resolve(logDir, 'audit.log');

    // Ensure log directory exists
    if (!existsSync(logDir)) {
      mkdirSync(logDir, { recursive: true });
    }

    // Format log entry
    const logLine = JSON.stringify({
      ...entry,
      environment: process.env.NODE_ENV || 'development',
    }) + '\n';

    // Append to log file
    appendFileSync(logFile, logLine, 'utf-8');
  } catch (error) {
    // Don't throw - audit logging failures should not break the application
    console.error('[Audit Log] Failed to write log entry:', error);
  }
}

/**
 * Log simulation execution
 */
export function logSimulationExecution(params: {
  user_id?: string;
  ip_address?: string;
  result: 'success' | 'failure';
  error_message?: string;
  duration_ms?: number;
  output_size_bytes?: number;
}): void {
  writeAuditLog({
    timestamp: new Date().toISOString(),
    action: 'simulation.execute',
    user_id: params.user_id || 'anonymous',
    ip_address: params.ip_address,
    result: params.result,
    error_message: params.error_message,
    duration_ms: params.duration_ms,
    details: {
      output_size_bytes: params.output_size_bytes,
    },
  });
}

/**
 * Log simulation report access
 */
export function logSimulationReportAccess(params: {
  user_id?: string;
  ip_address?: string;
  result: 'success' | 'failure';
  error_message?: string;
}): void {
  writeAuditLog({
    timestamp: new Date().toISOString(),
    action: 'simulation.report.access',
    user_id: params.user_id || 'anonymous',
    ip_address: params.ip_address,
    result: params.result,
    error_message: params.error_message,
  });
}
