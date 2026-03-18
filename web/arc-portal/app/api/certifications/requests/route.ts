import { NextResponse } from 'next/server';

/**
 * GET /api/certifications/requests
 *
 * Returns certification requests with optional filtering
 *
 * Query parameters:
 * - status: Filter by request status (pending, approved, rejected)
 * - limit: Number of requests to return (default: 50, max: 200)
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
    let requests = generateMockRequests(limit);

    // Apply filter
    if (status && status !== 'all') {
      requests = requests.filter(req => req.status === status);
    }

    return NextResponse.json({
      ok: true,
      requests,
      count: requests.length,
    });
  } catch (error) {
    console.error('[Certification Requests API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch certification requests',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock certification requests for development
 * TODO: Replace with actual database queries
 */
function generateMockRequests(limit: number) {
  const statuses = ['pending', 'approved', 'rejected'] as const;
  const artists = [
    'Vincent van Gogh', 'Pablo Picasso', 'Frida Kahlo', 'Leonardo da Vinci',
    'Claude Monet', 'Georgia O\'Keeffe', 'Salvador Dalí', 'Andy Warhol',
    'Yayoi Kusama', 'Banksy', 'Jean-Michel Basquiat', 'Kara Walker'
  ];
  const mediums = ['Oil on canvas', 'Acrylic', 'Watercolor', 'Mixed media', 'Digital', 'Sculpture'];

  const requests = [];
  const now = Date.now();

  for (let i = 0; i < limit; i++) {
    const artist = artists[Math.floor(Math.random() * artists.length)];
    const medium = mediums[Math.floor(Math.random() * mediums.length)];
    const year = 1900 + Math.floor(Math.random() * 124);

    // Most requests are pending
    let status: typeof statuses[number];
    const rand = Math.random();
    if (rand > 0.7) status = 'approved';
    else if (rand > 0.6) status = 'rejected';
    else status = 'pending';

    const submittedAt = new Date(now - Math.random() * 30 * 24 * 60 * 60 * 1000);

    requests.push({
      id: `cert_req_${Date.now()}_${i}`,
      master_id: `master_${i}`,
      artist_name: artist,
      artwork_title: `Untitled ${Math.floor(Math.random() * 100)}`,
      submitted_at: submittedAt.toISOString(),
      status,
      metadata: {
        dimensions: `${20 + Math.floor(Math.random() * 80)}" × ${20 + Math.floor(Math.random() * 80)}"`,
        medium,
        year: year.toString(),
      },
      images: [`image_${i}_1`, `image_${i}_2`],
    });
  }

  // Sort by submission date descending (newest first)
  return requests.sort((a, b) =>
    new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()
  );
}
