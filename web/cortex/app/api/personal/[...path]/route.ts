import { NextRequest, NextResponse } from 'next/server';

const SIDECAR = process.env.PERSONAL_AI_URL ?? 'http://localhost:8080';

async function proxy(req: NextRequest, path: string[]) {
  const url = `${SIDECAR}/personal/${path.join('/')}${req.nextUrl.search}`;
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method);
  const body = hasBody ? await req.text() : undefined;

  try {
    const res = await fetch(url, {
      method: req.method,
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return data !== null
      ? NextResponse.json(data, { status: res.status })
      : new NextResponse(null, { status: res.status });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(req, path);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(req, path);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(req, path);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(req, path);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(req, path);
}
