import { NextResponse } from 'next/server';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { logSimulationReportAccess } from '@/lib/auditLog';

/**
 * GET /api/simulation/report
 *
 * Retrieve the latest simulation metrics report.
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 *   - Verify user has admin role
 *   - Check session token
 *   - Return 401 Unauthorized if not authenticated
 *
 * Rate Limiting: None
 * TODO: Consider rate limiting for production (e.g., 100 requests/minute)
 */
export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || 'unknown';

  // When running dev server, cwd is web/admin, so we need ../../ to get to arc-core root
  const reportPath = resolve(process.cwd(), '../../reports/simulation/latest.json');

  if (!existsSync(reportPath)) {
    // Log failed access
    logSimulationReportAccess({
      ip_address: clientIp,
      result: 'failure',
      error_message: 'Report not found',
    });

    return NextResponse.json(
      { error: 'Simulation report not found. Run `npm run sim:report` first.' },
      { status: 404 }
    );
  }

  try {
    const reportData = readFileSync(reportPath, 'utf-8');
    const report = JSON.parse(reportData);

    // Log successful access
    logSimulationReportAccess({
      ip_address: clientIp,
      result: 'success',
    });

    return NextResponse.json(report);
  } catch (error) {
    // Log failed read
    logSimulationReportAccess({
      ip_address: clientIp,
      result: 'failure',
      error_message: error instanceof Error ? error.message : 'Unknown error',
    });

    return NextResponse.json(
      { error: 'Failed to read simulation report' },
      { status: 500 }
    );
  }
}
