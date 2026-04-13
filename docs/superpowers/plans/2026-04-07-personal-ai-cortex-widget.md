# Personal AI Cortex Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a clickable date/time pill to the ARC-Cortex constellation header that opens an Intelligence Dashboard popup and a fullscreen Personal Canvas modal, wired to the Enterprise Fleet FastAPI backend at `NEXT_PUBLIC_PERSONAL_AI_URL`.

**Architecture:** All new UI lives in `web/cortex/`. A `PersonalAIProvider` context wraps the authenticated shell — `DateTimeWidget` (header center), `PersonalAIPopup` (dropdown), and `PersonalCanvasModal` (fullscreen) all consume from a single shared context so session, cards, and health are never duplicated. The API client (`client.ts`) is a plain fetch-wrapper module; the React hook (`usePersonalAI.ts`) owns all state. `CortexAIShell.tsx` changes from `flex` to a 3-column CSS grid to center the widget, mounts the provider, and renders the modal as a sibling to `<main>`.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS v4, Vitest + jsdom, @testing-library/react (already at `web/node_modules/@testing-library/react`)

---

## File Map

| File | Action |
|------|--------|
| `web/cortex/lib/personalAI/client.ts` | Create — fetch wrappers for 5 FastAPI endpoints |
| `web/cortex/lib/personalAI/usePersonalAI.ts` | Create — React context + hook, health poll, all actions |
| `web/cortex/components/DateTimeWidget.tsx` | Create — clickable header pill with live time + health dot |
| `web/cortex/components/PersonalAIPopup.tsx` | Create — Intelligence Dashboard dropdown |
| `web/cortex/components/PersonalCanvasContent.tsx` | Create — card grid + dictation strip (Canvas tab body) |
| `web/cortex/components/PersonalCanvasModal.tsx` | Create — fullscreen modal shell with 5 tabs |
| `web/cortex/components/CortexAIShell.tsx` | Modify — 3-column header grid, PersonalAIProvider, DateTimeWidget, PersonalCanvasModal |
| `web/cortex/tests/personalAI/client.test.ts` | Create — 5 tests for fetch wrappers |
| `web/cortex/tests/personalAI/usePersonalAI.test.ts` | Create — 6 tests for hook actions |
| `web/cortex/.env.local` | Create — NEXT_PUBLIC_PERSONAL_AI_URL, NEXT_PUBLIC_CANVAS_URL |

---

### Task 1: API Client — fetch wrappers + tests

**Files:**
- Create: `web/cortex/lib/personalAI/client.ts`
- Test: `web/cortex/tests/personalAI/client.test.ts`

**Context:** The FastAPI backend runs at `http://localhost:8000` (dev default). Routes are `POST /personal/ingest`, `POST /personal/reason`, `GET /personal/inbox`, `GET /personal/session/{id}`, `GET /health`. Tests mock `globalThis.fetch` directly — no module mocking needed.

- [ ] **Step 1: Create the test file**

```typescript
// web/cortex/tests/personalAI/client.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ingest, reason, fetchInbox, fetchSession, fetchHealth } from '../../lib/personalAI/client';

const BASE = 'http://localhost:8000';

describe('personalAI/client', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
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
});
```

- [ ] **Step 2: Run tests — expect 5 failures (module not found)**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm test -- --reporter=verbose 2>&1 | grep -E "(PASS|FAIL|✓|✗|×|client\.test)" | head -20
```

Expected: 5 failures because `client.ts` doesn't exist yet.

- [ ] **Step 3: Create the client module**

```typescript
// web/cortex/lib/personalAI/client.ts

const BASE = (): string =>
  process.env.NEXT_PUBLIC_PERSONAL_AI_URL ?? 'http://localhost:8000';

export interface IngestResponse {
  session_id: string;
  item: {
    text: string;
    domain: string;
    card_state: string;
    confidence: number;
  };
  announcement: string | null;
}

export interface ReasonResponse {
  session_id: string;
  output_id: string;
  dispatch_status: string;
  destination: string;
}

export interface HealthResponse {
  online: boolean;
  ollama_available: boolean;
  active_sessions: number;
  mode: string;
}

export const ingest = (text: string, sessionId: string | null): Promise<IngestResponse> =>
  fetch(`${BASE()}/personal/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, session_id: sessionId ?? null }),
  }).then((r) => r.json());

export const reason = (sessionId: string): Promise<ReasonResponse> =>
  fetch(`${BASE()}/personal/reason`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  }).then((r) => r.json());

export const fetchInbox = (): Promise<unknown[]> =>
  fetch(`${BASE()}/personal/inbox`).then((r) => r.json());

export const fetchSession = (sessionId: string): Promise<unknown> =>
  fetch(`${BASE()}/personal/session/${sessionId}`).then((r) => r.json());

export const fetchHealth = (): Promise<HealthResponse> =>
  fetch(`${BASE()}/health`).then((r) => r.json());
```

- [ ] **Step 4: Run tests — expect 5 passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm test -- --reporter=verbose 2>&1 | grep -E "(PASS|FAIL|✓|✗|×|client\.test)" | head -20
```

Expected: 5 passing tests.

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/lib/personalAI/client.ts web/cortex/tests/personalAI/client.test.ts
git commit -m "feat(cortex): add Personal AI API client with 5 fetch wrappers"
```

---

### Task 2: State Provider — usePersonalAI hook + tests

**Files:**
- Create: `web/cortex/lib/personalAI/usePersonalAI.ts`
- Test: `web/cortex/tests/personalAI/usePersonalAI.test.ts`

**Context:** `PersonalAIProvider` mounts a 30-second health poll via `setInterval`. Tests use `vi.useFakeTimers()` to prevent the interval from interfering. The `sessionId` is tracked in both a ref (for use inside async callbacks to avoid stale closures) and state (for rendering). Tests use `renderHook` with the provider as a wrapper.

- [ ] **Step 1: Create the test file**

```typescript
// web/cortex/tests/personalAI/usePersonalAI.test.ts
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
```

- [ ] **Step 2: Run tests — expect 6 failures (module not found)**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm test -- --reporter=verbose 2>&1 | grep -E "(PASS|FAIL|✓|✗|×|usePersonalAI)" | head -20
```

Expected: 6 failures.

- [ ] **Step 3: Create the hook module**

```typescript
// web/cortex/lib/personalAI/usePersonalAI.ts
'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import * as client from './client';
import type { HealthResponse } from './client';

export interface PyramidCard {
  id: string;
  text: string;
  domain: string;
  card_state: string;
  confidence: number;
}

export type PersonalAIHealth = HealthResponse;

export interface PersonalAIState {
  sessionId: string | null;
  cards: PyramidCard[];
  announcement: string | null;
  health: PersonalAIHealth;
  canvasOpen: boolean;
  ingest: (text: string) => Promise<void>;
  reason: () => Promise<void>;
  fetchHealth: () => Promise<void>;
  dismissAnnouncement: () => void;
  openCanvas: () => void;
  closeCanvas: () => void;
}

const DEFAULT_HEALTH: PersonalAIHealth = {
  online: false,
  ollama_available: false,
  active_sessions: 0,
  mode: 'offline',
};

const Context = createContext<PersonalAIState | null>(null);

export function PersonalAIProvider({ children }: { children: ReactNode }) {
  const [sessionId, setSessionId]     = useState<string | null>(null);
  const [cards, setCards]             = useState<PyramidCard[]>([]);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [health, setHealth]           = useState<PersonalAIHealth>(DEFAULT_HEALTH);
  const [canvasOpen, setCanvasOpen]   = useState(false);
  const sessionIdRef                  = useRef<string | null>(null);

  const fetchHealthFn = useCallback(async () => {
    try {
      const data = await client.fetchHealth();
      setHealth(data);
    } catch {
      setHealth((h) => ({ ...h, online: false }));
    }
  }, []);

  useEffect(() => {
    fetchHealthFn();
    const id = setInterval(fetchHealthFn, 30_000);
    return () => clearInterval(id);
  }, [fetchHealthFn]);

  const ingestFn = useCallback(async (text: string) => {
    const data = await client.ingest(text, sessionIdRef.current);
    if (data.session_id && !sessionIdRef.current) {
      sessionIdRef.current = data.session_id;
      setSessionId(data.session_id);
    }
    const item = data.item;
    setCards((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        text: item.text,
        domain: item.domain,
        card_state: item.card_state,
        confidence: item.confidence,
      },
    ]);
    if (data.announcement) {
      setAnnouncement(data.announcement);
    }
  }, []);

  const reasonFn = useCallback(async () => {
    if (!sessionIdRef.current) return;
    await client.reason(sessionIdRef.current);
    setAnnouncement(null);
  }, []);

  const value: PersonalAIState = {
    sessionId,
    cards,
    announcement,
    health,
    canvasOpen,
    ingest: ingestFn,
    reason: reasonFn,
    fetchHealth: fetchHealthFn,
    dismissAnnouncement: () => setAnnouncement(null),
    openCanvas:          () => setCanvasOpen(true),
    closeCanvas:         () => setCanvasOpen(false),
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePersonalAI(): PersonalAIState {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('usePersonalAI must be used within PersonalAIProvider');
  return ctx;
}
```

- [ ] **Step 4: Run tests — expect 11 passing (5 client + 6 hook)**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm test -- --reporter=verbose 2>&1 | grep -E "(PASS|FAIL|✓|✗|×|personalAI)" | head -25
```

Expected: 11 passing, 0 failing.

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/lib/personalAI/usePersonalAI.ts web/cortex/tests/personalAI/usePersonalAI.test.ts
git commit -m "feat(cortex): add PersonalAI context provider and hook with 6 tests"
```

---

### Task 3: DateTimeWidget

**Files:**
- Create: `web/cortex/components/DateTimeWidget.tsx`

**Context:** Replaces the existing time button in `CortexAIShell`. Shows live time (1s tick), short-form date, health dot colored by `health.online`, caret (▾ closed / ▴ open). Clicking toggles `PersonalAIPopup`. Closes popup on outside `mousedown` or `Escape`. `@/` resolves to `web/cortex/` via `tsconfig.json` paths (`"@/*": ["./*"]`).

- [ ] **Step 1: Create the component**

```tsx
// web/cortex/components/DateTimeWidget.tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import { PersonalAIPopup } from './PersonalAIPopup';

export function DateTimeWidget() {
  const { health } = usePersonalAI();
  const [now, setNow]   = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const containerRef    = useRef<HTMLDivElement>(null);

  // Live clock — 1 s tick
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Outside-click + Escape close
  useEffect(() => {
    if (!open) return;
    const onMouse = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown',   onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown',   onKey);
    };
  }, [open]);

  const h    = now.getHours() % 12 || 12;
  const m    = String(now.getMinutes()).padStart(2, '0');
  const s    = String(now.getSeconds()).padStart(2, '0');
  const ampm = now.getHours() >= 12 ? 'PM' : 'AM';
  const mon  = now.toLocaleString('en-US', { month: 'short' });
  const day  = now.getDate();

  return (
    <div ref={containerRef} className="relative flex justify-center">
      <button
        onClick={() => setOpen((o) => !o)}
        className={[
          'flex items-center gap-2 rounded-full border border-white/10 bg-white/5',
          'px-3 py-1 font-mono text-[12px] tabular-nums text-arc-text-1',
          'hover:bg-white/10 transition-colors',
          open ? 'ring-1 ring-cyan-500/40' : '',
        ].join(' ')}
      >
        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${health.online ? 'bg-emerald-400' : 'bg-amber-400'}`} />
        <span className="tracking-widest">{h}:{m}:{s} {ampm}</span>
        <span className="text-arc-text-3">{mon} {day}</span>
        <span className="text-arc-text-3 text-[10px]">{open ? '▴' : '▾'}</span>
      </button>

      {open && <PersonalAIPopup onClose={() => setOpen(false)} />}
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex
npx tsc --noEmit 2>&1 | grep -E "error TS" | head -20
```

Expected: Any errors are about the not-yet-created `PersonalAIPopup` (fine at this step). Zero errors from `DateTimeWidget.tsx` itself.

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/DateTimeWidget.tsx
git commit -m "feat(cortex): add DateTimeWidget — live clock pill with health dot"
```

---

### Task 4: PersonalAIPopup

**Files:**
- Create: `web/cortex/components/PersonalAIPopup.tsx`

**Context:** Absolutely-positioned dropdown below `DateTimeWidget`, horizontally centered via `left: 50%; transform: translateX(-50%)`. Sections: header row (time + mode + session ID), optional announcement banner with "Reason now" + "Dismiss", quick-capture textarea (1.5 s debounce → ingest, clears field), 3-tile stats row (total cards / verified / health status), footer ("Reason ↻" left, "Open Canvas →" right). "Open Canvas →" calls `openCanvas()` then `onClose()`.

- [ ] **Step 1: Create the component**

```tsx
// web/cortex/components/PersonalAIPopup.tsx
'use client';

import { useRef, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';

interface Props { onClose: () => void; }

export function PersonalAIPopup({ onClose }: Props) {
  const {
    sessionId, cards, announcement, health,
    ingest, reason, dismissAnnouncement, openCanvas,
  } = usePersonalAI();

  const [draft, setDraft]   = useState('');
  const debounceRef         = useRef<ReturnType<typeof setTimeout> | null>(null);
  const now                 = new Date();
  const h                   = now.getHours() % 12 || 12;
  const m                   = String(now.getMinutes()).padStart(2, '0');
  const ampm                = now.getHours() >= 12 ? 'PM' : 'AM';
  const verifiedCount       = cards.filter((c) => c.card_state === 'VERIFIED').length;

  const handleCapture = (value: string) => {
    setDraft(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!value.trim()) return;
    const captured = value; // avoid stale event reference
    debounceRef.current = setTimeout(async () => {
      await ingest(captured);
      setDraft('');
    }, 1500);
  };

  const handleOpenCanvas = () => {
    openCanvas();
    onClose();
  };

  return (
    <div
      className="absolute top-full mt-2 z-50 w-[380px] rounded-xl border border-white/10 bg-[#0E0F14]/95 shadow-2xl backdrop-blur-xl overflow-hidden"
      style={{ left: '50%', transform: 'translateX(-50%)' }}
    >
      {/* Header row */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <span className="font-mono text-xl tabular-nums text-arc-text-1">{h}:{m} {ampm}</span>
        <div className="flex items-center gap-2 text-[11px] text-arc-text-3">
          <span className="uppercase tracking-widest">{health.mode}</span>
          {sessionId && (
            <span className="font-mono text-arc-text-2">{sessionId.slice(0, 8)}</span>
          )}
        </div>
      </div>

      {/* Announcement banner */}
      {announcement && (
        <div className="mx-3 mb-2 rounded-lg border border-yellow-500/30 bg-yellow-950/40 px-3 py-2">
          <p className="text-[12px] text-yellow-200/90">{announcement}</p>
          <div className="mt-1.5 flex gap-3">
            <button
              onClick={async () => { await reason(); }}
              className="text-[11px] text-yellow-400 hover:text-yellow-300 transition-colors"
            >
              Reason now
            </button>
            <button
              onClick={dismissAnnouncement}
              className="text-[11px] text-arc-text-3 hover:text-arc-text-2 transition-colors"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Quick capture */}
      <div className="px-3 pb-2">
        <textarea
          value={draft}
          onChange={(e) => handleCapture(e.target.value)}
          placeholder="Capture a thought…"
          rows={2}
          className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors"
        />
      </div>

      {/* Stats row */}
      <div className="mx-3 mb-3 grid grid-cols-3 gap-2">
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-white/5 py-2">
          <span className="text-lg font-semibold tabular-nums text-arc-gold-1">{cards.length}</span>
          <span className="text-[9px] uppercase tracking-widest text-arc-text-3">Cards</span>
        </div>
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-white/5 py-2">
          <span className="text-lg font-semibold tabular-nums text-cyan-400">{verifiedCount}</span>
          <span className="text-[9px] uppercase tracking-widest text-arc-text-3">Verified</span>
        </div>
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-white/5 py-2">
          <span className={`h-2.5 w-2.5 rounded-full mt-1 mb-0.5 ${health.online ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span className="text-[9px] uppercase tracking-widest text-arc-text-3">
            {health.online ? 'Live' : 'Offline'}
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-white/10 px-3 py-2">
        <button
          onClick={async () => { await reason(); }}
          disabled={!sessionId}
          className="text-[11px] text-arc-text-2 hover:text-arc-text-1 disabled:opacity-40 transition-colors"
        >
          Reason ↻
        </button>
        <button
          onClick={handleOpenCanvas}
          className="text-[11px] text-cyan-400 hover:text-cyan-300 transition-colors"
        >
          Open Canvas →
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex
npx tsc --noEmit 2>&1 | grep -E "error TS" | head -20
```

Expected: Any errors are about not-yet-created `PersonalCanvasModal` / `PersonalCanvasContent`. Zero errors from `PersonalAIPopup.tsx` itself.

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/PersonalAIPopup.tsx
git commit -m "feat(cortex): add PersonalAIPopup — Intelligence Dashboard dropdown"
```

---

### Task 5: PersonalCanvasContent

**Files:**
- Create: `web/cortex/components/PersonalCanvasContent.tsx`

**Context:** Fills the Canvas tab of `PersonalCanvasModal`. Card grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`) renders one `PyramidCard` per item in `cards[]`. Empty state shows centered text. Dictation strip is pinned at bottom with 1.5 s debounce → `ingest()`, plus a "Reason" button with a badge showing `cards.length`.

Card border colors by `card_state`:
| State | Class |
|-------|-------|
| RAW | `border-white/20` |
| SORTED | `border-blue-500` |
| VERIFIED | `border-green-500` |
| QUARANTINED | `border-amber-500` |
| LINKED | `border-teal-500` |
| ASSEMBLED | `border-yellow-400` |
| INTERACTIVE | `border-purple-500` |

- [ ] **Step 1: Create the component**

```tsx
// web/cortex/components/PersonalCanvasContent.tsx
'use client';

import { useRef, useState } from 'react';
import { usePersonalAI, type PyramidCard } from '@/lib/personalAI/usePersonalAI';

const STATE_BORDER: Record<string, string> = {
  RAW:          'border-white/20',
  SORTED:       'border-blue-500',
  VERIFIED:     'border-green-500',
  QUARANTINED:  'border-amber-500',
  LINKED:       'border-teal-500',
  ASSEMBLED:    'border-yellow-400',
  INTERACTIVE:  'border-purple-500',
};

function CardItem({ card }: { card: PyramidCard }) {
  const border = STATE_BORDER[card.card_state] ?? 'border-white/20';
  return (
    <div className={`rounded-lg border ${border} bg-white/5 p-3`}>
      <p className="text-[12px] text-arc-text-1 leading-relaxed">{card.text}</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-[9px] uppercase tracking-widest text-arc-text-3">{card.domain}</span>
        <span className="text-[9px] uppercase tracking-widest text-arc-text-3">{card.card_state}</span>
        <span className="ml-auto text-[9px] text-arc-text-3 tabular-nums">
          {Math.round(card.confidence * 100)}%
        </span>
      </div>
    </div>
  );
}

export function PersonalCanvasContent() {
  const { cards, ingest, reason } = usePersonalAI();
  const [draft, setDraft]         = useState('');
  const debounceRef               = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCapture = (value: string) => {
    setDraft(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!value.trim()) return;
    const captured = value;
    debounceRef.current = setTimeout(async () => {
      await ingest(captured);
      setDraft('');
    }, 1500);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Card grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {cards.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-arc-text-3 text-sm">No cards yet — type something below</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => (
              <CardItem key={card.id} card={card} />
            ))}
          </div>
        )}
      </div>

      {/* Dictation strip */}
      <div className="shrink-0 border-t border-white/10 p-4 flex items-start gap-3">
        <textarea
          value={draft}
          onChange={(e) => handleCapture(e.target.value)}
          placeholder="Capture a thought — auto-submits after 1.5 s of silence"
          rows={2}
          className="flex-1 resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors"
        />
        <button
          onClick={async () => { await reason(); }}
          className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-arc-text-2 hover:text-arc-text-1 hover:bg-white/10 transition-colors shrink-0"
        >
          Reason
          {cards.length > 0 && (
            <span className="rounded-full bg-arc-gold-1/20 px-1.5 text-[9px] text-arc-gold-1 tabular-nums">
              {cards.length}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex
npx tsc --noEmit 2>&1 | grep -E "error TS" | head -20
```

Expected: Zero errors from `PersonalCanvasContent.tsx`.

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/PersonalCanvasContent.tsx
git commit -m "feat(cortex): add PersonalCanvasContent — card grid + dictation strip"
```

---

### Task 6: PersonalCanvasModal

**Files:**
- Create: `web/cortex/components/PersonalCanvasModal.tsx`

**Context:** Fullscreen overlay (`fixed inset-0 z-50`). Returns `null` when `canvasOpen` is false. Header bar shows "Personal Canvas" label, session ID (first 8 chars), health dot + mode badge, "⛶ Pop out" button (opens `NEXT_PUBLIC_CANVAS_URL ?? 'http://localhost:5173'`), and "✕" close. Tab bar has 5 tabs: Canvas (renders `PersonalCanvasContent`), Calendar/Storyboard/Finance/Routine (each renders a stub). Closes on `Escape` keydown. Does NOT close on outside click (fullscreen — no "outside").

- [ ] **Step 1: Create the component**

```tsx
// web/cortex/components/PersonalCanvasModal.tsx
'use client';

import { useEffect, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import { PersonalCanvasContent } from './PersonalCanvasContent';

type Tab = 'canvas' | 'calendar' | 'storyboard' | 'finance' | 'routine';

const TABS: { id: Tab; label: string; warn?: boolean }[] = [
  { id: 'canvas',     label: 'Canvas'     },
  { id: 'calendar',   label: 'Calendar'   },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'finance',    label: 'Finance',   warn: true },
  { id: 'routine',    label: 'Routine',   warn: true },
];

function StubTab({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 border border-white/10 rounded-lg">
      <p className="text-white/40 text-sm">Phase 8 — {name}</p>
    </div>
  );
}

export function PersonalCanvasModal() {
  const { canvasOpen, closeCanvas, sessionId, health } = usePersonalAI();
  const [activeTab, setActiveTab] = useState<Tab>('canvas');

  useEffect(() => {
    if (!canvasOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCanvas(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [canvasOpen, closeCanvas]);

  if (!canvasOpen) return null;

  const canvasUrl =
    process.env.NEXT_PUBLIC_CANVAS_URL ?? 'http://localhost:5173';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0E0F14]">
      {/* Modal header bar */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-semibold text-arc-text-1 tracking-wide">
            Personal Canvas
          </span>
          {sessionId && (
            <span className="font-mono text-[11px] text-arc-text-3">
              {sessionId.slice(0, 8)}
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${health.online ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            <span className="text-[10px] uppercase tracking-widest text-arc-text-3">
              {health.mode}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => window.open(canvasUrl, '_blank')}
            className="text-[11px] text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            ⛶ Pop out
          </button>
          <button
            onClick={closeCanvas}
            className="text-[13px] text-arc-text-3 hover:text-arc-text-1 transition-colors leading-none"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex items-center border-b border-white/10 px-5 shrink-0">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={[
              'mr-4 py-2.5 text-[12px] font-medium border-b-2 transition-colors',
              activeTab === tab.id
                ? 'text-arc-gold-1 border-arc-gold-1'
                : 'text-arc-text-3 border-transparent hover:text-arc-text-2',
            ].join(' ')}
          >
            {tab.label}
            {tab.warn && <span className="ml-1 text-amber-500">⚠</span>}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-hidden p-4">
        {activeTab === 'canvas'     && <PersonalCanvasContent />}
        {activeTab === 'calendar'   && <StubTab name="Calendar"   />}
        {activeTab === 'storyboard' && <StubTab name="Storyboard" />}
        {activeTab === 'finance'    && <StubTab name="Finance"    />}
        {activeTab === 'routine'    && <StubTab name="Routine"    />}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex
npx tsc --noEmit 2>&1 | grep -E "error TS" | head -20
```

Expected: Zero errors. All four new components should now type-check cleanly.

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/PersonalCanvasModal.tsx
git commit -m "feat(cortex): add PersonalCanvasModal — fullscreen 5-tab Personal Canvas"
```

---

### Task 7: Wire CortexAIShell + env file + final verification

**Files:**
- Modify: `web/cortex/components/CortexAIShell.tsx`
- Create: `web/cortex/.env.local`

**Context:** The existing `CortexAIShell.tsx` has a time-display button with a calendar popup. That button is removed entirely — `DateTimeWidget` replaces it. The calendar popup logic (8 state vars, `CAL_MONTHS`, `calCells`, `calPrev/calNext`, the full calendar render) is all removed. The `time`/`setTime` state and its `useEffect` tick are also removed (both move into `DateTimeWidget`). The header `className` changes from `flex h-12 ... ` to use `grid grid-cols-[1fr_auto_1fr]`. `PersonalAIProvider` wraps the returned JSX. `PersonalCanvasModal` is rendered as a sibling to `<main>` (inside `PersonalAIProvider`, outside the header).

Write the entire file from scratch — do not patch:

- [ ] **Step 1: Replace CortexAIShell.tsx**

```tsx
// web/cortex/components/CortexAIShell.tsx
'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useDaylightMode } from '@arc/shared/hooks/useDaylightMode';
import { PersonalAIProvider } from '@/lib/personalAI/usePersonalAI';
import { DateTimeWidget } from './DateTimeWidget';
import { PersonalCanvasModal } from './PersonalCanvasModal';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function CortexAIShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router   = useRouter();
  const { logout, isAuthenticated, isLoading, actor } = useAuth();
  const { connected } = useEventStream({ autoConnect: true });
  const { daylight, toggle: toggleDaylight } = useDaylightMode();

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <PersonalAIProvider>
      <div className="flex h-screen flex-col overflow-hidden">
        {/* ── Thin topbar — 3-column grid ──────────────────── */}
        <header className="sticky top-0 z-[30] grid grid-cols-[1fr_auto_1fr] h-12 shrink-0 items-center border-b border-arc-border-1/50 bg-[#0E0F14]/60 backdrop-blur-xl px-4">

          {/* Left: brand */}
          <div className="flex items-center gap-2.5">
            <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display">
              ARC CORTEX
            </span>
            <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
              CONSTELLATION
            </span>
          </div>

          {/* Center: Personal AI front door */}
          <DateTimeWidget />

          {/* Right: system controls */}
          <div className="flex items-center gap-3 justify-end">
            <button
              onClick={toggleDaylight}
              title={daylight ? 'Night mode' : 'Daylight mode'}
              className="text-arc-text-3 hover:text-arc-gold-1 transition-colors"
            >
              {daylight ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>
                  <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                  <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              )}
            </button>

            {/* Status dot + identity */}
            <div className="flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${connected ? 'bg-emerald-400' : 'bg-arc-text-3'}`}
                title={connected ? 'Connected' : 'Disconnected'}
              />
              <span className="text-xs text-arc-text-2">
                {actor?.full_name || actor?.actor_person_id || '—'}
              </span>
            </div>

            <span className="h-3 w-px bg-arc-border-2" aria-hidden="true" />

            <button
              onClick={handleSignOut}
              className="text-xs text-arc-text-2 hover:text-arc-text-1 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* ── Main content ── */}
        <main id="main-content" className="flex-1 min-h-0">
          {children}
        </main>

        {/* Personal Canvas — fullscreen overlay, renders null when closed */}
        <PersonalCanvasModal />
      </div>
    </PersonalAIProvider>
  );
}
```

- [ ] **Step 2: Create the env file**

```bash
# web/cortex/.env.local
cat > /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/.env.local << 'EOF'
NEXT_PUBLIC_PERSONAL_AI_URL=http://localhost:8000
NEXT_PUBLIC_CANVAS_URL=http://localhost:5173
EOF
```

- [ ] **Step 3: Run all tests — expect 11 passing, 0 failing**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm test -- --reporter=verbose 2>&1 | tail -30
```

Expected: All passing. Look for the line "11 passed" (or total test count including pre-existing tests).

- [ ] **Step 4: Type-check cortex**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex
npx tsc --noEmit 2>&1 | grep -E "error TS" | head -20
```

Expected: Zero errors.

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/CortexAIShell.tsx web/cortex/.env.local
git commit -m "feat(cortex): wire PersonalAI widget into constellation header — DateTimeWidget + popup + canvas modal"
```
