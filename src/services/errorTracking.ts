import { randomUUID } from 'crypto';
import { createHash } from 'crypto';
import Database from 'better-sqlite3';

/**
 * Error Tracking Service
 *
 * Centralized error logging and alerting with:
 * - Error deduplication via fingerprinting
 * - Full context capture (request, user, system)
 * - Severity classification
 * - Alert triggering
 * - Error analytics
 */

export type ErrorSeverity = 'critical' | 'error' | 'warning' | 'info';

export interface ErrorEvent {
  error_id: string;
  error_type: string;
  error_message: string;
  error_fingerprint: string;
  severity: ErrorSeverity;
  stack_trace?: string;
  error_code?: string;
  occurrence_count: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at?: string;
  context_json?: string;
}

export interface ErrorContext {
  context_id: string;
  error_id: string;
  request_method?: string;
  request_url?: string;
  request_body?: string;
  user_id?: string;
  session_id?: string;
  ip_address?: string;
  user_agent?: string;
  response_time_ms?: number;
  additional_context_json?: string;
  occurred_at: string;
}

export interface CaptureErrorOptions {
  severity?: ErrorSeverity;
  error_code?: string;
  user_id?: string;
  session_id?: string;
  request?: {
    method?: string;
    url?: string;
    body?: any;
    headers?: any;
    query?: any;
  };
  system?: {
    hostname?: string;
    version?: string;
    memory_mb?: number;
    cpu_percent?: number;
  };
  additional_context?: Record<string, any>;
}

export class ErrorTrackingService {
  // Alert thresholds (configurable via env vars)
  private static readonly CRITICAL_ERROR_RATE_PER_MINUTE = parseInt(
    process.env.ERROR_RATE_CRITICAL_THRESHOLD || '10',
    10,
  );
  private static readonly ERROR_RATE_THRESHOLD_PER_MINUTE = parseInt(
    process.env.ERROR_RATE_WARNING_THRESHOLD || '5',
    10,
  );

  constructor(
    private db: Database.Database,
    private logger?: any,
  ) {
    this.logger = logger || console;
  }

  /**
   * Capture an error event
   */
  captureError(error: Error, options: CaptureErrorOptions = {}): string {
    const errorType = error.name || 'Error';
    const errorMessage = error.message || 'Unknown error';
    const stackTrace = error.stack || '';
    const severity = options.severity || this.classifySeverity(error);

    // Generate fingerprint for deduplication
    const fingerprint = this.generateFingerprint(errorType, errorMessage, stackTrace);

    // Check if error already exists
    const existing: any = this.db
      .prepare(
        `
      SELECT error_id, occurrence_count FROM error_events
      WHERE error_fingerprint = ?
    `,
      )
      .get(fingerprint);

    let errorId: string;

    if (existing) {
      // Update existing error
      errorId = existing.error_id;
      this.db
        .prepare(
          `
        UPDATE error_events
        SET occurrence_count = occurrence_count + 1,
            last_seen_at = datetime('now'),
            updated_at = datetime('now')
        WHERE error_id = ?
      `,
        )
        .run(errorId);
    } else {
      // Create new error event
      errorId = randomUUID();
      this.db
        .prepare(
          `
        INSERT INTO error_events (
          error_id, error_type, error_message, error_fingerprint,
          severity, stack_trace, error_code, context_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          errorId,
          errorType,
          errorMessage,
          fingerprint,
          severity,
          stackTrace,
          options.error_code || null,
          options.additional_context ? JSON.stringify(options.additional_context) : null,
        );
    }

    // Create error context
    this.createErrorContext(errorId, options);

    // Check alert conditions
    this.checkAlertConditions(errorId, severity);

    this.logger.error(
      {
        error_id: errorId,
        error_type: errorType,
        error_message: errorMessage,
        severity,
        fingerprint,
      },
      'Error captured',
    );

    return errorId;
  }

  /**
   * Create error context with full details
   */
  private createErrorContext(errorId: string, options: CaptureErrorOptions): string {
    const contextId = randomUUID();

    this.db
      .prepare(
        `
      INSERT INTO error_contexts (
        context_id, error_id,
        request_method, request_url, request_body,
        request_headers_json, request_query_json,
        user_id, session_id, ip_address, user_agent,
        server_hostname, server_version,
        memory_usage_mb, cpu_usage_percent,
        additional_context_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        contextId,
        errorId,
        options.request?.method || null,
        options.request?.url || null,
        options.request?.body ? JSON.stringify(options.request.body) : null,
        options.request?.headers ? JSON.stringify(options.request.headers) : null,
        options.request?.query ? JSON.stringify(options.request.query) : null,
        options.user_id || null,
        options.session_id || null,
        null, // ip_address - could be extracted from request
        options.request?.headers?.['user-agent'] || null,
        options.system?.hostname || null,
        options.system?.version || null,
        options.system?.memory_mb || null,
        options.system?.cpu_percent || null,
        options.additional_context ? JSON.stringify(options.additional_context) : null,
      );

    return contextId;
  }

  /**
   * Generate error fingerprint for deduplication
   */
  private generateFingerprint(errorType: string, errorMessage: string, stackTrace: string): string {
    // Normalize stack trace (remove line numbers and file paths)
    const normalizedStack = stackTrace
      .split('\n')
      .slice(0, 3) // First 3 lines of stack
      .map((line) => line.replace(/:\d+:\d+/g, '')) // Remove line:col numbers
      .join('\n');

    const fingerprint = createHash('sha256')
      .update(`${errorType}:${errorMessage}:${normalizedStack}`)
      .digest('hex')
      .substring(0, 16);

    return fingerprint;
  }

  /**
   * Classify error severity based on error type
   */
  private classifySeverity(error: Error): ErrorSeverity {
    const errorName = error.name.toLowerCase();
    const errorMessage = error.message.toLowerCase();

    // Critical errors
    if (
      errorName.includes('fatal') ||
      errorMessage.includes('database') ||
      errorMessage.includes('ledger') ||
      errorMessage.includes('payout') ||
      errorMessage.includes('constraint failed')
    ) {
      return 'critical';
    }

    // Warnings
    if (errorName.includes('warning') || errorMessage.includes('deprecated') || errorMessage.includes('slow')) {
      return 'warning';
    }

    // Info
    if (errorName.includes('info') || errorName.includes('notice')) {
      return 'info';
    }

    // Default to error
    return 'error';
  }

  /**
   * Check if alert conditions are met
   */
  private checkAlertConditions(errorId: string, severity: ErrorSeverity): void {
    // Check error rate
    const errorRate = this.db
      .prepare(
        `
      SELECT COUNT(*) as count
      FROM error_events
      WHERE last_seen_at >= datetime('now', '-1 minute')
    `,
      )
      .get() as any;

    if (errorRate.count > ErrorTrackingService.CRITICAL_ERROR_RATE_PER_MINUTE) {
      this.triggerAlert(
        'error_rate',
        'critical',
        'Critical Error Rate',
        `${errorRate.count} errors in the last minute`,
        { error_count: errorRate.count },
      );
    } else if (errorRate.count > ErrorTrackingService.ERROR_RATE_THRESHOLD_PER_MINUTE) {
      this.triggerAlert(
        'error_rate',
        'warning',
        'Elevated Error Rate',
        `${errorRate.count} errors in the last minute`,
        { error_count: errorRate.count },
      );
    }

    // Check for critical severity
    if (severity === 'critical') {
      const error: any = this.db
        .prepare(
          `
        SELECT error_type, error_message FROM error_events WHERE error_id = ?
      `,
        )
        .get(errorId);

      this.triggerAlert(
        'specific_error',
        'critical',
        'Critical Error Occurred',
        `${error.error_type}: ${error.error_message}`,
        { error_id: errorId },
      );
    }
  }

  /**
   * Trigger an alert
   */
  private triggerAlert(
    ruleType: string,
    severity: string,
    title: string,
    message: string,
    context: Record<string, any>,
  ): void {
    const alertId = randomUUID();
    const ruleId = `auto-${ruleType}`;
    const normalizedRuleType =
      ruleType === 'error_rate' ||
      ruleType === 'error_count' ||
      ruleType === 'specific_error' ||
      ruleType === 'performance_degradation'
        ? ruleType
        : 'specific_error';

    // Ensure the alert rule exists before writing alert_history (FK safe).
    this.db
      .prepare(
        `
      INSERT OR IGNORE INTO alert_rules (
        rule_id, rule_name, rule_type, condition_json,
        severity, enabled, notification_channels_json, cooldown_minutes
      ) VALUES (?, ?, ?, ?, ?, 1, ?, 30)
    `,
      )
      .run(
        ruleId,
        `Auto ${normalizedRuleType.replace('_', ' ')}`,
        normalizedRuleType,
        JSON.stringify({ source: 'auto', rule_type: normalizedRuleType }),
        severity,
        JSON.stringify([]),
      );

    this.db
      .prepare(
        `
      INSERT INTO alert_history (
        alert_id, rule_id, severity, title, message,
        triggered_by, context_json, notification_sent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        alertId,
        ruleId,
        severity,
        title,
        message,
        context.error_id || 'system',
        JSON.stringify(context),
        0, // Will be sent by notification service
      );

    this.logger.warn(
      {
        alert_id: alertId,
        severity,
        title,
        message,
      },
      'Alert triggered',
    );
  }

  /**
   * Get recent errors
   */
  getRecentErrors(limit: number = 50): ErrorEvent[] {
    const errors: any[] = this.db
      .prepare(
        `
      SELECT * FROM v_recent_errors LIMIT ?
    `,
      )
      .all(limit);

    return errors;
  }

  /**
   * Get error details with contexts
   */
  getErrorDetails(errorId: string): any {
    const error: any = this.db
      .prepare(
        `
      SELECT * FROM error_events WHERE error_id = ?
    `,
      )
      .get(errorId);

    if (!error) {
      return null;
    }

    const contexts: any[] = this.db
      .prepare(
        `
      SELECT * FROM error_contexts
      WHERE error_id = ?
      ORDER BY occurred_at DESC
      LIMIT 10
    `,
      )
      .all(errorId);

    return {
      ...error,
      contexts,
    };
  }

  /**
   * Get error statistics
   */
  getErrorStats(): any {
    const hourly: any[] = this.db
      .prepare(
        `
      SELECT * FROM v_error_rate_hourly
    `,
      )
      .all();

    const topErrors: any[] = this.db
      .prepare(
        `
      SELECT * FROM v_top_errors LIMIT 10
    `,
      )
      .all();

    const total: any = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as total_errors,
        SUM(occurrence_count) as total_occurrences,
        COUNT(CASE WHEN resolved_at IS NULL THEN 1 END) as unresolved_errors
      FROM error_events
    `,
      )
      .get();

    return {
      hourly_rate: hourly,
      top_errors: topErrors,
      total_errors: total.total_errors || 0,
      total_occurrences: total.total_occurrences || 0,
      unresolved_errors: total.unresolved_errors || 0,
    };
  }

  /**
   * Resolve an error
   */
  resolveError(errorId: string, resolvedBy: string, notes?: string): void {
    this.db
      .prepare(
        `
      UPDATE error_events
      SET resolved_at = datetime('now'),
          resolved_by = ?,
          resolution_notes = ?,
          updated_at = datetime('now')
      WHERE error_id = ?
    `,
      )
      .run(resolvedBy, notes || null, errorId);

    this.logger.info(
      {
        error_id: errorId,
        resolved_by: resolvedBy,
      },
      'Error resolved',
    );
  }

  /**
   * Get active alerts
   */
  getActiveAlerts(): any[] {
    const alerts: any[] = this.db
      .prepare(
        `
      SELECT * FROM v_active_alerts
    `,
      )
      .all();

    return alerts;
  }

  /**
   * Acknowledge an alert
   */
  acknowledgeAlert(alertId: string, acknowledgedBy: string): void {
    this.db
      .prepare(
        `
      UPDATE alert_history
      SET acknowledged_at = datetime('now'),
          acknowledged_by = ?
      WHERE alert_id = ?
    `,
      )
      .run(acknowledgedBy, alertId);

    this.logger.info(
      {
        alert_id: alertId,
        acknowledged_by: acknowledgedBy,
      },
      'Alert acknowledged',
    );
  }
}

export default ErrorTrackingService;
