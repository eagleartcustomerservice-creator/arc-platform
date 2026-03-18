import { randomUUID } from 'crypto';

export class ApiRequestLogger {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  logRequest(params: {
    developerId: string;
    keyId: string;
    endpoint: string;
    httpMethod: string;
    statusCode: number;
    responseTimeMs: number;
    requestSizeBytes?: number;
    responseSizeBytes?: number;
    ipAddress?: string;
    userAgent?: string;
    errorMessage?: string;
  }): void {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO api_request_logs (
        log_id, developer_id, key_id, endpoint, http_method,
        status_code, response_time_ms, request_size_bytes, response_size_bytes,
        ip_address, user_agent, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, params.developerId, params.keyId, params.endpoint, params.httpMethod,
      params.statusCode, params.responseTimeMs,
      params.requestSizeBytes ?? 0, params.responseSizeBytes ?? 0,
      params.ipAddress ?? null, params.userAgent ?? null,
      params.errorMessage ?? null, now,
    );

    // Update monthly usage aggregate (upsert)
    const date = new Date();
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const isSuccess = params.statusCode >= 200 && params.statusCode < 400;

    const existing = this.db.prepare(
      'SELECT usage_id FROM api_usage_monthly WHERE developer_id = ? AND year = ? AND month = ?',
    ).get(params.developerId, year, month) as any;

    if (existing) {
      this.db.prepare(`
        UPDATE api_usage_monthly SET
          total_requests = total_requests + 1,
          successful_requests = successful_requests + ?,
          failed_requests = failed_requests + ?,
          total_bandwidth_bytes = total_bandwidth_bytes + ?,
          updated_at = ?
        WHERE usage_id = ?
      `).run(
        isSuccess ? 1 : 0, isSuccess ? 0 : 1,
        (params.requestSizeBytes ?? 0) + (params.responseSizeBytes ?? 0),
        now, existing.usage_id,
      );
    } else {
      const usageId = randomUUID();
      this.db.prepare(`
        INSERT INTO api_usage_monthly (
          usage_id, developer_id, year, month,
          total_requests, successful_requests, failed_requests,
          total_bandwidth_bytes, avg_response_time_ms,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
      `).run(
        usageId, params.developerId, year, month,
        isSuccess ? 1 : 0, isSuccess ? 0 : 1,
        (params.requestSizeBytes ?? 0) + (params.responseSizeBytes ?? 0),
        params.responseTimeMs, now, now,
      );
    }
  }

  getRecentLogs(developerId: string, limit: number = 50): any[] {
    return this.db.prepare(
      'SELECT * FROM api_request_logs WHERE developer_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(developerId, limit);
  }

  getEndpointStats(since?: string): any[] {
    const sinceClause = since ? 'WHERE created_at >= ?' : '';
    const params = since ? [since] : [];
    return this.db.prepare(`
      SELECT endpoint, COUNT(*) as total_requests,
        AVG(response_time_ms) as avg_latency_ms,
        COUNT(CASE WHEN status_code >= 400 THEN 1 END) as error_count
      FROM api_request_logs ${sinceClause}
      GROUP BY endpoint ORDER BY total_requests DESC
    `).all(...params);
  }
}
