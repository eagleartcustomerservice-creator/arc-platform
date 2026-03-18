import { NextResponse } from 'next/server';

function getHealthReadyUrl() {
  const rawBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
  const baseUrl = rawBaseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
  return `${baseUrl}/health/ready`;
}

export async function GET() {
  try {
    const response = await fetch(getHealthReadyUrl(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message =
        typeof (payload as { message?: unknown }).message === 'string'
          ? (payload as { message: string }).message
          : 'Failed to fetch readiness status';
      return NextResponse.json(
        {
          ok: false,
          status: 'unhealthy',
          error: message,
        },
        { status: 503 },
      );
    }

    return NextResponse.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch health status';
    return NextResponse.json(
      {
        ok: false,
        status: 'unhealthy',
        error: message,
      },
      { status: 503 },
    );
  }
}
