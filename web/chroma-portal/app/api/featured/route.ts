import { NextResponse } from 'next/server';

/**
 * GET /api/featured
 *
 * Returns featured content items with optional filtering
 *
 * Query parameters:
 * - type: Filter by content type (master, artist, collection)
 * - status: Filter by status (active, scheduled, expired)
 * - limit: Number of items to return (default: 20, max: 100)
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type');
  const status = searchParams.get('status');
  const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100);

  try {
    // TODO: Replace with actual database queries
    let items = generateMockFeaturedContent(limit);

    // Apply filters
    if (type && type !== 'all') {
      items = items.filter(item => item.type === type);
    }

    if (status && status !== 'all') {
      items = items.filter(item => item.status === status);
    }

    return NextResponse.json({
      ok: true,
      items,
      count: items.length,
    });
  } catch (error) {
    console.error('[Featured Content API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch featured content',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock featured content for development
 * TODO: Replace with actual database queries
 */
function generateMockFeaturedContent(limit: number) {
  const types = ['master', 'artist', 'collection'] as const;
  const titles = [
    'Starry Night Collection',
    'Modern Masters Exhibition',
    'Contemporary Voices',
    'Abstract Expressions',
    'Digital Frontiers',
    'Timeless Classics',
    'Emerging Artists Showcase',
    'Renaissance Revival',
    'Pop Art Revolution',
    'Minimalist Movement'
  ];

  const artistNames = [
    'Sarah Chen', 'Marcus Williams', 'Elena Rodriguez', 'David Park',
    'Aisha Khan', 'James O\'Brien', 'Yuki Tanaka', 'Sofia Andersson'
  ];

  const items = [];
  const now = Date.now();

  for (let i = 0; i < limit; i++) {
    const type = types[Math.floor(Math.random() * types.length)];
    const title = titles[Math.floor(Math.random() * titles.length)] + ` ${i + 1}`;

    // Determine status based on dates
    const featuredAt = new Date(now - Math.random() * 60 * 24 * 60 * 60 * 1000);
    const daysUntil = Math.random() * 90;
    const featuredUntil = Math.random() > 0.3
      ? new Date(featuredAt.getTime() + daysUntil * 24 * 60 * 60 * 1000)
      : undefined;

    let status: 'active' | 'scheduled' | 'expired';
    if (!featuredUntil) {
      status = 'active';
    } else if (featuredUntil.getTime() < now) {
      status = 'expired';
    } else if (featuredAt.getTime() > now) {
      status = 'scheduled';
    } else {
      status = 'active';
    }

    // Priority 1-10, lower is higher priority
    const priority = Math.floor(Math.random() * 10) + 1;

    items.push({
      id: `featured_${Date.now()}_${i}`,
      type,
      title,
      subtitle: type === 'artist'
        ? `By ${artistNames[Math.floor(Math.random() * artistNames.length)]}`
        : type === 'collection'
        ? `${Math.floor(Math.random() * 50) + 10} artworks`
        : undefined,
      image_url: `https://placeholder.com/featured/${i}`,
      featured_at: featuredAt.toISOString(),
      featured_until: featuredUntil?.toISOString(),
      status,
      priority,
    });
  }

  // Sort by priority (lower number = higher priority)
  return items.sort((a, b) => a.priority - b.priority);
}
