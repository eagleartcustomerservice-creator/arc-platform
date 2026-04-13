import { NextRequest, NextResponse } from 'next/server';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

async function safeJson(res: Response) {
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get('action') || 'now-playing';
  const res = await fetch(`${API}/music/${action}`);
  return NextResponse.json(await safeJson(res));
}

export async function POST(req: NextRequest) {
  const { action, volume } = await req.json();
  const url = `${API}/music/${action}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: volume !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: volume !== undefined ? JSON.stringify({ volume }) : undefined,
  });
  return NextResponse.json(await safeJson(res));
}
