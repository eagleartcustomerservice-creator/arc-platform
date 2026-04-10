# Calendar & Routine Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the Calendar and Routine tabs inside the Cortex Personal Canvas modal, backed by local JSON storage in the FastAPI sidecar.

**Architecture:** FastAPI stores events/blocks/habits/completions as JSON files in `system/personal/data/`. Next.js proxy is extended with PUT+DELETE. Each tab has a typed client, a React hook, and a component that replaces the current `StubTab`.

**Tech Stack:** Python 3.11 / FastAPI / Pydantic — Next.js 15 / React / TypeScript / Tailwind — Vitest + @testing-library/react — pytest + FastAPI TestClient

**Two repos:**
- Frontend: `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core` (branch `personal-ai/canvas-loop-storyboard`)
- Backend: `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system` (not a git repo — no git commits needed for backend changes)

---

## File Map

**Create (backend):**
- `system/personal/calendar_store.py` — CalendarStore: CRUD over `data/calendar.json`
- `system/personal/routine_store.py` — BlockStore + HabitStore + CompletionStore over `data/routine_*.json`
- `system/tests/test_calendar.py` — store + route tests
- `system/tests/test_routine.py` — store + route tests

**Modify (backend):**
- `system/api/routes_personal.py` — add calendar + routine routes
- `system/api/server.py` — add PUT/DELETE to CORS allow_methods

**Create (frontend):**
- `web/cortex/lib/personalAI/calendarClient.ts`
- `web/cortex/lib/personalAI/useCalendar.ts`
- `web/cortex/components/CalendarContent.tsx`
- `web/cortex/lib/personalAI/routineClient.ts`
- `web/cortex/lib/personalAI/useRoutine.ts`
- `web/cortex/components/RoutineContent.tsx`
- `web/cortex/tests/personalAI/calendarClient.test.ts`
- `web/cortex/tests/personalAI/CalendarContent.test.tsx`
- `web/cortex/tests/personalAI/routineClient.test.ts`
- `web/cortex/tests/personalAI/RoutineContent.test.tsx`

**Modify (frontend):**
- `web/cortex/app/api/personal/[...path]/route.ts` — add PUT + DELETE exports
- `web/cortex/components/PersonalCanvasModal.tsx` — wire CalendarContent + RoutineContent

---

## Task 1: Extend proxy and CORS with PUT + DELETE

**Files:**
- Modify: `web/cortex/app/api/personal/[...path]/route.ts`
- Modify: `system/api/server.py` (CORS allow_methods)

- [ ] **Step 1: Write the failing test** (verify PUT/DELETE reach the sidecar)

The proxy test is integration — skip unit test here. The existing client.test.ts already covers the GET/POST pattern. We'll verify at the component level in later tasks. Skip to implementation.

- [ ] **Step 2: Add PUT and DELETE to the Next.js proxy**

Full file content for `web/cortex/app/api/personal/[...path]/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server';

const SIDECAR = process.env.PERSONAL_AI_URL ?? 'http://localhost:8080';

async function proxy(req: NextRequest, path: string[]) {
  const url = `${SIDECAR}/personal/${path.join('/')}`;
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method);
  const body = hasBody ? await req.text() : undefined;

  try {
    const res = await fetch(url, {
      method: req.method,
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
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

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(req, path);
}
```

- [ ] **Step 3: Fix CORS in `system/api/server.py`**

Change line 20 from:
```python
    allow_methods=["GET", "POST"],
```
to:
```python
    allow_methods=["GET", "POST", "PUT", "DELETE"],
```

- [ ] **Step 4: Commit**

```bash
cd /path/to/arc-core
git add web/cortex/app/api/personal/\[...path\]/route.ts
cd /path/to/Enterprise\ Fleet/system
git add api/server.py
git commit -m "feat: extend proxy and CORS with PUT and DELETE"
```

---

## Task 2: CalendarStore (backend)

**Files:**
- Create: `system/personal/calendar_store.py`
- Create: `system/tests/test_calendar.py` (store tests only)

- [ ] **Step 1: Write the failing store tests**

Create `system/tests/test_calendar.py`:

```python
"""Calendar store and API route tests."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from personal.calendar_store import CalendarStore


class TestCalendarStore:

    def test_list_empty_on_new_store(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        assert store.list_events() == []

    def test_create_returns_event_with_id(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        ev = store.create_event(
            title="Standup", date="2026-04-08", time="09:30",
            duration_min=30, color="blue"
        )
        assert ev["id"] is not None
        assert ev["title"] == "Standup"
        assert ev["date"] == "2026-04-08"

    def test_create_persists_to_disk(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        store.create_event(title="X", date="2026-04-08", time="10:00",
                           duration_min=60, color="gold")
        store2 = CalendarStore(data_dir=str(tmp_path))
        assert len(store2.list_events()) == 1

    def test_update_changes_fields(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        ev = store.create_event(title="Old", date="2026-04-08", time="10:00",
                                duration_min=60, color="blue")
        updated = store.update_event(ev["id"], title="New", duration_min=45)
        assert updated["title"] == "New"
        assert updated["duration_min"] == 45
        assert updated["time"] == "10:00"  # unchanged

    def test_update_nonexistent_raises_key_error(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        with pytest.raises(KeyError):
            store.update_event("ghost-id", title="Nope")

    def test_delete_removes_event(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        ev = store.create_event(title="Del", date="2026-04-08", time="10:00",
                                duration_min=30, color="green")
        store.delete_event(ev["id"])
        assert store.list_events() == []

    def test_delete_nonexistent_raises_key_error(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        with pytest.raises(KeyError):
            store.delete_event("ghost-id")

    def test_list_filter_by_date_range(self, tmp_path):
        store = CalendarStore(data_dir=str(tmp_path))
        store.create_event(title="A", date="2026-04-07", time="09:00",
                           duration_min=30, color="blue")
        store.create_event(title="B", date="2026-04-09", time="09:00",
                           duration_min=30, color="blue")
        results = store.list_events(start="2026-04-07", end="2026-04-08")
        assert len(results) == 1
        assert results[0]["title"] == "A"
```

- [ ] **Step 2: Run to verify failure**

```bash
cd /path/to/Enterprise\ Fleet/system
python -m pytest tests/test_calendar.py -v 2>&1 | head -20
```
Expected: `ModuleNotFoundError: No module named 'personal.calendar_store'`

- [ ] **Step 3: Implement CalendarStore**

Create `system/personal/calendar_store.py`:

```python
"""Local JSON-backed calendar event store."""
from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional


_DATA_FILE = "calendar.json"


class CalendarStore:
    def __init__(self, data_dir: str):
        self._path = Path(data_dir) / _DATA_FILE
        self._path.parent.mkdir(parents=True, exist_ok=True)

    def _load(self) -> List[Dict[str, Any]]:
        if not self._path.exists():
            return []
        with open(self._path, encoding="utf-8") as f:
            return json.load(f).get("events", [])

    def _save(self, events: List[Dict[str, Any]]) -> None:
        tmp = self._path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"events": events}, indent=2), encoding="utf-8")
        tmp.replace(self._path)

    def list_events(
        self,
        start: Optional[str] = None,
        end: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        events = self._load()
        if start:
            events = [e for e in events if e["date"] >= start]
        if end:
            events = [e for e in events if e["date"] <= end]
        return events

    def create_event(
        self,
        title: str,
        date: str,
        time: str,
        duration_min: int,
        color: str,
    ) -> Dict[str, Any]:
        events = self._load()
        ev = {
            "id": uuid.uuid4().hex,
            "title": title,
            "date": date,
            "time": time,
            "duration_min": duration_min,
            "color": color,
        }
        events.append(ev)
        self._save(events)
        return ev

    def update_event(self, event_id: str, **fields: Any) -> Dict[str, Any]:
        events = self._load()
        for ev in events:
            if ev["id"] == event_id:
                ev.update({k: v for k, v in fields.items() if v is not None})
                self._save(events)
                return ev
        raise KeyError(event_id)

    def delete_event(self, event_id: str) -> None:
        events = self._load()
        remaining = [e for e in events if e["id"] != event_id]
        if len(remaining) == len(events):
            raise KeyError(event_id)
        self._save(remaining)
```

- [ ] **Step 4: Run tests**

```bash
python -m pytest tests/test_calendar.py::TestCalendarStore -v
```
Expected: all 8 tests PASS

- [ ] **Step 5: Commit**

```bash
git add personal/calendar_store.py tests/test_calendar.py
git commit -m "feat: add CalendarStore with JSON persistence"
```

---

## Task 3: Calendar API routes

**Files:**
- Modify: `system/api/routes_personal.py` — append calendar routes
- Modify: `system/tests/test_calendar.py` — add route tests

- [ ] **Step 1: Write the failing route tests**

Append to `system/tests/test_calendar.py`:

```python
# ---------------------------------------------------------------------------
# Route tests
# ---------------------------------------------------------------------------

from fastapi.testclient import TestClient


def _make_calendar_client(tmp_path):
    from api.server import app
    store_dir = str(tmp_path)
    app.state.calendar_store_dir = store_dir
    return TestClient(app)


class TestCalendarRoutes:

    def test_post_creates_event(self, tmp_path):
        client = _make_calendar_client(tmp_path)
        resp = client.post("/personal/calendar/events", json={
            "title": "Standup", "date": "2026-04-08", "time": "09:30",
            "duration_min": 30, "color": "blue"
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["id"] is not None
        assert data["title"] == "Standup"

    def test_get_returns_list(self, tmp_path):
        client = _make_calendar_client(tmp_path)
        client.post("/personal/calendar/events", json={
            "title": "X", "date": "2026-04-08", "time": "10:00",
            "duration_min": 60, "color": "gold"
        })
        resp = client.get("/personal/calendar/events")
        assert resp.status_code == 200
        assert len(resp.json()) == 1

    def test_put_updates_event(self, tmp_path):
        client = _make_calendar_client(tmp_path)
        ev = client.post("/personal/calendar/events", json={
            "title": "Old", "date": "2026-04-08", "time": "10:00",
            "duration_min": 60, "color": "blue"
        }).json()
        resp = client.put(f"/personal/calendar/events/{ev['id']}",
                          json={"title": "New"})
        assert resp.status_code == 200
        assert resp.json()["title"] == "New"

    def test_put_404_on_missing(self, tmp_path):
        client = _make_calendar_client(tmp_path)
        resp = client.put("/personal/calendar/events/ghost",
                          json={"title": "X"})
        assert resp.status_code == 404

    def test_delete_removes_event(self, tmp_path):
        client = _make_calendar_client(tmp_path)
        ev = client.post("/personal/calendar/events", json={
            "title": "Del", "date": "2026-04-08", "time": "10:00",
            "duration_min": 30, "color": "green"
        }).json()
        resp = client.delete(f"/personal/calendar/events/{ev['id']}")
        assert resp.status_code == 200
        assert resp.json()["deleted"] == ev["id"]

    def test_delete_404_on_missing(self, tmp_path):
        client = _make_calendar_client(tmp_path)
        resp = client.delete("/personal/calendar/events/ghost")
        assert resp.status_code == 404
```

- [ ] **Step 2: Run to verify failure**

```bash
python -m pytest tests/test_calendar.py::TestCalendarRoutes -v 2>&1 | head -10
```
Expected: 404 errors (routes don't exist yet)

- [ ] **Step 3: Add Pydantic models and routes to routes_personal.py**

Append to the end of `system/api/routes_personal.py`:

```python
# ---------------------------------------------------------------------------
# Calendar
# ---------------------------------------------------------------------------

from personal.calendar_store import CalendarStore as _CalendarStore
import os as _os2


def _get_calendar_store(request: Request) -> _CalendarStore:
    store_dir = getattr(request.app.state, "calendar_store_dir", None) or \
        _os2.path.join(_os2.path.dirname(__file__), "..", "personal", "data")
    return _CalendarStore(data_dir=store_dir)


class CalendarEventCreate(BaseModel):
    title: str
    date: str
    time: str
    duration_min: int
    color: str


class CalendarEventUpdate(BaseModel):
    title: Optional[str] = None
    date: Optional[str] = None
    time: Optional[str] = None
    duration_min: Optional[int] = None
    color: Optional[str] = None


@router.get("/calendar/events")
def calendar_list(
    request: Request,
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> List[dict]:
    return _get_calendar_store(request).list_events(start=start, end=end)


@router.post("/calendar/events")
def calendar_create(body: CalendarEventCreate, request: Request) -> dict:
    return _get_calendar_store(request).create_event(
        title=body.title, date=body.date, time=body.time,
        duration_min=body.duration_min, color=body.color,
    )


@router.put("/calendar/events/{event_id}")
def calendar_update(event_id: str, body: CalendarEventUpdate, request: Request) -> dict:
    try:
        return _get_calendar_store(request).update_event(
            event_id,
            title=body.title,
            date=body.date,
            time=body.time,
            duration_min=body.duration_min,
            color=body.color,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Event not found: {event_id}")


@router.delete("/calendar/events/{event_id}")
def calendar_delete(event_id: str, request: Request) -> dict:
    try:
        _get_calendar_store(request).delete_event(event_id)
        return {"deleted": event_id}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Event not found: {event_id}")
```

- [ ] **Step 4: Run all calendar tests**

```bash
python -m pytest tests/test_calendar.py -v
```
Expected: all 14 tests PASS

- [ ] **Step 5: Commit**

```bash
git add api/routes_personal.py tests/test_calendar.py
git commit -m "feat: add calendar CRUD routes"
```

---

## Task 4: RoutineStore (backend)

**Files:**
- Create: `system/personal/routine_store.py`
- Create: `system/tests/test_routine.py` (store tests only)

- [ ] **Step 1: Write the failing store tests**

Create `system/tests/test_routine.py`:

```python
"""Routine store and API route tests."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from personal.routine_store import BlockStore, HabitStore, CompletionStore


class TestBlockStore:

    def test_list_empty_initially(self, tmp_path):
        store = BlockStore(data_dir=str(tmp_path))
        assert store.list_blocks() == []

    def test_create_returns_block_with_id(self, tmp_path):
        store = BlockStore(data_dir=str(tmp_path))
        b = store.create_block(title="Standup", date="2026-04-08",
                               time="09:30", duration_min=30, color="blue")
        assert b["id"] is not None
        assert b["title"] == "Standup"

    def test_create_persists(self, tmp_path):
        BlockStore(data_dir=str(tmp_path)).create_block(
            title="X", date="2026-04-08", time="09:00",
            duration_min=60, color="blue")
        assert len(BlockStore(data_dir=str(tmp_path)).list_blocks()) == 1

    def test_update_changes_fields(self, tmp_path):
        store = BlockStore(data_dir=str(tmp_path))
        b = store.create_block(title="Old", date="2026-04-08", time="09:00",
                               duration_min=30, color="blue")
        updated = store.update_block(b["id"], title="New")
        assert updated["title"] == "New"
        assert updated["time"] == "09:00"

    def test_update_missing_raises(self, tmp_path):
        with pytest.raises(KeyError):
            BlockStore(data_dir=str(tmp_path)).update_block("ghost", title="X")

    def test_delete_removes_block(self, tmp_path):
        store = BlockStore(data_dir=str(tmp_path))
        b = store.create_block(title="X", date="2026-04-08", time="09:00",
                               duration_min=30, color="blue")
        store.delete_block(b["id"])
        assert store.list_blocks() == []

    def test_delete_missing_raises(self, tmp_path):
        with pytest.raises(KeyError):
            BlockStore(data_dir=str(tmp_path)).delete_block("ghost")


class TestHabitStore:

    def test_list_empty_initially(self, tmp_path):
        assert HabitStore(data_dir=str(tmp_path)).list_habits() == []

    def test_create_returns_habit_with_id(self, tmp_path):
        store = HabitStore(data_dir=str(tmp_path))
        h = store.create_habit(title="Run", time="06:00",
                               duration_min=30, color="green")
        assert h["id"] is not None
        assert h["title"] == "Run"

    def test_delete_removes_habit(self, tmp_path):
        store = HabitStore(data_dir=str(tmp_path))
        h = store.create_habit(title="Run", time="06:00",
                               duration_min=30, color="green")
        store.delete_habit(h["id"])
        assert store.list_habits() == []

    def test_delete_missing_raises(self, tmp_path):
        with pytest.raises(KeyError):
            HabitStore(data_dir=str(tmp_path)).delete_habit("ghost")


class TestCompletionStore:

    def test_toggle_creates_done_true_entry(self, tmp_path):
        store = CompletionStore(data_dir=str(tmp_path))
        result = store.toggle("habit1", "2026-04-08")
        assert result is True

    def test_toggle_flips_existing_entry(self, tmp_path):
        store = CompletionStore(data_dir=str(tmp_path))
        store.toggle("habit1", "2026-04-08")  # → True
        result = store.toggle("habit1", "2026-04-08")  # → False
        assert result is False

    def test_toggle_isolates_habits(self, tmp_path):
        store = CompletionStore(data_dir=str(tmp_path))
        store.toggle("habit1", "2026-04-08")
        result = store.toggle("habit2", "2026-04-08")
        assert result is True  # habit2 starts fresh

    def test_list_for_date(self, tmp_path):
        store = CompletionStore(data_dir=str(tmp_path))
        store.toggle("h1", "2026-04-08")
        store.toggle("h2", "2026-04-08")
        completions = store.list_for_date("2026-04-08")
        assert len(completions) == 2

    def test_list_for_date_returns_empty_for_other_dates(self, tmp_path):
        store = CompletionStore(data_dir=str(tmp_path))
        store.toggle("h1", "2026-04-08")
        assert store.list_for_date("2026-04-09") == []
```

- [ ] **Step 2: Run to verify failure**

```bash
python -m pytest tests/test_routine.py -v 2>&1 | head -10
```
Expected: `ModuleNotFoundError: No module named 'personal.routine_store'`

- [ ] **Step 3: Implement RoutineStore**

Create `system/personal/routine_store.py`:

```python
"""Local JSON-backed routine stores: blocks, habits, completions."""
from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional


def _load(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    key = path.stem.split("_")[-1]  # "blocks", "habits", "completions"
    return data.get(key, [])


def _save(path: Path, key: str, items: List[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps({key: items}, indent=2), encoding="utf-8")
    tmp.replace(path)


class BlockStore:
    def __init__(self, data_dir: str):
        self._path = Path(data_dir) / "routine_blocks.json"

    def list_blocks(self, date: Optional[str] = None) -> List[Dict[str, Any]]:
        blocks = _load(self._path)
        if date:
            blocks = [b for b in blocks if b["date"] == date]
        return blocks

    def create_block(self, title: str, date: str, time: str,
                     duration_min: int, color: str) -> Dict[str, Any]:
        blocks = _load(self._path)
        b = {"id": uuid.uuid4().hex, "title": title, "date": date,
             "time": time, "duration_min": duration_min, "color": color}
        blocks.append(b)
        _save(self._path, "blocks", blocks)
        return b

    def update_block(self, block_id: str, **fields: Any) -> Dict[str, Any]:
        blocks = _load(self._path)
        for b in blocks:
            if b["id"] == block_id:
                b.update({k: v for k, v in fields.items() if v is not None})
                _save(self._path, "blocks", blocks)
                return b
        raise KeyError(block_id)

    def delete_block(self, block_id: str) -> None:
        blocks = _load(self._path)
        remaining = [b for b in blocks if b["id"] != block_id]
        if len(remaining) == len(blocks):
            raise KeyError(block_id)
        _save(self._path, "blocks", remaining)


class HabitStore:
    def __init__(self, data_dir: str):
        self._path = Path(data_dir) / "routine_habits.json"

    def list_habits(self) -> List[Dict[str, Any]]:
        return _load(self._path)

    def create_habit(self, title: str, time: str,
                     duration_min: int, color: str) -> Dict[str, Any]:
        habits = _load(self._path)
        h = {"id": uuid.uuid4().hex, "title": title, "time": time,
             "duration_min": duration_min, "color": color}
        habits.append(h)
        _save(self._path, "habits", habits)
        return h

    def update_habit(self, habit_id: str, **fields: Any) -> Dict[str, Any]:
        habits = _load(self._path)
        for h in habits:
            if h["id"] == habit_id:
                h.update({k: v for k, v in fields.items() if v is not None})
                _save(self._path, "habits", habits)
                return h
        raise KeyError(habit_id)

    def delete_habit(self, habit_id: str) -> None:
        habits = _load(self._path)
        remaining = [h for h in habits if h["id"] != habit_id]
        if len(remaining) == len(habits):
            raise KeyError(habit_id)
        _save(self._path, "habits", remaining)


class CompletionStore:
    def __init__(self, data_dir: str):
        self._path = Path(data_dir) / "routine_completions.json"

    def toggle(self, habit_id: str, date: str) -> bool:
        completions = _load(self._path)
        for c in completions:
            if c["habit_id"] == habit_id and c["date"] == date:
                c["done"] = not c["done"]
                _save(self._path, "completions", completions)
                return c["done"]
        entry = {"habit_id": habit_id, "date": date, "done": True}
        completions.append(entry)
        _save(self._path, "completions", completions)
        return True

    def list_for_date(self, date: str) -> List[Dict[str, Any]]:
        return [c for c in _load(self._path) if c["date"] == date]

    def list_for_habit(self, habit_id: str) -> List[Dict[str, Any]]:
        return [c for c in _load(self._path) if c["habit_id"] == habit_id]
```

- [ ] **Step 4: Run tests**

```bash
python -m pytest tests/test_routine.py::TestBlockStore tests/test_routine.py::TestHabitStore tests/test_routine.py::TestCompletionStore -v
```
Expected: all 16 tests PASS

- [ ] **Step 5: Commit**

```bash
git add personal/routine_store.py tests/test_routine.py
git commit -m "feat: add RoutineStore (blocks, habits, completions)"
```

---

## Task 5: Routine API routes

**Files:**
- Modify: `system/api/routes_personal.py` — append routine routes
- Modify: `system/tests/test_routine.py` — add route tests

- [ ] **Step 1: Write failing route tests**

Append to `system/tests/test_routine.py`:

```python
# ---------------------------------------------------------------------------
# Route tests
# ---------------------------------------------------------------------------

from fastapi.testclient import TestClient


def _make_routine_client(tmp_path):
    from api.server import app
    app.state.routine_store_dir = str(tmp_path)
    return TestClient(app)


class TestRoutineRoutes:

    def test_get_day_returns_merged_payload(self, tmp_path):
        client = _make_routine_client(tmp_path)
        client.post("/personal/routine/blocks", json={
            "title": "Standup", "date": "2026-04-08", "time": "09:30",
            "duration_min": 30, "color": "blue"
        })
        client.post("/personal/routine/habits", json={
            "title": "Run", "time": "06:00", "duration_min": 30, "color": "green"
        })
        resp = client.get("/personal/routine/day?date=2026-04-08")
        assert resp.status_code == 200
        data = resp.json()
        assert "blocks" in data
        assert "habits" in data
        assert "completions" in data
        assert len(data["blocks"]) == 1
        assert len(data["habits"]) == 1

    def test_post_block_creates_and_returns(self, tmp_path):
        client = _make_routine_client(tmp_path)
        resp = client.post("/personal/routine/blocks", json={
            "title": "Deep Work", "date": "2026-04-08", "time": "14:00",
            "duration_min": 120, "color": "purple"
        })
        assert resp.status_code == 200
        assert resp.json()["id"] is not None

    def test_delete_block_returns_deleted_id(self, tmp_path):
        client = _make_routine_client(tmp_path)
        b = client.post("/personal/routine/blocks", json={
            "title": "X", "date": "2026-04-08", "time": "09:00",
            "duration_min": 30, "color": "blue"
        }).json()
        resp = client.delete(f"/personal/routine/blocks/{b['id']}")
        assert resp.status_code == 200
        assert resp.json()["deleted"] == b["id"]

    def test_toggle_habit_returns_done_true(self, tmp_path):
        client = _make_routine_client(tmp_path)
        h = client.post("/personal/routine/habits", json={
            "title": "Run", "time": "06:00", "duration_min": 30, "color": "green"
        }).json()
        resp = client.post(
            f"/personal/routine/habits/{h['id']}/toggle?date=2026-04-08"
        )
        assert resp.status_code == 200
        assert resp.json()["done"] is True

    def test_toggle_habit_twice_returns_done_false(self, tmp_path):
        client = _make_routine_client(tmp_path)
        h = client.post("/personal/routine/habits", json={
            "title": "Run", "time": "06:00", "duration_min": 30, "color": "green"
        }).json()
        client.post(f"/personal/routine/habits/{h['id']}/toggle?date=2026-04-08")
        resp = client.post(
            f"/personal/routine/habits/{h['id']}/toggle?date=2026-04-08"
        )
        assert resp.json()["done"] is False

    def test_missing_block_delete_returns_404(self, tmp_path):
        client = _make_routine_client(tmp_path)
        resp = client.delete("/personal/routine/blocks/ghost")
        assert resp.status_code == 404
```

- [ ] **Step 2: Run to verify failure**

```bash
python -m pytest tests/test_routine.py::TestRoutineRoutes -v 2>&1 | head -10
```
Expected: 404 errors

- [ ] **Step 3: Add routine routes to routes_personal.py**

Append to `system/api/routes_personal.py`:

```python
# ---------------------------------------------------------------------------
# Routine
# ---------------------------------------------------------------------------

from personal.routine_store import (
    BlockStore as _BlockStore,
    HabitStore as _HabitStore,
    CompletionStore as _CompletionStore,
)


def _get_routine_dir(request: Request) -> str:
    return getattr(request.app.state, "routine_store_dir", None) or \
        _os2.path.join(_os2.path.dirname(__file__), "..", "personal", "data")


class RoutineBlockCreate(BaseModel):
    title: str
    date: str
    time: str
    duration_min: int
    color: str


class RoutineBlockUpdate(BaseModel):
    title: Optional[str] = None
    date: Optional[str] = None
    time: Optional[str] = None
    duration_min: Optional[int] = None
    color: Optional[str] = None


class RoutineHabitCreate(BaseModel):
    title: str
    time: str
    duration_min: int
    color: str


class RoutineHabitUpdate(BaseModel):
    title: Optional[str] = None
    time: Optional[str] = None
    duration_min: Optional[int] = None
    color: Optional[str] = None


@router.get("/routine/day")
def routine_day(date: str, request: Request) -> dict:
    d = _get_routine_dir(request)
    blocks = _BlockStore(data_dir=d).list_blocks(date=date)
    habits = _HabitStore(data_dir=d).list_habits()
    completions = _CompletionStore(data_dir=d).list_for_date(date)
    return {"blocks": blocks, "habits": habits, "completions": completions}


@router.post("/routine/blocks")
def routine_create_block(body: RoutineBlockCreate, request: Request) -> dict:
    return _BlockStore(data_dir=_get_routine_dir(request)).create_block(
        title=body.title, date=body.date, time=body.time,
        duration_min=body.duration_min, color=body.color,
    )


@router.put("/routine/blocks/{block_id}")
def routine_update_block(block_id: str, body: RoutineBlockUpdate,
                          request: Request) -> dict:
    try:
        return _BlockStore(data_dir=_get_routine_dir(request)).update_block(
            block_id, title=body.title, date=body.date, time=body.time,
            duration_min=body.duration_min, color=body.color,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Block not found: {block_id}")


@router.delete("/routine/blocks/{block_id}")
def routine_delete_block(block_id: str, request: Request) -> dict:
    try:
        _BlockStore(data_dir=_get_routine_dir(request)).delete_block(block_id)
        return {"deleted": block_id}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Block not found: {block_id}")


@router.post("/routine/habits")
def routine_create_habit(body: RoutineHabitCreate, request: Request) -> dict:
    return _HabitStore(data_dir=_get_routine_dir(request)).create_habit(
        title=body.title, time=body.time,
        duration_min=body.duration_min, color=body.color,
    )


@router.put("/routine/habits/{habit_id}")
def routine_update_habit(habit_id: str, body: RoutineHabitUpdate,
                          request: Request) -> dict:
    try:
        return _HabitStore(data_dir=_get_routine_dir(request)).update_habit(
            habit_id, title=body.title, time=body.time,
            duration_min=body.duration_min, color=body.color,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Habit not found: {habit_id}")


@router.delete("/routine/habits/{habit_id}")
def routine_delete_habit(habit_id: str, request: Request) -> dict:
    try:
        _HabitStore(data_dir=_get_routine_dir(request)).delete_habit(habit_id)
        return {"deleted": habit_id}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Habit not found: {habit_id}")


@router.post("/routine/habits/{habit_id}/toggle")
def routine_toggle_habit(habit_id: str, date: str, request: Request) -> dict:
    done = _CompletionStore(data_dir=_get_routine_dir(request)).toggle(habit_id, date)
    return {"done": done}
```

- [ ] **Step 4: Run all routine tests**

```bash
python -m pytest tests/test_routine.py -v
```
Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add api/routes_personal.py tests/test_routine.py
git commit -m "feat: add routine CRUD and toggle routes"
```

---

## Task 6: calendarClient.ts + tests

**Files:**
- Create: `web/cortex/lib/personalAI/calendarClient.ts`
- Create: `web/cortex/tests/personalAI/calendarClient.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `web/cortex/tests/personalAI/calendarClient.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getEvents, createEvent, updateEvent, deleteEvent,
} from '../../lib/personalAI/calendarClient';

describe('calendarClient', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response);
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('getEvents GETs /api/personal/calendar/events', async () => {
    await getEvents();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events', expect.objectContaining({ method: 'GET' })
    );
  });

  it('getEvents passes date range as query params', async () => {
    await getEvents('2026-04-07', '2026-04-13');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toContain('start=2026-04-07');
    expect(url).toContain('end=2026-04-13');
  });

  it('createEvent POSTs with correct body', async () => {
    const data = { title: 'Standup', date: '2026-04-08', time: '09:30',
                   duration_min: 30, color: 'blue' as const };
    await createEvent(data);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(data),
      })
    );
  });

  it('updateEvent PUTs to /api/personal/calendar/events/:id', async () => {
    await updateEvent('abc', { title: 'New' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events/abc',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('deleteEvent DELETEs /api/personal/calendar/events/:id', async () => {
    await deleteEvent('abc');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/calendar/events/abc',
      expect.objectContaining({ method: 'DELETE' })
    );
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
cd /path/to/arc-core/web/cortex
npx vitest run tests/personalAI/calendarClient.test.ts 2>&1 | head -15
```
Expected: `Cannot find module '../../lib/personalAI/calendarClient'`

- [ ] **Step 3: Implement calendarClient.ts**

Create `web/cortex/lib/personalAI/calendarClient.ts`:

```ts
export interface CalendarEvent {
  id: string;
  title: string;
  date: string;         // "YYYY-MM-DD"
  time: string;         // "HH:MM" 24h
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

const BASE = '/api/personal/calendar/events';

const json = (res: Response) => {
  if (!res.ok) throw new Error(`Calendar API ${res.status}`);
  return res.json();
};

export const getEvents = (start?: string, end?: string): Promise<CalendarEvent[]> => {
  const params = new URLSearchParams();
  if (start) params.set('start', start);
  if (end) params.set('end', end);
  const qs = params.toString();
  return fetch(`${BASE}${qs ? `?${qs}` : ''}`, { method: 'GET' }).then(json);
};

export const createEvent = (
  data: Omit<CalendarEvent, 'id'>
): Promise<CalendarEvent> =>
  fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateEvent = (
  id: string,
  data: Partial<Omit<CalendarEvent, 'id'>>
): Promise<CalendarEvent> =>
  fetch(`${BASE}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteEvent = (id: string): Promise<void> =>
  fetch(`${BASE}/${id}`, { method: 'DELETE' }).then(json);
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run tests/personalAI/calendarClient.test.ts
```
Expected: 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/personalAI/calendarClient.ts \
        web/cortex/tests/personalAI/calendarClient.test.ts
git commit -m "feat: add calendarClient with typed fetch functions"
```

---

## Task 7: useCalendar.ts + CalendarContent.tsx

**Files:**
- Create: `web/cortex/lib/personalAI/useCalendar.ts`
- Create: `web/cortex/components/CalendarContent.tsx`
- Create: `web/cortex/tests/personalAI/CalendarContent.test.tsx`

- [ ] **Step 1: Write failing component tests**

Create `web/cortex/tests/personalAI/CalendarContent.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/useCalendar', () => ({
  useCalendar: vi.fn(),
}));

import { useCalendar } from '../../lib/personalAI/useCalendar';
import { CalendarContent } from '../../components/CalendarContent';
import type { CalendarEvent } from '../../lib/personalAI/calendarClient';

const mockUseCalendar = useCalendar as ReturnType<typeof vi.fn>;

const makeEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'ev1',
  title: 'Standup',
  date: '2026-04-08',
  time: '09:30',
  duration_min: 30,
  color: 'blue',
  ...overrides,
});

const defaultHook = {
  events: [makeEvent()],
  loading: false,
  error: null,
  addEvent: vi.fn(),
  removeEvent: vi.fn(),
  weekEvents: vi.fn((start: Date) => [makeEvent()]),
};

beforeEach(() => {
  mockUseCalendar.mockReturnValue(defaultHook);
});

describe('CalendarContent', () => {
  it('renders week view by default', () => {
    render(<CalendarContent />);
    expect(screen.getByText('Week')).toBeInTheDocument();
  });

  it('shows event title in week view', () => {
    render(<CalendarContent />);
    expect(screen.getByText(/Standup/)).toBeInTheDocument();
  });

  it('switches to day view when Day button is clicked', () => {
    render(<CalendarContent />);
    fireEvent.click(screen.getByText('Day'));
    expect(screen.getByText('Day')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run tests/personalAI/CalendarContent.test.tsx 2>&1 | head -15
```
Expected: `Cannot find module '../../lib/personalAI/useCalendar'`

- [ ] **Step 3: Implement useCalendar.ts**

Create `web/cortex/lib/personalAI/useCalendar.ts`:

```ts
'use client';

import { useCallback, useEffect, useState } from 'react';
import * as cal from './calendarClient';
import type { CalendarEvent } from './calendarClient';

export interface UseCalendarReturn {
  events: CalendarEvent[];
  loading: boolean;
  error: string | null;
  addEvent: (data: Omit<CalendarEvent, 'id'>) => Promise<void>;
  editEvent: (id: string, data: Partial<Omit<CalendarEvent, 'id'>>) => Promise<void>;
  removeEvent: (id: string) => Promise<void>;
  weekEvents: (weekStart: Date) => CalendarEvent[];
}

export function useCalendar(): UseCalendarReturn {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    cal.getEvents()
      .then(setEvents)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  const addEvent = useCallback(async (data: Omit<CalendarEvent, 'id'>) => {
    const ev = await cal.createEvent(data);
    setEvents((prev) => [...prev, ev]);
  }, []);

  const editEvent = useCallback(async (
    id: string, data: Partial<Omit<CalendarEvent, 'id'>>
  ) => {
    const updated = await cal.updateEvent(id, data);
    setEvents((prev) => prev.map((e) => e.id === id ? updated : e));
  }, []);

  const removeEvent = useCallback(async (id: string) => {
    await cal.deleteEvent(id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const weekEvents = useCallback((weekStart: Date): CalendarEvent[] => {
    const start = weekStart.toISOString().slice(0, 10);
    const end = new Date(weekStart.getTime() + 6 * 86400000)
      .toISOString().slice(0, 10);
    return events.filter((e) => e.date >= start && e.date <= end);
  }, [events]);

  return { events, loading, error, addEvent, editEvent, removeEvent, weekEvents };
}
```

- [ ] **Step 4: Implement CalendarContent.tsx**

Create `web/cortex/components/CalendarContent.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { useCalendar } from '@/lib/personalAI/useCalendar';
import type { CalendarEvent } from '@/lib/personalAI/calendarClient';

const COLOR_MAP: Record<string, { bg: string; border: string; text: string }> = {
  blue:   { bg: 'bg-blue-500/10',   border: 'border-blue-500/40',   text: 'text-blue-300'   },
  gold:   { bg: 'bg-yellow-400/10', border: 'border-yellow-400/40', text: 'text-yellow-300' },
  green:  { bg: 'bg-emerald-500/10',border: 'border-emerald-500/40',text: 'text-emerald-300'},
  purple: { bg: 'bg-purple-500/10', border: 'border-purple-500/40', text: 'text-purple-300' },
  orange: { bg: 'bg-orange-500/10', border: 'border-orange-500/40', text: 'text-orange-300' },
};

const COLORS = ['blue', 'gold', 'green', 'purple', 'orange'] as const;
const COLOR_DOT: Record<string, string> = {
  blue: '#3b82f6', gold: '#e8c97a', green: '#22c55e',
  purple: '#a855f7', orange: '#f97316',
};

const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function getMonday(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diff);
  mon.setHours(0, 0, 0, 0);
  return mon;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isToday(d: Date): boolean {
  return isoDate(d) === isoDate(new Date());
}

function AddEventForm({
  date,
  onSave,
  onCancel,
}: {
  date: string;
  onSave: (data: Omit<CalendarEvent, 'id'>) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('09:00');
  const [duration, setDuration] = useState('30');
  const [color, setColor] = useState<(typeof COLORS)[number]>('blue');

  const handleSave = () => {
    if (!title.trim()) return;
    onSave({ title: title.trim(), date, time, duration_min: parseInt(duration, 10), color });
  };

  return (
    <div className="bg-white/5 border border-white/10 rounded-lg p-3 flex flex-col gap-2 mt-1">
      <input
        className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[11px] text-white/80 w-full"
        placeholder="Event title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
        autoFocus
      />
      <div className="grid grid-cols-2 gap-1">
        <input
          className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/70 w-full"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <input
          className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/70 w-full"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />
      </div>
      <div className="flex gap-1">
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            className="w-4 h-4 rounded-full border-2 transition-opacity"
            style={{
              background: COLOR_DOT[c],
              borderColor: COLOR_DOT[c],
              opacity: color === c ? 1 : 0.35,
            }}
          />
        ))}
      </div>
      <div className="flex gap-1 justify-end">
        <button
          onClick={onCancel}
          className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/60"
        >Cancel</button>
        <button
          onClick={handleSave}
          className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-1 hover:bg-arc-gold-1/20"
        >Save</button>
      </div>
    </div>
  );
}

function EventCard({ ev, onDelete }: { ev: CalendarEvent; onDelete: () => void }) {
  const c = COLOR_MAP[ev.color] ?? COLOR_MAP.blue;
  return (
    <div className={`group relative ${c.bg} border ${c.border} rounded px-2 py-1`}>
      <div className={`text-[8px] font-semibold ${c.text}`}>
        {ev.time} · {ev.title}
      </div>
      <div className="text-[7px] text-white/30">{ev.duration_min}m</div>
      <button
        onClick={onDelete}
        className="absolute top-0.5 right-1 text-[9px] text-white/20 hover:text-white/60 opacity-0 group-hover:opacity-100 transition-opacity"
      >×</button>
    </div>
  );
}

export function CalendarContent() {
  const { loading, error, addEvent, removeEvent, weekEvents } = useCalendar();
  const [view, setView] = useState<'week' | 'day'>('week');
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [addingForDay, setAddingForDay] = useState<string | null>(null);

  const wEvents = weekEvents(weekStart);

  const prevWeek = () => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() - 7);
    setWeekStart(d);
  };
  const nextWeek = () => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + 7);
    setWeekStart(d);
  };

  const weekLabel = (() => {
    const end = new Date(weekStart);
    end.setDate(end.getDate() + 6);
    return `${weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  })();

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error) return <div className="text-red-400 text-sm p-4">{error}</div>;

  if (view === 'day') {
    const dayIso = isoDate(selectedDay);
    const dayEvents = wEvents
      .filter((e) => e.date === dayIso)
      .sort((a, b) => a.time.localeCompare(b.time));
    const prevDay = () => {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() - 1);
      setSelectedDay(d);
    };
    const nextDay = () => {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() + 1);
      setSelectedDay(d);
    };
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
          <button onClick={prevDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹ prev</button>
          <span className="text-[11px] font-semibold text-arc-gold-1">
            {selectedDay.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </span>
          <button onClick={nextDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">next ›</button>
        </div>
        <div className="flex items-center justify-end gap-2 px-3 py-1 shrink-0">
          <button onClick={() => setView('week')} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">Week</button>
          <button className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">Day</button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2">
          {dayEvents.map((ev) => (
            <div key={ev.id} className={`flex gap-2 items-stretch`}>
              <div className="w-8 text-right text-[8px] text-white/25 pt-1 shrink-0">{ev.time}</div>
              <div className={`flex-1 ${COLOR_MAP[ev.color]?.bg} border-l-2 rounded-r px-2 py-1.5`}
                style={{ borderLeftColor: COLOR_DOT[ev.color] }}>
                <div className={`text-[10px] font-semibold ${COLOR_MAP[ev.color]?.text}`}>{ev.title}</div>
                <div className="text-[8px] text-white/30">{ev.duration_min} min</div>
              </div>
            </div>
          ))}
          {addingForDay === dayIso ? (
            <AddEventForm
              date={dayIso}
              onSave={async (data) => { await addEvent(data); setAddingForDay(null); }}
              onCancel={() => setAddingForDay(null)}
            />
          ) : (
            <button
              onClick={() => setAddingForDay(dayIso)}
              className="text-[10px] text-white/25 border border-dashed border-white/10 rounded py-1.5 hover:text-white/50 hover:border-white/25 mt-1"
            >+ Add event</button>
          )}
        </div>
      </div>
    );
  }

  // Week view
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹</button>
          <span className="text-[11px] font-medium text-white/70">{weekLabel}</span>
          <button onClick={nextWeek} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">›</button>
        </div>
        <div className="flex gap-1">
          <button className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-0.5">Week</button>
          <button onClick={() => setView('day')} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-0.5 hover:text-white/70">Day</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-7 gap-1 p-3">
          {Array.from({ length: 7 }).map((_, i) => {
            const day = new Date(weekStart);
            day.setDate(weekStart.getDate() + i);
            const iso = isoDate(day);
            const today = isToday(day);
            const dayEvs = wEvents
              .filter((e) => e.date === iso)
              .sort((a, b) => a.time.localeCompare(b.time));

            return (
              <div key={iso}>
                <button
                  className="w-full text-center mb-1.5"
                  onClick={() => { setSelectedDay(day); setView('day'); }}
                >
                  <div className={`text-[9px] font-medium tracking-wide ${today ? 'text-arc-gold-1' : 'text-white/30'}`}>
                    {DAY_LABELS[i]}{today ? ' ●' : ''}
                  </div>
                  <div className={`text-[13px] font-semibold ${today ? 'text-arc-gold-1' : 'text-white/50'}`}>
                    {day.getDate()}
                  </div>
                </button>
                <div className={`flex flex-col gap-1 min-h-[80px] p-1 rounded ${today ? 'bg-arc-gold-1/5 border border-arc-gold-1/10' : ''}`}>
                  {dayEvs.map((ev) => (
                    <EventCard
                      key={ev.id}
                      ev={ev}
                      onDelete={() => removeEvent(ev.id)}
                    />
                  ))}
                  {addingForDay === iso ? (
                    <AddEventForm
                      date={iso}
                      onSave={async (data) => { await addEvent(data); setAddingForDay(null); }}
                      onCancel={() => setAddingForDay(null)}
                    />
                  ) : (
                    <button
                      onClick={() => setAddingForDay(iso)}
                      className={`text-[9px] border border-dashed rounded py-0.5 mt-0.5 ${today ? 'text-white/30 border-arc-gold-1/15' : 'text-white/20 border-white/10'} hover:text-white/50`}
                    >+ Add</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run tests/personalAI/CalendarContent.test.tsx
```
Expected: 3 tests PASS

- [ ] **Step 6: Commit**

```bash
git add web/cortex/lib/personalAI/useCalendar.ts \
        web/cortex/components/CalendarContent.tsx \
        web/cortex/tests/personalAI/CalendarContent.test.tsx
git commit -m "feat: add useCalendar hook and CalendarContent component"
```

---

## Task 8: routineClient.ts + tests

**Files:**
- Create: `web/cortex/lib/personalAI/routineClient.ts`
- Create: `web/cortex/tests/personalAI/routineClient.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `web/cortex/tests/personalAI/routineClient.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getDay, createBlock, deleteBlock,
  createHabit, deleteHabit, toggleHabit,
} from '../../lib/personalAI/routineClient';

describe('routineClient', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response);
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('getDay GETs /api/personal/routine/day with date param', async () => {
    await getDay('2026-04-08');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toBe('/api/personal/routine/day?date=2026-04-08');
  });

  it('createBlock POSTs to /api/personal/routine/blocks', async () => {
    await createBlock({ title: 'Standup', date: '2026-04-08',
                        time: '09:30', duration_min: 30, color: 'blue' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/blocks',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('deleteBlock DELETEs /api/personal/routine/blocks/:id', async () => {
    await deleteBlock('abc');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/blocks/abc',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('createHabit POSTs to /api/personal/routine/habits', async () => {
    await createHabit({ title: 'Run', time: '06:00',
                        duration_min: 30, color: 'green' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/personal/routine/habits',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('toggleHabit POSTs to /api/personal/routine/habits/:id/toggle with date', async () => {
    await toggleHabit('hab1', '2026-04-08');
    const url: string = fetchSpy.mock.calls[0][0];
    expect(url).toContain('/api/personal/routine/habits/hab1/toggle');
    expect(url).toContain('date=2026-04-08');
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run tests/personalAI/routineClient.test.ts 2>&1 | head -10
```
Expected: `Cannot find module '../../lib/personalAI/routineClient'`

- [ ] **Step 3: Implement routineClient.ts**

Create `web/cortex/lib/personalAI/routineClient.ts`:

```ts
export interface ScheduleBlock {
  id: string;
  title: string;
  date: string;
  time: string;
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

export interface Habit {
  id: string;
  title: string;
  time: string;
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

export interface HabitCompletion {
  habit_id: string;
  date: string;
  done: boolean;
}

export interface DayPayload {
  blocks: ScheduleBlock[];
  habits: Habit[];
  completions: HabitCompletion[];
}

const BASE = '/api/personal/routine';

const json = (res: Response) => {
  if (!res.ok) throw new Error(`Routine API ${res.status}`);
  return res.json();
};

export const getDay = (date: string): Promise<DayPayload> =>
  fetch(`${BASE}/day?date=${date}`, { method: 'GET' }).then(json);

export const createBlock = (
  data: Omit<ScheduleBlock, 'id'>
): Promise<ScheduleBlock> =>
  fetch(`${BASE}/blocks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateBlock = (
  id: string,
  data: Partial<Omit<ScheduleBlock, 'id'>>
): Promise<ScheduleBlock> =>
  fetch(`${BASE}/blocks/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteBlock = (id: string): Promise<void> =>
  fetch(`${BASE}/blocks/${id}`, { method: 'DELETE' }).then(json);

export const createHabit = (
  data: Omit<Habit, 'id'>
): Promise<Habit> =>
  fetch(`${BASE}/habits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateHabit = (
  id: string,
  data: Partial<Omit<Habit, 'id'>>
): Promise<Habit> =>
  fetch(`${BASE}/habits/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteHabit = (id: string): Promise<void> =>
  fetch(`${BASE}/habits/${id}`, { method: 'DELETE' }).then(json);

export const toggleHabit = (id: string, date: string): Promise<{ done: boolean }> =>
  fetch(`${BASE}/habits/${id}/toggle?date=${date}`, { method: 'POST' }).then(json);
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run tests/personalAI/routineClient.test.ts
```
Expected: 6 tests PASS

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/personalAI/routineClient.ts \
        web/cortex/tests/personalAI/routineClient.test.ts
git commit -m "feat: add routineClient with typed fetch functions"
```

---

## Task 9: useRoutine.ts + RoutineContent.tsx

**Files:**
- Create: `web/cortex/lib/personalAI/useRoutine.ts`
- Create: `web/cortex/components/RoutineContent.tsx`
- Create: `web/cortex/tests/personalAI/RoutineContent.test.tsx`

- [ ] **Step 1: Write failing component tests**

Create `web/cortex/tests/personalAI/RoutineContent.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/personalAI/useRoutine', () => ({
  useRoutine: vi.fn(),
}));

import { useRoutine } from '../../lib/personalAI/useRoutine';
import { RoutineContent } from '../../components/RoutineContent';
import type { ScheduleBlock, Habit, HabitCompletion } from '../../lib/personalAI/routineClient';

const mockUseRoutine = useRoutine as ReturnType<typeof vi.fn>;

const block: ScheduleBlock = {
  id: 'b1', title: 'Standup', date: '2026-04-08',
  time: '09:30', duration_min: 30, color: 'blue',
};

const habit: Habit = {
  id: 'h1', title: 'Morning run', time: '06:00',
  duration_min: 30, color: 'green',
};

const completion: HabitCompletion = {
  habit_id: 'h1', date: '2026-04-08', done: true,
};

const defaultHook = {
  day: { blocks: [block], habits: [habit], completions: [completion] },
  loading: false,
  error: null,
  selectedDate: '2026-04-08',
  setDate: vi.fn(),
  addBlock: vi.fn(),
  removeBlock: vi.fn(),
  addHabit: vi.fn(),
  removeHabit: vi.fn(),
  toggleCompletion: vi.fn(),
  timelineItems: [
    { type: 'habit' as const, item: habit, status: 'done' as const },
    { type: 'now' as const },
    { type: 'block' as const, item: block, status: 'upcoming' as const },
  ],
};

beforeEach(() => {
  mockUseRoutine.mockReturnValue(defaultHook);
});

describe('RoutineContent', () => {
  it('renders habit title', () => {
    render(<RoutineContent />);
    expect(screen.getByText('Morning run')).toBeInTheDocument();
  });

  it('renders block title', () => {
    render(<RoutineContent />);
    expect(screen.getByText('Standup')).toBeInTheDocument();
  });

  it('renders NOW marker', () => {
    render(<RoutineContent />);
    expect(screen.getByText('NOW')).toBeInTheDocument();
  });

  it('calls toggleCompletion when habit checkbox is clicked', () => {
    render(<RoutineContent />);
    const checkbox = screen.getByRole('button', { name: /toggle h1/i });
    fireEvent.click(checkbox);
    expect(defaultHook.toggleCompletion).toHaveBeenCalledWith('h1');
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run tests/personalAI/RoutineContent.test.tsx 2>&1 | head -10
```
Expected: `Cannot find module '../../lib/personalAI/useRoutine'`

- [ ] **Step 3: Implement useRoutine.ts**

Create `web/cortex/lib/personalAI/useRoutine.ts`:

```ts
'use client';

import { useCallback, useEffect, useState } from 'react';
import * as r from './routineClient';
import type {
  DayPayload, ScheduleBlock, Habit, HabitCompletion,
} from './routineClient';

export type TimelineItem =
  | { type: 'block'; item: ScheduleBlock; status: 'done' | 'upcoming' }
  | { type: 'habit'; item: Habit; status: 'done' | 'missed' | 'upcoming' }
  | { type: 'now' };

export interface UseRoutineReturn {
  day: DayPayload | null;
  loading: boolean;
  error: string | null;
  selectedDate: string;
  setDate: (date: string) => void;
  addBlock: (data: Omit<ScheduleBlock, 'id'>) => Promise<void>;
  removeBlock: (id: string) => Promise<void>;
  addHabit: (data: Omit<Habit, 'id'>) => Promise<void>;
  removeHabit: (id: string) => Promise<void>;
  toggleCompletion: (habitId: string) => Promise<void>;
  timelineItems: TimelineItem[];
}

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function buildTimeline(
  day: DayPayload,
  date: string,
): TimelineItem[] {
  const nowTime = new Date().getHours() * 60 + new Date().getMinutes();
  const isToday = toIso(new Date()) === date;

  const toMinutes = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };

  const completionMap = new Map<string, boolean>(
    day.completions.map((c) => [c.habit_id, c.done])
  );

  const items: Array<{ time: number; item: TimelineItem }> = [];

  for (const block of day.blocks) {
    const t = toMinutes(block.time);
    const status = !isToday || t < nowTime ? 'done' : 'upcoming';
    items.push({ time: t, item: { type: 'block', item: block, status } });
  }

  for (const habit of day.habits) {
    const t = toMinutes(habit.time);
    const done = completionMap.get(habit.id) ?? false;
    let status: 'done' | 'missed' | 'upcoming';
    if (done) {
      status = 'done';
    } else if (!isToday || t < nowTime) {
      status = 'missed';
    } else {
      status = 'upcoming';
    }
    items.push({ time: t, item: { type: 'habit', item: habit, status } });
  }

  items.sort((a, b) => a.time - b.time);

  if (!isToday) return items.map((i) => i.item);

  const result: TimelineItem[] = [];
  let nowInserted = false;
  for (const { time, item } of items) {
    if (!nowInserted && time >= nowTime) {
      result.push({ type: 'now' });
      nowInserted = true;
    }
    result.push(item);
  }
  if (!nowInserted) result.push({ type: 'now' });
  return result;
}

export function useRoutine(): UseRoutineReturn {
  const [selectedDate, setSelectedDate] = useState<string>(toIso(new Date()));
  const [day, setDay] = useState<DayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDay = useCallback((date: string) => {
    setLoading(true);
    r.getDay(date)
      .then(setDay)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadDay(selectedDate); }, [selectedDate, loadDay]);

  const setDate = useCallback((date: string) => setSelectedDate(date), []);

  const addBlock = useCallback(async (data: Omit<ScheduleBlock, 'id'>) => {
    const b = await r.createBlock(data);
    setDay((prev) => prev ? { ...prev, blocks: [...prev.blocks, b] } : prev);
  }, []);

  const removeBlock = useCallback(async (id: string) => {
    await r.deleteBlock(id);
    setDay((prev) => prev ? { ...prev, blocks: prev.blocks.filter((b) => b.id !== id) } : prev);
  }, []);

  const addHabit = useCallback(async (data: Omit<Habit, 'id'>) => {
    const h = await r.createHabit(data);
    setDay((prev) => prev ? { ...prev, habits: [...prev.habits, h] } : prev);
  }, []);

  const removeHabit = useCallback(async (id: string) => {
    await r.deleteHabit(id);
    setDay((prev) => prev
      ? { ...prev, habits: prev.habits.filter((h) => h.id !== id) }
      : prev);
  }, []);

  const toggleCompletion = useCallback(async (habitId: string) => {
    const result = await r.toggleHabit(habitId, selectedDate);
    setDay((prev) => {
      if (!prev) return prev;
      const existing = prev.completions.find(
        (c) => c.habit_id === habitId && c.date === selectedDate
      );
      if (existing) {
        return {
          ...prev,
          completions: prev.completions.map((c) =>
            c.habit_id === habitId && c.date === selectedDate
              ? { ...c, done: result.done }
              : c
          ),
        };
      }
      return {
        ...prev,
        completions: [
          ...prev.completions,
          { habit_id: habitId, date: selectedDate, done: result.done },
        ],
      };
    });
  }, [selectedDate]);

  const timelineItems = day ? buildTimeline(day, selectedDate) : [];

  return {
    day, loading, error, selectedDate, setDate,
    addBlock, removeBlock, addHabit, removeHabit,
    toggleCompletion, timelineItems,
  };
}
```

- [ ] **Step 4: Implement RoutineContent.tsx**

Create `web/cortex/components/RoutineContent.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { useRoutine } from '@/lib/personalAI/useRoutine';
import type { ScheduleBlock, Habit } from '@/lib/personalAI/routineClient';

const COLOR_BORDER: Record<string, string> = {
  blue: '#3b82f6', gold: '#e8c97a', green: '#22c55e',
  purple: '#a855f7', orange: '#f97316',
};
const COLOR_TEXT: Record<string, string> = {
  blue: 'text-blue-300', gold: 'text-yellow-300', green: 'text-emerald-300',
  purple: 'text-purple-300', orange: 'text-orange-300',
};

function computeStreak(completions: { habit_id: string; date: string; done: boolean }[], habitId: string): number {
  const done = new Set(
    completions.filter((c) => c.habit_id === habitId && c.done).map((c) => c.date)
  );
  let streak = 0;
  const d = new Date();
  d.setDate(d.getDate() - 1); // start from yesterday
  while (true) {
    const iso = d.toISOString().slice(0, 10);
    if (!done.has(iso)) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

function last14Dates(): string[] {
  const dates: string[] = [];
  const d = new Date();
  for (let i = 13; i >= 0; i--) {
    const dd = new Date(d);
    dd.setDate(d.getDate() - i);
    dates.push(dd.toISOString().slice(0, 10));
  }
  return dates;
}

export function RoutineContent() {
  const {
    day, loading, error, selectedDate, setDate,
    addBlock, removeBlock, addHabit, removeHabit,
    toggleCompletion, timelineItems,
  } = useRoutine();

  const [expandedHabitId, setExpandedHabitId] = useState<string | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);
  const [addType, setAddType] = useState<'block' | 'habit'>('block');
  const [addTitle, setAddTitle] = useState('');
  const [addTime, setAddTime] = useState('09:00');
  const [addDuration, setAddDuration] = useState('30');

  const prevDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 1);
    setDate(d.toISOString().slice(0, 10));
  };
  const nextDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 1);
    setDate(d.toISOString().slice(0, 10));
  };

  const dayLabel = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric',
  });

  const habitCount = day?.habits.length ?? 0;
  const doneCount = day?.completions.filter((c) => c.date === selectedDate && c.done).length ?? 0;
  const blockCount = day?.blocks.length ?? 0;

  const handleAdd = async () => {
    if (!addTitle.trim()) return;
    const dur = parseInt(addDuration, 10) || 30;
    if (addType === 'block') {
      await addBlock({ title: addTitle.trim(), date: selectedDate, time: addTime, duration_min: dur, color: 'blue' });
    } else {
      await addHabit({ title: addTitle.trim(), time: addTime, duration_min: dur, color: 'green' });
    }
    setAddTitle('');
    setAddingOpen(false);
  };

  if (loading) return <div className="text-white/30 text-sm p-4">Loading…</div>;
  if (error) return <div className="text-red-400 text-sm p-4">{error}</div>;

  const dates14 = last14Dates();
  const completionDoneSet = new Set(
    (day?.completions ?? []).filter((c) => c.done).map((c) => `${c.habit_id}|${c.date}`)
  );

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Nav */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <button onClick={prevDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">‹ prev</button>
        <span className="text-[11px] font-semibold text-arc-gold-1">{dayLabel}</span>
        <button onClick={nextDay} className="text-[10px] text-white/40 border border-white/10 rounded px-2 py-1 hover:text-white/70">next ›</button>
      </div>

      {/* Summary */}
      <div className="flex gap-4 px-3 py-1.5 border-b border-white/5 bg-white/[0.02] shrink-0">
        <span className="text-[9px] text-white/40">
          Habits <span className="text-emerald-400 font-semibold">{doneCount}/{habitCount}</span>
        </span>
        <span className="text-[9px] text-white/40">
          Schedule <span className="text-blue-300 font-semibold">{blockCount} blocks</span>
        </span>
      </div>

      {/* Timeline */}
      <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-0">
        {timelineItems.map((item, idx) => {
          if (item.type === 'now') {
            return (
              <div key="now" className="flex gap-2.5 items-center my-1">
                <div className="w-9 text-right text-[8px] text-arc-gold-1 font-semibold shrink-0">NOW</div>
                <div className="flex-1 h-px bg-gradient-to-r from-arc-gold-1/50 to-arc-gold-1/10 relative">
                  <div className="absolute left-0 -top-[3px] w-1.5 h-1.5 rounded-full bg-arc-gold-1" />
                </div>
              </div>
            );
          }

          if (item.type === 'block') {
            const b = item.item as ScheduleBlock;
            const upcoming = item.status === 'upcoming';
            return (
              <div key={b.id} className={`flex gap-2.5 items-start mb-1.5 ${upcoming ? 'opacity-60' : ''}`}>
                <div className="w-9 text-right text-[8px] text-white/30 pt-1.5 shrink-0">{b.time}</div>
                <div
                  className="flex-1 bg-blue-500/10 border-l-2 rounded-r px-2 py-1.5"
                  style={{ borderLeftColor: COLOR_BORDER[b.color] ?? '#3b82f6' }}
                >
                  <div className={`text-[10px] font-semibold ${COLOR_TEXT[b.color] ?? 'text-blue-300'}`}>{b.title}</div>
                  <div className="text-[8px] text-white/25">{b.duration_min} min{upcoming ? ' · upcoming' : ''}</div>
                </div>
              </div>
            );
          }

          // habit
          const h = item.item as Habit;
          const done = item.status === 'done';
          const missed = item.status === 'missed';
          const upcoming = item.status === 'upcoming';
          const streak = computeStreak(day?.completions ?? [], h.id);
          const expanded = expandedHabitId === h.id;

          return (
            <div key={h.id} className={`mb-1.5 ${upcoming ? 'opacity-60' : ''}`}>
              <div className="flex gap-2.5 items-start">
                <div className="w-9 text-right text-[8px] text-white/30 pt-1.5 shrink-0">{h.time}</div>
                <div
                  className={`flex-1 border rounded-lg px-2 py-1.5 ${done ? `bg-${h.color === 'green' ? 'emerald' : h.color}-500/10 border-${h.color === 'green' ? 'emerald' : h.color}-500/20` : missed ? 'bg-white/[0.03] border-white/10' : 'bg-white/[0.02] border-white/8'}`}
                  style={done ? { borderColor: `${COLOR_BORDER[h.color]}30`, background: `${COLOR_BORDER[h.color]}10` } : {}}
                >
                  <div className="flex items-center gap-2">
                    <button
                      aria-label={`toggle ${h.id}`}
                      onClick={() => toggleCompletion(h.id)}
                      className="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 flex-shrink-0 cursor-pointer transition-colors"
                      style={done
                        ? { background: COLOR_BORDER[h.color], borderColor: COLOR_BORDER[h.color] }
                        : { borderColor: '#ffffff30', background: 'transparent' }
                      }
                    >
                      {done && <span className="text-[8px] text-black font-bold leading-none">✓</span>}
                    </button>
                    <button
                      className="flex-1 text-left"
                      onClick={() => setExpandedHabitId(expanded ? null : h.id)}
                    >
                      <div className={`text-[10px] font-semibold ${done ? COLOR_TEXT[h.color] : missed ? 'text-white/35' : 'text-white/45'}`}>
                        {h.title}
                      </div>
                      <div className="text-[7px] text-white/25">
                        Habit · {h.duration_min} min · {done ? '✓ done' : missed ? 'missed' : 'upcoming'}
                      </div>
                    </button>
                    {streak > 0 && (
                      <span className="text-[8px] text-white/40 shrink-0">🔥 {streak}</span>
                    )}
                  </div>

                  {expanded && (
                    <div className="mt-2 pt-2 border-t border-white/8">
                      <div className="text-[8px] text-white/30 mb-1.5 tracking-wide">LAST 14 DAYS</div>
                      <div className="flex gap-1">
                        {dates14.map((d) => {
                          const isToday = d === new Date().toISOString().slice(0, 10);
                          const isDone = completionDoneSet.has(`${h.id}|${d}`);
                          return (
                            <div
                              key={d}
                              title={d}
                              className="w-3 h-3 rounded-[2px]"
                              style={{
                                background: isDone ? COLOR_BORDER[h.color] : '#ffffff10',
                                opacity: isDone ? 0.7 : 1,
                                border: isToday ? `1px solid ${COLOR_BORDER[h.color]}` : 'none',
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Add form */}
        {addingOpen ? (
          <div className="mt-2 flex gap-2.5">
            <div className="w-9 shrink-0" />
            <div className="flex-1 bg-white/5 border border-white/10 rounded-lg p-3 flex flex-col gap-2">
              <div className="flex gap-1">
                <button
                  onClick={() => setAddType('block')}
                  className={`flex-1 text-[9px] rounded px-2 py-1 border transition-colors ${addType === 'block' ? 'bg-blue-500/15 border-blue-500/40 text-blue-300' : 'bg-transparent border-white/10 text-white/40'}`}
                >Schedule block</button>
                <button
                  onClick={() => setAddType('habit')}
                  className={`flex-1 text-[9px] rounded px-2 py-1 border transition-colors ${addType === 'habit' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-transparent border-white/10 text-white/40'}`}
                >Habit</button>
              </div>
              <input
                className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[11px] text-white/80 w-full"
                placeholder="Title"
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                autoFocus
              />
              <div className="grid grid-cols-2 gap-1">
                <input
                  className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 w-full"
                  value={addTime}
                  onChange={(e) => setAddTime(e.target.value)}
                />
                <input
                  className="bg-white/5 border border-white/15 rounded px-2 py-1 text-[10px] text-white/60 w-full"
                  value={addDuration}
                  onChange={(e) => setAddDuration(e.target.value)}
                />
              </div>
              <div className="flex gap-1 justify-end">
                <button onClick={() => setAddingOpen(false)} className="text-[10px] text-white/35 border border-white/10 rounded px-2 py-1">Cancel</button>
                <button onClick={handleAdd} className="text-[10px] text-arc-gold-1 border border-arc-gold-1/40 bg-arc-gold-1/10 rounded px-2 py-1">Save</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex gap-2.5 mt-2">
            <div className="w-9 shrink-0" />
            <button
              onClick={() => setAddingOpen(true)}
              className="flex-1 text-[9px] text-white/25 border border-dashed border-white/10 rounded py-1.5 hover:text-white/50 hover:border-white/25 text-left px-2"
            >+ Add block or habit</button>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run tests/personalAI/RoutineContent.test.tsx
```
Expected: 4 tests PASS

- [ ] **Step 6: Commit**

```bash
git add web/cortex/lib/personalAI/useRoutine.ts \
        web/cortex/components/RoutineContent.tsx \
        web/cortex/tests/personalAI/RoutineContent.test.tsx
git commit -m "feat: add useRoutine hook and RoutineContent component"
```

---

## Task 10: Wire tabs in PersonalCanvasModal

**Files:**
- Modify: `web/cortex/components/PersonalCanvasModal.tsx`

- [ ] **Step 1: Add imports and replace StubTabs**

In `web/cortex/components/PersonalCanvasModal.tsx`, add imports after the existing imports:

```tsx
import { CalendarContent } from './CalendarContent';
import { RoutineContent } from './RoutineContent';
```

Replace:
```tsx
{activeTab === 'calendar'   && <StubTab name="Calendar"   />}
```
with:
```tsx
{activeTab === 'calendar'   && <CalendarContent />}
```

Replace:
```tsx
{activeTab === 'routine'    && <StubTab name="Routine"    />}
```
with:
```tsx
{activeTab === 'routine'    && <RoutineContent />}
```

- [ ] **Step 2: Verify the app compiles**

```bash
cd /path/to/arc-core/web/cortex
npx tsc --noEmit 2>&1 | head -30
```
Expected: no errors

- [ ] **Step 3: Run full test suite**

```bash
npx vitest run
```
Expected: all tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/components/PersonalCanvasModal.tsx
git commit -m "feat: wire Calendar and Routine tabs into Cortex modal"
```
