import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { logSimulationExecution } from '@/lib/auditLog';
import { saveReportToHistory } from '@/lib/reportHistory';

const execAsync = promisify(exec);

// Simple in-memory rate limiting for Run Demo button
// TODO: Replace with proper rate limiting solution (e.g., Redis) for production
const lastRunTimestamp: { [key: string]: number } = {};
const RATE_LIMIT_MS = 5 * 60 * 1000; // 5 minutes between runs

/**
 * POST /api/simulation/run
 *
 * Execute the simulation pipeline (clean-demo → seed → run → report).
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 *   - Verify user has admin role with SIMULATION_EXECUTE capability
 *   - Check session token
 *   - Return 401 Unauthorized if not authenticated
 *
 * Rate Limiting: 1 execution per 5 minutes (in-memory)
 * TODO: Use proper distributed rate limiting for production
 *   - Redis-based rate limiting
 *   - Per-user limits
 *   - Global concurrency limits (max 1 simulation at a time)
 *
 * Job Queue: Synchronous execution with 2-minute timeout
 * TODO: Move to proper job queue for production
 *   - Use Bull/BullMQ for background processing
 *   - Return job ID immediately
 *   - Provide status polling endpoint
 *   - Support cancellation
 *
 * Audit Logging: None
 * TODO: Add audit logging for production
 *   - Log user ID, IP, timestamp
 *   - Log execution duration and result
 *   - Store in audit_logs table
 */
export async function POST(request: Request) {
  // Simple rate limiting (IP-based for now)
  const clientIp = request.headers.get('x-forwarded-for') || 'unknown';
  const now = Date.now();
  const lastRun = lastRunTimestamp[clientIp] || 0;

  if (now - lastRun < RATE_LIMIT_MS) {
    const remainingMs = RATE_LIMIT_MS - (now - lastRun);
    const remainingMinutes = Math.ceil(remainingMs / 60000);

    return NextResponse.json(
      {
        ok: false,
        message: 'Rate limit exceeded',
        error: `Please wait ${remainingMinutes} minute(s) before running another simulation`,
        retry_after_ms: remainingMs,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil(remainingMs / 1000)),
        },
      }
    );
  }

  try {
    // Update rate limit timestamp
    lastRunTimestamp[clientIp] = now;

    const startTime = Date.now();

    // Run simulation in the background
    // Note: In production, this should be a proper job queue
    // When running dev server, cwd is web/admin, so we need ../../ to get to arc-core root
    // Use sim:refresh for idempotent execution (clean-demo + seed + run + report)
    const { stdout, stderr } = await execAsync(
      'cd ../../ && npm run sim:refresh',
      {
        timeout: 120000, // 2 minute timeout
        maxBuffer: 1024 * 1024 * 10, // 10MB buffer
      }
    );

    const durationMs = Date.now() - startTime;

    // Save report to history for trend analysis
    try {
      const reportPath = resolve(process.cwd(), '../../reports/simulation/latest.json');
      if (existsSync(reportPath)) {
        const reportData = readFileSync(reportPath, 'utf-8');
        const report = JSON.parse(reportData);
        saveReportToHistory(report);
      }
    } catch (historyError) {
      // Don't fail the simulation if history save fails
      console.error('[Simulation] Failed to save report to history:', historyError);
    }

    // Log successful execution
    logSimulationExecution({
      ip_address: clientIp,
      result: 'success',
      duration_ms: durationMs,
      output_size_bytes: (stdout?.length || 0) + (stderr?.length || 0),
    });

    return NextResponse.json({
      ok: true,
      message: 'Simulation completed successfully',
      output: stdout,
      errors: stderr || null,
    });
  } catch (error) {
    const err = error as { message: string; stdout?: string; stderr?: string };
    const durationMs = Date.now() - now;

    // Log failed execution
    logSimulationExecution({
      ip_address: clientIp,
      result: 'failure',
      error_message: err.message,
      duration_ms: durationMs,
    });

    return NextResponse.json(
      {
        ok: false,
        message: 'Simulation failed',
        error: err.message,
        output: err.stdout || null,
        errors: err.stderr || null,
      },
      { status: 500 }
    );
  }
}
