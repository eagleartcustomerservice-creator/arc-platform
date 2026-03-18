import { NextResponse } from 'next/server';

/**
 * GET /api/activities/recent
 *
 * Returns recent platform activities for the live feed
 *
 * Query parameters:
 * - limit: number of activities to return (default: 10, max: 50)
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = Math.min(parseInt(searchParams.get('limit') || '10'), 50);

  try {
    // TODO: Replace with actual database queries
    // For now, return mock data that simulates real activity
    const activities = generateMockActivities(limit);

    return NextResponse.json({
      ok: true,
      activities,
      count: activities.length,
    });
  } catch (error) {
    console.error('[Activities API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch activities',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock activities for development
 * TODO: Replace with actual database queries
 */
function generateMockActivities(limit: number) {
  const types = ['order', 'mint', 'registration', 'certification'] as const;
  const activities = [];

  const now = Date.now();

  for (let i = 0; i < limit; i++) {
    const type = types[Math.floor(Math.random() * types.length)];
    const timestamp = new Date(now - Math.random() * 3600000); // Random time within last hour

    let description = '';
    const metadata: Record<string, any> = {};

    switch (type) {
      case 'order': {
        const orderAmount = (Math.random() * 1000 + 50).toFixed(2);
        description = `New order placed - $${orderAmount}`;
        metadata.amount = orderAmount;
        break;
      }
      case 'mint': {
        const tokenId = Math.floor(Math.random() * 10000);
        description = `NFT minted - Token #${tokenId}`;
        metadata.tokenId = tokenId;
        break;
      }
      case 'registration': {
        const userType = Math.random() > 0.5 ? 'artist' : 'collector';
        description = `New ${userType} registered`;
        metadata.userType = userType;
        break;
      }
      case 'certification':
        description = `Master certification approved`;
        break;
    }

    activities.push({
      id: `activity_${Date.now()}_${i}`,
      type,
      timestamp: timestamp.toISOString(),
      description,
      metadata,
    });
  }

  // Sort by timestamp descending (most recent first)
  return activities.sort((a, b) =>
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}
