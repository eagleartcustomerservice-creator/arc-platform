import { NextResponse } from 'next/server';

/**
 * GET /api/logs/errors
 *
 * Returns recent error and warning logs
 *
 * Query parameters:
 * - level: filter by level (all, error, warning, info)
 * - limit: number of logs to return (default: 50, max: 200)
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const level = searchParams.get('level') || 'all';
  const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);

  try {
    // TODO: Replace with actual database/log queries
    // For now, return mock data
    const logs = generateMockLogs(limit, level);

    return NextResponse.json({
      ok: true,
      logs,
      count: logs.length,
      level,
    });
  } catch (error) {
    console.error('[Error Logs API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch error logs',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock error logs for development
 * TODO: Replace with actual log retrieval from database/files
 */
function generateMockLogs(limit: number, levelFilter: string) {
  const levels: Array<'error' | 'warning' | 'info'> = ['error', 'warning', 'info'];
  const sources = [
    'src/server.ts',
    'src/routes/orders.ts',
    'src/services/blockchain.ts',
    'src/services/payments.ts',
    'src/middleware/auth.ts',
  ];

  const errorMessages = [
    'Database connection timeout',
    'Failed to process payment',
    'Blockchain transaction failed',
    'Rate limit exceeded',
    'Invalid authentication token',
    'NFT minting queue full',
    'External API timeout',
    'Memory usage high',
    'Disk space low',
    'Network connectivity issues',
  ];

  const logs = [];
  const now = Date.now();

  for (let i = 0; i < limit; i++) {
    const level = levels[Math.floor(Math.random() * levels.length)];

    // Apply filter
    if (levelFilter !== 'all' && level !== levelFilter) {
      continue;
    }

    const timestamp = new Date(now - Math.random() * 24 * 3600000); // Random time within last 24h
    const message = errorMessages[Math.floor(Math.random() * errorMessages.length)];
    const source = sources[Math.floor(Math.random() * sources.length)];

    logs.push({
      id: `log_${timestamp.getTime()}_${i}`,
      timestamp: timestamp.toISOString(),
      level,
      message,
      source,
      stack_trace: level === 'error' ? `Error: ${message}\n    at ${source}:${Math.floor(Math.random() * 500) + 1}\n    at processRequest (src/server.ts:${Math.floor(Math.random() * 100) + 1})` : undefined,
      metadata: {
        request_id: `req_${Math.random().toString(36).substring(7)}`,
        ip: `192.168.1.${Math.floor(Math.random() * 255)}`,
      },
    });
  }

  // Sort by timestamp descending (most recent first)
  return logs.sort((a, b) =>
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}
