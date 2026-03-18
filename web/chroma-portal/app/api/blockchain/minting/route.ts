import { NextResponse } from 'next/server';

/**
 * GET /api/blockchain/minting
 *
 * Returns NFT minting queue jobs with optional filtering
 *
 * Query parameters:
 * - status: Filter by job status (pending, minting, completed, failed)
 * - limit: Number of jobs to return (default: 50, max: 200)
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);

  try {
    // TODO: Replace with actual database queries
    let jobs = generateMockMintingJobs(limit);

    // Apply filter
    if (status && status !== 'all') {
      jobs = jobs.filter(job => job.status === status);
    }

    return NextResponse.json({
      ok: true,
      jobs,
      count: jobs.length,
    });
  } catch (error) {
    console.error('[Minting Queue API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch minting jobs',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock minting jobs for development
 * TODO: Replace with actual database queries
 */
function generateMockMintingJobs(limit: number) {
  const statuses = ['pending', 'minting', 'completed', 'failed'] as const;
  const artists = [
    'Sarah Chen', 'Marcus Williams', 'Elena Rodriguez', 'David Park',
    'Aisha Khan', 'James O\'Brien', 'Yuki Tanaka', 'Sofia Andersson'
  ];
  const artworkPrefixes = ['Untitled', 'Study', 'Series', 'Composition', 'Abstract'];

  const jobs = [];
  const now = Date.now();

  for (let i = 0; i < limit; i++) {
    const artist = artists[Math.floor(Math.random() * artists.length)];
    const prefix = artworkPrefixes[Math.floor(Math.random() * artworkPrefixes.length)];
    const artworkTitle = `${prefix} #${Math.floor(Math.random() * 100)}`;

    // Status distribution: mostly pending/completed, some minting, few failed
    let status: typeof statuses[number];
    const rand = Math.random();
    if (rand > 0.7) status = 'completed';
    else if (rand > 0.6) status = 'minting';
    else if (rand > 0.55) status = 'failed';
    else status = 'pending';

    const createdAt = new Date(now - Math.random() * 7 * 24 * 60 * 60 * 1000);
    const completedAt = (status === 'completed' || status === 'failed')
      ? new Date(createdAt.getTime() + Math.random() * 3600000)
      : undefined;

    const retryCount = status === 'failed' ? Math.floor(Math.random() * 3) : 0;

    jobs.push({
      id: `mint_${Date.now()}_${i}`,
      master_id: `master_${i}`,
      token_id: status === 'completed' ? 10000 + i : undefined,
      artwork_title: artworkTitle,
      artist_name: artist,
      status,
      created_at: createdAt.toISOString(),
      completed_at: completedAt?.toISOString(),
      transaction_hash: (status === 'completed' || status === 'minting')
        ? `0x${Math.random().toString(16).slice(2, 66)}`
        : undefined,
      error_message: status === 'failed'
        ? 'Insufficient gas for transaction'
        : undefined,
      retry_count: retryCount,
      gas_price: (status !== 'pending') ? `${(Math.random() * 50 + 20).toFixed(2)}` : undefined,
    });
  }

  // Sort by creation date descending (newest first)
  return jobs.sort((a, b) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}
