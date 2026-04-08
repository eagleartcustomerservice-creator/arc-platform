import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/client', () => ({
  ingest: vi.fn(),
  reason: vi.fn(),
  fetchHealth: vi.fn(),
  fetchInbox: vi.fn(),
  fetchSession: vi.fn(),
}));

import * as mockClient from '../../lib/personalAI/client';
import { PersonalAIProvider, usePersonalAI } from '../../lib/personalAI/usePersonalAI';

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(PersonalAIProvider, null, children);

const OFFLINE_HEALTH = { online: false, ollama_available: false, active_sessions: 0, mode: 'offline' };
const ONLINE_HEALTH  = { online: true,  ollama_available: true,  active_sessions: 1, mode: 'api'     };

describe('usePersonalAI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(mockClient.fetchHealth).mockResolvedValue(OFFLINE_HEALTH);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function setup() {
    const hook = renderHook(() => usePersonalAI(), { wrapper });
    await act(async () => {}); // flush mount effects (initial health poll)
    return hook;
  }

  it('ingest appends a card to cards[]', async () => {
    vi.mocked(mockClient.ingest).mockResolvedValue({
      session_id: 'sess1',
      item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
      announcement: null,
    });
    const { result } = await setup();
    await act(async () => { await result.current.ingest('hi'); });
    expect(result.current.cards).toHaveLength(1);
    expect(result.current.cards[0].text).toBe('hi');
  });

  it('ingest sets sessionId on first call', async () => {
    vi.mocked(mockClient.ingest).mockResolvedValue({
      session_id: 'sess42',
      item: { text: 'hello', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.8 },
      announcement: null,
    });
    const { result } = await setup();
    expect(result.current.sessionId).toBeNull();
    await act(async () => { await result.current.ingest('hello'); });
    expect(result.current.sessionId).toBe('sess42');
  });

  it('ingest sets announcement when server returns one', async () => {
    vi.mocked(mockClient.ingest).mockResolvedValue({
      session_id: 'sess1',
      item: { text: 'test', domain: 'WORK', card_state: 'RAW', confidence: 0.7 },
      announcement: 'You have 3 overdue items!',
    });
    const { result } = await setup();
    await act(async () => { await result.current.ingest('test'); });
    expect(result.current.announcement).toBe('You have 3 overdue items!');
  });

  it('reason clears announcement on success', async () => {
    vi.mocked(mockClient.ingest).mockResolvedValue({
      session_id: 'sess1',
      item: { text: 'test', domain: 'WORK', card_state: 'RAW', confidence: 0.7 },
      announcement: 'Alert!',
    });
    vi.mocked(mockClient.reason).mockResolvedValue({
      session_id: 'sess1',
      output_id: 'out1',
      dispatch_status: 'delivered',
      destination: 'personal_canvas',
    });
    const { result } = await setup();
    await act(async () => { await result.current.ingest('test'); });
    expect(result.current.announcement).toBe('Alert!');
    await act(async () => { await result.current.reason(); });
    expect(result.current.announcement).toBeNull();
  });

  it('dismissAnnouncement clears announcement synchronously', async () => {
    vi.mocked(mockClient.ingest).mockResolvedValue({
      session_id: 'sess1',
      item: { text: 'x', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.5 },
      announcement: 'Notice!',
    });
    const { result } = await setup();
    await act(async () => { await result.current.ingest('x'); });
    expect(result.current.announcement).toBe('Notice!');
    act(() => { result.current.dismissAnnouncement(); });
    expect(result.current.announcement).toBeNull();
  });

  it('fetchHealth updates health.online', async () => {
    const { result } = await setup();
    vi.mocked(mockClient.fetchHealth).mockResolvedValue(ONLINE_HEALTH);
    await act(async () => { await result.current.fetchHealth(); });
    expect(result.current.health.online).toBe(true);
  });
});
