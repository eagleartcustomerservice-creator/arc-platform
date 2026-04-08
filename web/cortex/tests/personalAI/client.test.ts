import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ingest, reason, fetchInbox, fetchSession, fetchHealth } from '../../lib/personalAI/client';

const BASE = 'http://localhost:8000';

describe('personalAI/client', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response);
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ingest POSTs to /personal/ingest with text and session_id', async () => {
    await ingest('hello', 'abc123');
    expect(fetchSpy).toHaveBeenCalledWith(`${BASE}/personal/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hello', session_id: 'abc123' }),
    });
  });

  it('ingest sends session_id: null when sessionId is null', async () => {
    await ingest('hello', null);
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(body.session_id).toBeNull();
  });

  it('reason POSTs to /personal/reason with session_id', async () => {
    await reason('abc123');
    expect(fetchSpy).toHaveBeenCalledWith(`${BASE}/personal/reason`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: 'abc123' }),
    });
  });

  it('fetchInbox GETs /personal/inbox', async () => {
    await fetchInbox();
    expect(fetchSpy).toHaveBeenCalledWith(`${BASE}/personal/inbox`);
  });

  it('fetchHealth GETs /health', async () => {
    await fetchHealth();
    expect(fetchSpy).toHaveBeenCalledWith(`${BASE}/health`);
  });

  it('fetchSession GETs /personal/session/:id', async () => {
    await fetchSession('abc123');
    expect(fetchSpy).toHaveBeenCalledWith(`${BASE}/personal/session/abc123`);
  });
});
