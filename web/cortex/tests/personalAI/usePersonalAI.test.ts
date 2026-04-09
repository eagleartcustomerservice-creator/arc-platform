import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/client', () => ({
  ingest: vi.fn(),
  reason: vi.fn(),
  fetchHealth: vi.fn(),
  fetchInbox: vi.fn(),
}));

import * as mockClient from '../../lib/personalAI/client';
import { PersonalAIProvider, usePersonalAI } from '../../lib/personalAI/usePersonalAI';

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(PersonalAIProvider, null, children);

const OFFLINE_HEALTH = { online: false, ollama_available: false, active_sessions: 0, mode: 'offline' };
const ONLINE_HEALTH  = { online: true,  ollama_available: true,  active_sessions: 1, mode: 'api'     };

const CANVAS_ITEM = (overrides: Partial<import('../../lib/personalAI/client').CanvasItem> = {}): import('../../lib/personalAI/client').CanvasItem => ({
  output_id: 'out1',
  session_id: 'sess1',
  summary: 'Synthesis summary',
  formalized: 'Formalized output',
  diagram_spec: null,
  template: null,
  code_spec: null,
  card_state: 'ASSEMBLED',
  source_domains: ['WORK'],
  received_at: '2026-04-09T00:00:00Z',
  ...overrides,
});

describe('usePersonalAI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(mockClient.fetchHealth).mockResolvedValue(OFFLINE_HEALTH);
    vi.mocked(mockClient.fetchInbox).mockResolvedValue([]);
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
    await act(() => { result.current.dismissAnnouncement(); });
    expect(result.current.announcement).toBeNull();
  });

  it('fetchHealth updates health.online', async () => {
    const { result } = await setup();
    vi.mocked(mockClient.fetchHealth).mockResolvedValue(ONLINE_HEALTH);
    await act(async () => { await result.current.fetchHealth(); });
    expect(result.current.health.online).toBe(true);
  });

  describe('deleteCard', () => {
    it('removes the card with the matching id', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      const { result } = await setup();
      await act(async () => { await result.current.ingest('hi'); });
      const cardId = result.current.cards[0].id;
      await act(() => { result.current.deleteCard(cardId); });
      expect(result.current.cards).toHaveLength(0);
    });

    it('leaves other cards intact', async () => {
      vi.mocked(mockClient.ingest)
        .mockResolvedValueOnce({ session_id: 'sess1', item: { text: 'a', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 }, announcement: null })
        .mockResolvedValueOnce({ session_id: 'sess1', item: { text: 'b', domain: 'WORK',     card_state: 'RAW', confidence: 0.8 }, announcement: null });
      const { result } = await setup();
      await act(async () => {
        await result.current.ingest('a');
        await result.current.ingest('b');
      });
      const firstId = result.current.cards[0].id;
      await act(() => { result.current.deleteCard(firstId); });
      expect(result.current.cards).toHaveLength(1);
      expect(result.current.cards[0].text).toBe('b');
    });
  });

  describe('updateCard', () => {
    it('updates the text of the matching card', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'original', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      const { result } = await setup();
      await act(async () => { await result.current.ingest('original'); });
      const cardId = result.current.cards[0].id;
      await act(() => { result.current.updateCard(cardId, 'updated'); });
      expect(result.current.cards[0].text).toBe('updated');
    });

    it('is a no-op for empty string', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'original', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      const { result } = await setup();
      await act(async () => { await result.current.ingest('original'); });
      const cardId = result.current.cards[0].id;
      await act(() => { result.current.updateCard(cardId, '   '); });
      expect(result.current.cards[0].text).toBe('original');
    });
  });

  describe('commitToStoryboard', () => {
    it('moves a matching inbox item into storyboard', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      vi.mocked(mockClient.reason).mockResolvedValue({
        session_id: 'sess1', output_id: 'out1', dispatch_status: 'delivered', destination: 'personal_canvas',
      });
      vi.mocked(mockClient.fetchInbox).mockResolvedValue([CANVAS_ITEM()]);
      const { result } = await setup();
      await act(async () => { await result.current.ingest('hi'); });
      await act(async () => { await result.current.reason(); });
      expect(result.current.inbox).toHaveLength(1);
      expect(result.current.storyboard).toHaveLength(0);
      await act(() => { result.current.commitToStoryboard('out1'); });
      expect(result.current.storyboard).toHaveLength(1);
      expect(result.current.storyboard[0].output_id).toBe('out1');
    });

    it('is a no-op when output_id not found in inbox', async () => {
      const { result } = await setup();
      await act(() => { result.current.commitToStoryboard('nonexistent'); });
      expect(result.current.storyboard).toHaveLength(0);
    });
  });

  describe('reason auto-fetchInbox', () => {
    it('appends inbox items to inbox state after reason succeeds', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      vi.mocked(mockClient.reason).mockResolvedValue({
        session_id: 'sess1', output_id: 'out1', dispatch_status: 'delivered', destination: 'personal_canvas',
      });
      vi.mocked(mockClient.fetchInbox).mockResolvedValue([CANVAS_ITEM()]);
      const { result } = await setup();
      await act(async () => { await result.current.ingest('hi'); });
      expect(result.current.inbox).toHaveLength(0);
      await act(async () => { await result.current.reason(); });
      expect(result.current.inbox).toHaveLength(1);
      expect(mockClient.fetchInbox).toHaveBeenCalledTimes(1);
    });

    it('does not call fetchInbox when reason fails', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      vi.mocked(mockClient.reason).mockRejectedValue(new Error('Network error'));
      const { result } = await setup();
      await act(async () => { await result.current.ingest('hi'); });
      await act(async () => { await result.current.reason(); });
      expect(mockClient.fetchInbox).not.toHaveBeenCalled();
      expect(result.current.inbox).toHaveLength(0);
    });
  });

  describe('newSession', () => {
    it('clears sessionId and cards', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      const { result } = await setup();
      await act(async () => { await result.current.ingest('hi'); });
      expect(result.current.sessionId).toBe('sess1');
      expect(result.current.cards).toHaveLength(1);
      await act(() => { result.current.newSession(); });
      expect(result.current.sessionId).toBeNull();
      expect(result.current.cards).toHaveLength(0);
    });

    it('preserves storyboard and inbox', async () => {
      vi.mocked(mockClient.ingest).mockResolvedValue({
        session_id: 'sess1',
        item: { text: 'hi', domain: 'PERSONAL', card_state: 'RAW', confidence: 0.9 },
        announcement: null,
      });
      vi.mocked(mockClient.reason).mockResolvedValue({
        session_id: 'sess1', output_id: 'out1', dispatch_status: 'delivered', destination: 'personal_canvas',
      });
      vi.mocked(mockClient.fetchInbox).mockResolvedValue([CANVAS_ITEM()]);
      const { result } = await setup();
      await act(async () => { await result.current.ingest('hi'); });
      await act(async () => { await result.current.reason(); });
      await act(() => { result.current.commitToStoryboard('out1'); });
      expect(result.current.storyboard).toHaveLength(1);
      await act(() => { result.current.newSession(); });
      expect(result.current.storyboard).toHaveLength(1);
      expect(result.current.inbox).toHaveLength(1);
    });
  });
});

describe('fetchInbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(mockClient.fetchHealth).mockResolvedValue({ online: false, ollama_available: false, active_sessions: 0, mode: 'offline' });
    vi.mocked(mockClient.fetchInbox).mockResolvedValue([]);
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

  it('appends fetched items to inbox state', async () => {
    vi.mocked(mockClient.fetchInbox).mockResolvedValue([CANVAS_ITEM()]);
    const { result } = await setup();
    expect(result.current.inbox).toHaveLength(0);
    await act(async () => { await result.current.fetchInbox(); });
    expect(result.current.inbox).toHaveLength(1);
    expect(result.current.inbox[0].output_id).toBe('out1');
  });

  it('appends without wiping existing inbox items', async () => {
    vi.mocked(mockClient.fetchInbox)
      .mockResolvedValueOnce([CANVAS_ITEM({ output_id: 'out1' })])
      .mockResolvedValueOnce([CANVAS_ITEM({ output_id: 'out2' })]);
    const { result } = await setup();
    await act(async () => { await result.current.fetchInbox(); });
    await act(async () => { await result.current.fetchInbox(); });
    expect(result.current.inbox).toHaveLength(2);
  });
});
