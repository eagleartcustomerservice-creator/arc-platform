import { NextRequest, NextResponse } from 'next/server';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get('action') || 'now-playing';
  const res = await fetch(`${API}/music/${action}`);
  const data = await res.json();
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const { action, volume } = await req.json();
  const url = `${API}/music/${action}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: volume !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: volume !== undefined ? JSON.stringify({ volume }) : undefined,
  });
  const data = await res.json();
  return NextResponse.json(data);
}
