import { NextResponse } from 'next/server';

const SIDECAR = process.env.PERSONAL_AI_URL ?? 'http://localhost:8080';

export async function GET() {
  try {
    const res = await fetch(`${SIDECAR}/health`, { cache: 'no-store' });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ online: false, mode: 'offline', ollama_available: false, active_sessions: 0 }, { status: 200 });
  }
}
