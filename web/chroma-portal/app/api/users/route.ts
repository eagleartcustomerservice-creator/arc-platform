import { NextResponse } from 'next/server';

/**
 * GET /api/users
 *
 * Returns list of platform users with optional filtering
 *
 * Query parameters:
 * - identity_type: Filter by user role (artist, collector, institutional, curator, lab_technician)
 * - status: Filter by account status (active, inactive, suspended)
 * - limit: Number of users to return (default: 100, max: 500)
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const identityType = searchParams.get('identity_type');
  const status = searchParams.get('status');
  const limit = Math.min(parseInt(searchParams.get('limit') || '100'), 500);

  try {
    // TODO: Replace with actual database queries
    // For now, return mock data that simulates real users
    let users = generateMockUsers(limit);

    // Apply filters
    if (identityType && identityType !== 'all') {
      users = users.filter(user => user.identity_type === identityType);
    }

    if (status && status !== 'all') {
      users = users.filter(user => user.status === status);
    }

    return NextResponse.json({
      ok: true,
      users,
      count: users.length,
    });
  } catch (error) {
    console.error('[Users API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch users',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock users for development
 * TODO: Replace with actual database queries
 */
function generateMockUsers(limit: number) {
  const identityTypes = ['artist', 'collector', 'institutional', 'curator', 'lab_technician'] as const;
  const statuses = ['active', 'inactive', 'suspended'] as const;
  const users = [];

  const now = Date.now();

  // Sample names for variety
  const firstNames = ['Alice', 'Bob', 'Carol', 'David', 'Eve', 'Frank', 'Grace', 'Henry', 'Iris', 'Jack', 'Kate', 'Leo', 'Maria', 'Nathan', 'Olivia', 'Peter', 'Quinn', 'Rachel', 'Sam', 'Tara'];
  const lastNames = ['Anderson', 'Brown', 'Chen', 'Davis', 'Evans', 'Foster', 'Garcia', 'Harris', 'Irving', 'Jones', 'Kim', 'Lee', 'Martinez', 'Nelson', 'O\'Brien', 'Patel', 'Quinn', 'Rivera', 'Smith', 'Taylor'];

  for (let i = 0; i < limit; i++) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    const name = `${firstName} ${lastName}`;
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.com`;
    const identityType = identityTypes[Math.floor(Math.random() * identityTypes.length)];
    const status = statuses[Math.floor(Math.random() * statuses.length)];

    // Most users are active
    const actualStatus = Math.random() > 0.2 ? 'active' : status;

    // Most users are verified
    const verified = Math.random() > 0.15;

    // Created within last 6 months
    const createdAt = new Date(now - Math.random() * 180 * 24 * 60 * 60 * 1000);

    // Last login within last 30 days (if active)
    const lastLogin = actualStatus === 'active' && Math.random() > 0.1
      ? new Date(now - Math.random() * 30 * 24 * 60 * 60 * 1000)
      : undefined;

    users.push({
      id: `user_${Date.now()}_${i}`,
      email,
      name,
      identity_type: identityType,
      status: actualStatus,
      created_at: createdAt.toISOString(),
      last_login: lastLogin?.toISOString(),
      verified,
    });
  }

  // Sort by creation date descending (newest first)
  return users.sort((a, b) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}
