# AI Context Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the main Arc-Cortex AI chat real-time awareness of your personal calendar, finances, email, and routine via a hybrid snapshot + tool calling architecture.

**Architecture:** A Python sidecar gains two new files: `context_assembler.py` assembles a ~300-token daily snapshot from existing JSON stores, and `context_endpoint.py` exposes `GET /personal/context/snapshot` (snapshot fetch) and `POST /personal/context/tool` (tool executor). The Fastify `LLMClient` gains a `chatWithTools()` method for OpenAI function calling, and `ConversationAgent` injects the snapshot into every message and runs a tool-call loop when OpenAI requests data lookups.

**Tech Stack:** Python 3.11 + FastAPI + pytest; TypeScript + Node.js built-in test runner; OpenAI function calling API

---

## File Structure

**Create (Python — `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/`):**
- `personal/context_assembler.py` — `ContextAssembler` class that builds the snapshot string; never raises
- `sidecar/context_endpoint.py` — FastAPI router with snapshot + tool endpoints
- `tests/test_context_assembler.py` — unit tests for assembler
- `tests/test_context_endpoint.py` — endpoint tests via TestClient

**Modify (Python):**
- `sidecar/server.py` — register context router (2 lines)

**Modify (TypeScript — `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/`):**
- `src/cortex/adapters/llm/LLMClient.ts` — add `ToolDefinition`, `ToolCall`, `LLMToolResponse` types; update `ChatMessage`; add `chatWithTools()` method; rename `systemPrompt` field to `_systemPrompt` + add getter
- `src/cortex/agents/conversationAgent.ts` — add `PERSONAL_CONTEXT_TOOLS` constant; add `fetchPersonalSnapshot()` and `executePersonalTool()` private methods; replace `this.llm.ask()` with tool-call loop

**Create (TypeScript):**
- `tests/cortex/contextLayer.test.ts` — tests for LLMClient tool calling and ConversationAgent integration

---

## Task 1: ContextAssembler

**Files:**
- Create: `personal/context_assembler.py` (in Enterprise Fleet repo)
- Test: `tests/test_context_assembler.py` (in Enterprise Fleet repo)

All commands run from `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/`.

- [ ] **Step 1: Write failing tests**

Create `tests/test_context_assembler.py`:

```python
"""Tests for ContextAssembler."""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import json
import pytest
from datetime import date
from unittest.mock import patch, MagicMock
from personal.context_assembler import ContextAssembler


@pytest.fixture
def assembler(tmp_path):
    return ContextAssembler(data_dir=str(tmp_path))


def test_build_snapshot_includes_today_header(assembler):
    snapshot = assembler.build_snapshot()
    assert "Today:" in snapshot


def test_build_snapshot_omits_calendar_when_no_data(assembler):
    # No calendar file — section must be absent, not raise
    snapshot = assembler.build_snapshot()
    assert "CALENDAR" not in snapshot


def test_calendar_section_formats_events(tmp_path):
    assembler = ContextAssembler(data_dir=str(tmp_path))
    today = str(date.today())
    events_data = {"events": [
        {"id": "1", "title": "Standup", "date": today,
         "time": "09:00", "duration_min": 30, "color": "blue"},
    ]}
    (tmp_path / "calendar_events.json").write_text(json.dumps(events_data))
    snapshot = assembler.build_snapshot()
    assert "CALENDAR" in snapshot
    assert "Standup" in snapshot
    assert "09:00" in snapshot
    assert "30m" in snapshot


def test_finance_section_shows_spent(tmp_path):
    assembler = ContextAssembler(data_dir=str(tmp_path))
    month = date.today().strftime("%Y-%m")
    finance_data = {
        "transactions": [
            {"id": "t1", "date": f"{month}-01", "amount": 50.0, "category": "Food",
             "description": "Lunch", "type": "expense"},
        ],
        "budgets": [],
        "goals": [],
        "recurring": [],
    }
    (tmp_path / "finance.json").write_text(json.dumps(finance_data))
    snapshot = assembler.build_snapshot()
    assert "FINANCE" in snapshot
    assert "50" in snapshot


def test_finance_section_shows_budget_percentage(tmp_path):
    assembler = ContextAssembler(data_dir=str(tmp_path))
    month = date.today().strftime("%Y-%m")
    finance_data = {
        "transactions": [
            {"id": "t1", "date": f"{month}-01", "amount": 600.0, "category": "Food",
             "description": "Groceries", "type": "expense"},
        ],
        "budgets": [{"id": "b1", "category": "total", "amount": 2000.0}],
        "goals": [],
        "recurring": [],
    }
    (tmp_path / "finance.json").write_text(json.dumps(finance_data))
    snapshot = assembler.build_snapshot()
    assert "30%" in snapshot  # 600/2000 = 30%


def test_email_section_omitted_when_gmail_fails(assembler):
    # Gmail not configured — section silently omitted, no exception
    snapshot = assembler.build_snapshot()
    assert "EMAIL" not in snapshot


def test_email_section_shows_unread_count(tmp_path):
    assembler = ContextAssembler(data_dir=str(tmp_path))
    with patch("personal.gmail_provider.GmailProvider") as MockGmail:
        instance = MockGmail.return_value
        instance.list_threads.return_value = {
            "threads": [{"id": f"t{i}"} for i in range(5)],
            "next_page_token": None,
        }
        snapshot = assembler.build_snapshot()
    assert "EMAIL" in snapshot
    assert "5 unread" in snapshot


def test_routine_section_formats_blocks(tmp_path):
    assembler = ContextAssembler(data_dir=str(tmp_path))
    today = str(date.today())
    blocks_data = {"blocks": [
        {"id": "b1", "title": "Workout", "date": today,
         "time": "07:00", "duration_min": 45, "color": "green"},
    ]}
    (tmp_path / "routine_blocks.json").write_text(json.dumps(blocks_data))
    snapshot = assembler.build_snapshot()
    assert "ROUTINE" in snapshot
    assert "Workout" in snapshot
    assert "07:00" in snapshot


def test_build_snapshot_never_raises_on_corrupt_data(tmp_path):
    (tmp_path / "calendar_events.json").write_text("{corrupt json}")
    (tmp_path / "finance.json").write_text("{corrupt json}")
    (tmp_path / "routine_blocks.json").write_text("{corrupt json}")
    assembler = ContextAssembler(data_dir=str(tmp_path))
    snapshot = assembler.build_snapshot()  # must not raise
    assert "Today:" in snapshot


def test_build_snapshot_omits_empty_sections(tmp_path):
    # Calendar file exists but has no events today
    assembler = ContextAssembler(data_dir=str(tmp_path))
    events_data = {"events": []}
    (tmp_path / "calendar_events.json").write_text(json.dumps(events_data))
    snapshot = assembler.build_snapshot()
    assert "CALENDAR" not in snapshot
```

- [ ] **Step 2: Run tests — confirm they fail**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python3 -m pytest tests/test_context_assembler.py -v 2>&1 | head -20
```

Expected: `ModuleNotFoundError: No module named 'personal.context_assembler'`

- [ ] **Step 3: Implement `personal/context_assembler.py`**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/personal/context_assembler.py`:

```python
"""Assembles a compact personal context snapshot for the AI assistant."""
from __future__ import annotations

import sys
from datetime import date
from pathlib import Path
from typing import Optional


class ContextAssembler:
    """Builds a ~300-token daily snapshot from local JSON data stores.

    Never raises — failed or empty sections are silently omitted.
    """

    def __init__(self, data_dir: str) -> None:
        self._data_dir = data_dir
        self._base = str(Path(__file__).parent.parent)

    def build_snapshot(self) -> str:
        today = date.today()
        parts: list[str] = [f"Today: {today.strftime('%A, %B %-d %Y')}", ""]

        for section_fn in (
            self._calendar_section,
            self._finance_section,
            self._email_section,
            self._routine_section,
        ):
            try:
                section = section_fn(today)
                if section:
                    parts.append(section)
                    parts.append("")
            except Exception:
                pass

        return "\n".join(parts).rstrip()

    def _ensure_path(self) -> None:
        if self._base not in sys.path:
            sys.path.insert(0, self._base)

    def _calendar_section(self, today: date) -> str:
        self._ensure_path()
        from personal.calendar_store import CalendarStore
        store = CalendarStore(data_dir=self._data_dir)
        events = store.list_events(start=str(today), end=str(today))
        if not events:
            return ""
        sorted_events = sorted(events, key=lambda e: e.get("time", ""))
        lines = [f"CALENDAR ({len(events)} event{'s' if len(events) != 1 else ''}):"]
        for e in sorted_events:
            time_str = f"{e['time']} — " if e.get("time") else ""
            dur = e.get("duration_min")
            dur_str = f" ({dur}m)" if dur else ""
            lines.append(f"• {time_str}{e['title']}{dur_str}")
        return "\n".join(lines)

    def _finance_section(self, today: date) -> str:
        self._ensure_path()
        from personal.finance_store import FinanceStore
        from personal.account_store import AccountStore

        month = today.strftime("%Y-%m")
        fs = FinanceStore(data_dir=self._data_dir)
        summary = fs.summary(month)
        spent = summary.get("spent", 0.0)

        budgets = fs.list_budgets()
        budget_total = sum(b.get("amount", 0) for b in budgets)

        lines = [f"FINANCE ({today.strftime('%B')}):"]
        if budget_total > 0:
            pct = int(spent / budget_total * 100)
            lines.append(f"• Spent ${spent:,.0f} of ${budget_total:,.0f} budget ({pct}%)")
        else:
            lines.append(f"• Spent ${spent:,.0f} this month")

        # Top 3 spending categories
        txns = fs.list_transactions(month=month)
        cat_totals: dict[str, float] = {}
        for t in txns:
            if t.get("type") == "expense":
                cat = t.get("category", "Other")
                cat_totals[cat] = cat_totals.get(cat, 0.0) + t.get("amount", 0.0)
        if cat_totals:
            top = sorted(cat_totals.items(), key=lambda x: x[1], reverse=True)[:3]
            cat_str = " | ".join(f"{k} ${v:,.0f}" for k, v in top)
            lines.append(f"• Top categories: {cat_str}")

        # Account balances
        try:
            acct_store = AccountStore(data_dir=self._data_dir)
            accounts = acct_store.list_accounts()
            if accounts:
                acct_parts = []
                for a in accounts:
                    bal = a.get("balance")
                    bal_str = f"${bal:,.0f}" if bal is not None else "N/A"
                    acct_parts.append(f"{a['name']} {bal_str}")
                lines.append(f"• Accounts: {' | '.join(acct_parts)}")
        except Exception:
            pass

        return "\n".join(lines)

    def _email_section(self, today: date) -> str:
        self._ensure_path()
        from personal.gmail_provider import GmailProvider
        provider = GmailProvider(data_dir=self._data_dir)
        result = provider.list_threads(query="is:unread", max_results=25)
        threads = result.get("threads", [])
        unread = len(threads)
        if unread == 0:
            return ""
        return f"EMAIL:\n• {unread} unread"

    def _routine_section(self, today: date) -> str:
        self._ensure_path()
        from personal.routine_store import BlockStore
        store = BlockStore(data_dir=self._data_dir)
        blocks = store.list_blocks(date=str(today))
        if not blocks:
            return ""
        sorted_blocks = sorted(blocks, key=lambda b: b.get("time", ""))
        lines = [f"ROUTINE ({len(blocks)} block{'s' if len(blocks) != 1 else ''}):"]
        for b in sorted_blocks:
            time_str = f"{b['time']} — " if b.get("time") else ""
            dur = b.get("duration_min")
            dur_str = f" ({dur}m)" if dur else ""
            lines.append(f"• {time_str}{b['title']}{dur_str}")
        return "\n".join(lines)
```

- [ ] **Step 4: Run tests — confirm they pass**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python3 -m pytest tests/test_context_assembler.py -v
```

Expected: all 9 tests PASS

- [ ] **Step 5: Commit**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
git add personal/context_assembler.py tests/test_context_assembler.py
git commit -m "feat: add ContextAssembler for personal AI context snapshot"
```

---

## Task 2: Context Endpoint

**Files:**
- Create: `sidecar/context_endpoint.py` (in Enterprise Fleet repo)
- Modify: `sidecar/server.py` lines 21 and 43 (in Enterprise Fleet repo)
- Test: `tests/test_context_endpoint.py` (in Enterprise Fleet repo)

All commands run from `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/`.

- [ ] **Step 1: Write failing tests**

Create `tests/test_context_endpoint.py`:

```python
"""Tests for context_endpoint FastAPI routes."""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import json
import pytest
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient


def _make_client(tmp_path):
    os.environ["EF_BASE_PATH"] = str(tmp_path)
    import importlib
    import sidecar.context_endpoint as ce
    importlib.reload(ce)
    test_app = FastAPI()
    test_app.include_router(ce.router)
    return TestClient(test_app)


class TestSnapshotEndpoint:

    def test_returns_200_with_snapshot_and_assembled_at(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("personal.context_assembler.ContextAssembler.build_snapshot",
                   return_value="Today: Monday"):
            resp = client.get("/personal/context/snapshot")
        assert resp.status_code == 200
        data = resp.json()
        assert "snapshot" in data
        assert "assembled_at" in data

    def test_snapshot_content_from_assembler(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("personal.context_assembler.ContextAssembler.build_snapshot",
                   return_value="FINANCE: $100"):
            resp = client.get("/personal/context/snapshot")
        assert resp.json()["snapshot"] == "FINANCE: $100"


class TestToolEndpoint:

    def test_unknown_tool_returns_error_field(self, tmp_path):
        client = _make_client(tmp_path)
        resp = client.post("/personal/context/tool",
                           json={"tool": "do_the_thing", "args": {}})
        assert resp.status_code == 200
        assert resp.json()["error"] == "unknown tool: do_the_thing"

    def test_get_calendar_events_returns_json_result(self, tmp_path):
        client = _make_client(tmp_path)
        mock_events = [{"id": "1", "title": "Standup", "date": "2026-04-12", "time": "09:00",
                        "duration_min": 30, "color": "blue"}]
        with patch("personal.calendar_store.CalendarStore.list_events",
                   return_value=mock_events):
            resp = client.post("/personal/context/tool",
                               json={"tool": "get_calendar_events",
                                     "args": {"date": "2026-04-12", "days": 1}})
        assert resp.status_code == 200
        result = json.loads(resp.json()["result"])
        assert result[0]["title"] == "Standup"
        assert resp.json()["error"] is None

    def test_get_transactions_returns_json_result(self, tmp_path):
        client = _make_client(tmp_path)
        mock_txns = [{"id": "t1", "amount": 50.0, "category": "Food",
                      "type": "expense", "date": "2026-04-01"}]
        with patch("personal.finance_store.FinanceStore.list_transactions",
                   return_value=mock_txns):
            resp = client.post("/personal/context/tool",
                               json={"tool": "get_transactions",
                                     "args": {"month": "2026-04"}})
        result = json.loads(resp.json()["result"])
        assert result[0]["category"] == "Food"

    def test_get_routine_tasks_returns_json_result(self, tmp_path):
        client = _make_client(tmp_path)
        mock_blocks = [{"id": "b1", "title": "Workout", "date": "2026-04-12",
                        "time": "07:00", "duration_min": 45, "color": "green"}]
        with patch("personal.routine_store.BlockStore.list_blocks",
                   return_value=mock_blocks):
            resp = client.post("/personal/context/tool",
                               json={"tool": "get_routine_tasks",
                                     "args": {"date": "2026-04-12"}})
        result = json.loads(resp.json()["result"])
        assert result[0]["title"] == "Workout"

    def test_get_contacts_filters_by_query(self, tmp_path):
        client = _make_client(tmp_path)
        all_contacts = [
            {"id": "c1", "name": "Sarah Jones", "email": "sarah@example.com"},
            {"id": "c2", "name": "Bob Smith", "email": "bob@example.com"},
        ]
        with patch("personal.contacts_store.ContactsStore.list_contacts",
                   return_value=all_contacts):
            resp = client.post("/personal/context/tool",
                               json={"tool": "get_contacts",
                                     "args": {"query": "sarah"}})
        result = json.loads(resp.json()["result"])
        assert len(result) == 1
        assert result[0]["name"] == "Sarah Jones"

    def test_tool_exception_returns_error_not_500(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("personal.calendar_store.CalendarStore.list_events",
                   side_effect=RuntimeError("db error")):
            resp = client.post("/personal/context/tool",
                               json={"tool": "get_calendar_events", "args": {}})
        assert resp.status_code == 200
        assert resp.json()["error"] is not None
        assert "db error" in resp.json()["error"]
```

- [ ] **Step 2: Run tests — confirm they fail**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python3 -m pytest tests/test_context_endpoint.py -v 2>&1 | head -20
```

Expected: `ModuleNotFoundError: No module named 'sidecar.context_endpoint'`

- [ ] **Step 3: Implement `sidecar/context_endpoint.py`**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/context_endpoint.py`:

```python
"""Context Layer endpoints: snapshot fetch and tool execution."""
from __future__ import annotations

import json
import logging
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["context"])
logger = logging.getLogger(__name__)

_KNOWN_TOOLS = {
    "get_calendar_events",
    "get_transactions",
    "get_emails",
    "get_routine_tasks",
    "get_contacts",
}


def _data_dir() -> str:
    base = Path(os.environ.get("EF_BASE_PATH", str(Path(__file__).parent.parent)))
    return str(base / "personal" / "data")


def _ensure_path() -> None:
    base = str(Path(__file__).parent.parent)
    if base not in sys.path:
        sys.path.insert(0, base)


class SnapshotResponse(BaseModel):
    snapshot: str
    assembled_at: str


class ToolCallRequest(BaseModel):
    tool: str
    args: Dict[str, Any] = {}


class ToolCallResponse(BaseModel):
    result: str
    error: Optional[str] = None


@router.get("/personal/context/snapshot")
async def get_snapshot() -> SnapshotResponse:
    _ensure_path()
    from personal.context_assembler import ContextAssembler
    assembler = ContextAssembler(data_dir=_data_dir())
    snapshot = assembler.build_snapshot()
    return SnapshotResponse(
        snapshot=snapshot,
        assembled_at=datetime.utcnow().isoformat(),
    )


@router.post("/personal/context/tool")
async def execute_tool(body: ToolCallRequest) -> ToolCallResponse:
    if body.tool not in _KNOWN_TOOLS:
        return ToolCallResponse(result="", error=f"unknown tool: {body.tool}")
    _ensure_path()
    try:
        result = _dispatch(body.tool, body.args)
        return ToolCallResponse(result=json.dumps(result), error=None)
    except Exception as exc:
        logger.warning("Tool %s failed: %s", body.tool, exc)
        return ToolCallResponse(result="", error=str(exc))


def _dispatch(tool: str, args: Dict[str, Any]) -> Any:
    data_dir = _data_dir()
    if tool == "get_calendar_events":
        return _get_calendar_events(data_dir, args)
    if tool == "get_transactions":
        return _get_transactions(data_dir, args)
    if tool == "get_emails":
        return _get_emails(data_dir, args)
    if tool == "get_routine_tasks":
        return _get_routine_tasks(data_dir, args)
    if tool == "get_contacts":
        return _get_contacts(data_dir, args)
    raise ValueError(f"unhandled tool: {tool}")


def _get_calendar_events(data_dir: str, args: Dict[str, Any]) -> list:
    from personal.calendar_store import CalendarStore
    from datetime import date, timedelta
    start = args.get("date") or str(date.today())
    days = int(args.get("days", 7))
    end = str(date.fromisoformat(start) + timedelta(days=days - 1))
    store = CalendarStore(data_dir=data_dir)
    return store.list_events(start=start, end=end)


def _get_transactions(data_dir: str, args: Dict[str, Any]) -> list:
    from personal.finance_store import FinanceStore
    from datetime import date
    month = args.get("month") or date.today().strftime("%Y-%m")
    account_id = args.get("account_id") or None
    category = args.get("category") or None
    store = FinanceStore(data_dir=data_dir)
    return store.list_transactions(month=month, account_id=account_id, category=category)


def _get_emails(data_dir: str, args: Dict[str, Any]) -> list:
    from personal.gmail_provider import GmailProvider
    limit = int(args.get("limit", 10))
    unread_only = args.get("unread_only", True)
    provider = GmailProvider(data_dir=data_dir)
    query = "is:unread" if unread_only else None
    result = provider.list_threads(query=query, max_results=limit)
    threads = result.get("threads", [])
    return [
        {
            "id": t.get("id"),
            "subject": t.get("subject"),
            "from": t.get("from"),
            "date": t.get("date"),
            "snippet": t.get("snippet"),
            "unread": t.get("unread"),
        }
        for t in threads[:limit]
    ]


def _get_routine_tasks(data_dir: str, args: Dict[str, Any]) -> list:
    from personal.routine_store import BlockStore
    from datetime import date
    task_date = args.get("date") or str(date.today())
    store = BlockStore(data_dir=data_dir)
    return store.list_blocks(date=task_date)


def _get_contacts(data_dir: str, args: Dict[str, Any]) -> list:
    from personal.contacts_store import ContactsStore
    query = args.get("query", "")
    store = ContactsStore(data_dir=data_dir)
    contacts = store.list_contacts()
    if query:
        q = query.lower()
        contacts = [
            c for c in contacts
            if q in c.get("name", "").lower() or q in c.get("email", "").lower()
        ]
    return contacts[:20]
```

- [ ] **Step 4: Register the router in `sidecar/server.py`**

Open `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/server.py`.

After line 21 (`from sidecar.accounts_endpoint import router as accounts_router`), add:

```python
from sidecar.context_endpoint import router as context_router
```

After line 42 (`app.include_router(accounts_router)`), add:

```python
app.include_router(context_router)
```

- [ ] **Step 5: Run tests — confirm they pass**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python3 -m pytest tests/test_context_endpoint.py -v
```

Expected: all 7 tests PASS

- [ ] **Step 6: Run full test suite to verify no regressions**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python3 -m pytest tests/ -v --tb=short 2>&1 | tail -20
```

Expected: all previously passing tests still pass

- [ ] **Step 7: Commit**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
git add sidecar/context_endpoint.py sidecar/server.py tests/test_context_endpoint.py
git commit -m "feat: add context endpoint (snapshot + tool executor)"
```

---

## Task 3: LLMClient Tool Calling

**Files:**
- Modify: `src/cortex/adapters/llm/LLMClient.ts`
- Test: `tests/cortex/contextLayer.test.ts` (LLMClient section)

All commands run from `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/`.

- [ ] **Step 1: Write failing test**

Create `tests/cortex/contextLayer.test.ts` — all imports for both Task 3 and Task 4 live here at the top so appending test suites later won't require adding imports mid-file:

```typescript
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { LLMClient, type ToolDefinition } from '../../dist-app/src/cortex/adapters/llm/LLMClient.js';
import { ConversationAgent } from '../../dist-app/src/cortex/agents/conversationAgent.js';
import { clearCircuitBreakerRegistry } from '../../dist-app/src/utils/circuitBreaker.js';

const logger = { info: () => {}, warn: () => {} };

const TEST_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_calendar_events',
      description: 'Get calendar events',
      parameters: { type: 'object', properties: {} },
    },
  },
];

describe('LLMClient — chatWithTools', () => {
  let originalFetch: typeof globalThis.fetch;

  before(() => { originalFetch = globalThis.fetch; });
  after(() => { globalThis.fetch = originalFetch; });
  beforeEach(() => { clearCircuitBreakerRegistry(); });

  it('returns fallback with no tool_calls when disabled', async () => {
    const client = new LLMClient(logger, { enabled: false });
    const result = await client.chatWithTools(
      [{ role: 'user', content: 'What is on my calendar?' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'fallback');
    assert.ok(!result.tool_calls?.length);
  });

  it('returns tool_calls when OpenAI responds with finish_reason tool_calls', async () => {
    const client = new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => '',
      json: async () => ({
        choices: [{
          message: {
            content: '',
            tool_calls: [{
              id: 'call_abc',
              type: 'function',
              function: { name: 'get_calendar_events', arguments: '{"date":"2026-04-12"}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
        model: 'gpt-4o-mini',
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      }),
    }) as any;

    const result = await client.chatWithTools(
      [{ role: 'user', content: 'What is on my calendar today?' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'tool_calls');
    assert.equal(result.tool_calls?.length, 1);
    assert.equal(result.tool_calls?.[0].function.name, 'get_calendar_events');
  });

  it('returns content normally when OpenAI responds without tool_calls', async () => {
    const client = new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => '',
      json: async () => ({
        choices: [{
          message: { content: 'You have 3 events today.' },
          finish_reason: 'stop',
        }],
        model: 'gpt-4o-mini',
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      }),
    }) as any;

    const result = await client.chatWithTools(
      [{ role: 'user', content: 'What is on my calendar?' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'stop');
    assert.equal(result.content, 'You have 3 events today.');
    assert.ok(!result.tool_calls?.length);
  });

  it('falls back when fetch throws', async () => {
    const client = new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
    globalThis.fetch = async () => { throw new Error('network error'); };

    const result = await client.chatWithTools(
      [{ role: 'user', content: 'test' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'fallback');
  });

  it('exposes systemPrompt getter', () => {
    const client = new LLMClient(logger, { enabled: false });
    assert.equal(typeof client.systemPrompt, 'string');
    assert.ok(client.systemPrompt.length > 0);
  });
});
```

- [ ] **Step 2: Build — confirm compile fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app 2>&1 | grep -E "error TS|chatWithTools|systemPrompt" | head -10
```

Expected: TypeScript errors because `chatWithTools`, `ToolDefinition`, `LLMToolResponse` don't exist yet.

- [ ] **Step 3: Update `src/cortex/adapters/llm/LLMClient.ts`**

**3a. Rename `systemPrompt` field to `_systemPrompt`** — find every occurrence of `this.systemPrompt` in the file and replace with `this._systemPrompt`. Also rename the field declaration from `private readonly systemPrompt` to `private readonly _systemPrompt`.

The field is declared on line 92: `private readonly systemPrompt: string;`

Change to: `private readonly _systemPrompt: string;`

Also update the constructor assignment on line 103:
`this.systemPrompt = config?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;`
→ `this._systemPrompt = config?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;`

Then replace every `this.systemPrompt` reference (in `chat`, `chatStream`, `ask`) with `this._systemPrompt`.

**3b. Add new types and interfaces** — insert after the existing `LLMClientConfig` interface (after line 32):

```typescript
export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface LLMToolResponse extends LLMResponse {
  tool_calls?: ToolCall[];
}
```

**3c. Update `ChatMessage` interface** (currently lines 12–15) to add optional fields:

```typescript
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;    // required when role === 'tool'
  tool_calls?: ToolCall[];  // present on assistant messages requesting tool calls
}
```

**3d. Add `systemPrompt` getter and `chatWithTools()` method** — add inside the `LLMClient` class, before the `fallbackResponse` method:

```typescript
get systemPrompt(): string {
  return this._systemPrompt;
}

/**
 * Chat completion with OpenAI function calling support.
 * Returns tool_calls when finish_reason is 'tool_calls', content otherwise.
 */
async chatWithTools(
  messages: ChatMessage[],
  tools: ToolDefinition[],
  opts?: { temperature?: number; maxTokens?: number },
): Promise<LLMToolResponse> {
  if (!this.isEnabled) {
    return { ...this.fallbackResponse(messages) };
  }

  if (this.db) {
    try {
      const { checkBudget } = await import('../../../services/aiCostControl.js');
      const budget = checkBudget(this.db, 'system:cortex');
      if (!budget.allowed) {
        this.logger.warn({}, 'Cortex LLM budget exhausted — using fallback');
        return { ...this.fallbackResponse(messages) };
      }
    } catch { /* non-blocking */ }
  }

  const fullMessages = messages[0]?.role === 'system'
    ? messages
    : [{ role: 'system' as const, content: this._systemPrompt }, ...messages];

  try {
    const cb = openaiCircuitBreaker(this.logger);
    const response = await cb.exec(() =>
      fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.model,
          messages: fullMessages.map((m) => ({
            role: m.role,
            content: m.content,
            ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
            ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
          })),
          max_tokens: opts?.maxTokens ?? this.maxTokens,
          temperature: opts?.temperature ?? this.temperature,
          tools,
          tool_choice: 'auto',
        }),
        signal: AbortSignal.timeout(30_000),
      }),
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => 'unknown');
      this.logger.warn({ status: response.status }, `LLM API error: ${errText}`);
      return { ...this.fallbackResponse(messages) };
    }

    const data = (await response.json()) as {
      choices: Array<{
        message: { content: string; tool_calls?: ToolCall[] };
        finish_reason: string;
      }>;
      model: string;
      usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    };

    const choice = data.choices?.[0];
    if (!choice) {
      return { ...this.fallbackResponse(messages) };
    }

    const tokens = {
      prompt: data.usage?.prompt_tokens ?? 0,
      completion: data.usage?.completion_tokens ?? 0,
      total: data.usage?.total_tokens ?? 0,
    };

    if (this.db && tokens.total > 0) {
      try {
        const { recordUsage } = await import('../../../services/aiCostControl.js');
        const costUsd = (tokens.prompt * 0.00000015) + (tokens.completion * 0.0000006);
        recordUsage(this.db, {
          personId: 'system:cortex',
          service: 'chat',
          model: this.model,
          inputTokens: tokens.prompt,
          outputTokens: tokens.completion,
          costUsd,
        });
      } catch { /* non-blocking */ }
    }

    this.logger.info(
      { model: data.model, tokens: tokens.total, finish_reason: choice.finish_reason },
      'LLM chatWithTools completion',
    );

    if (choice.finish_reason === 'tool_calls' && choice.message.tool_calls?.length) {
      return {
        content: choice.message.content ?? '',
        model: data.model,
        tokens_used: tokens,
        finish_reason: choice.finish_reason,
        tool_calls: choice.message.tool_calls,
      };
    }

    return {
      content: choice.message.content ?? '',
      model: data.model,
      tokens_used: tokens,
      finish_reason: choice.finish_reason,
    };
  } catch (err: unknown) {
    this.logger.warn({ error: (err as Error).message }, 'LLM chatWithTools failed — fallback');
    return { ...this.fallbackResponse(messages) };
  }
}
```

- [ ] **Step 4: Build — confirm it compiles**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app 2>&1 | tail -5
```

Expected: exit 0, no TypeScript errors

- [ ] **Step 5: Run LLMClient tests — confirm they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --experimental-strip-types --test tests/cortex/contextLayer.test.ts 2>&1 | tail -20
```

Expected: 5 passing tests in the `LLMClient — chatWithTools` suite

- [ ] **Step 6: Run full test suite to verify no regressions**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm test 2>&1 | tail -20
```

Expected: all previously passing tests still pass

- [ ] **Step 7: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add src/cortex/adapters/llm/LLMClient.ts tests/cortex/contextLayer.test.ts
git commit -m "feat: add chatWithTools and tool call types to LLMClient"
```

---

## Task 4: ConversationAgent Personal Context

**Files:**
- Modify: `src/cortex/agents/conversationAgent.ts`
- Test: `tests/cortex/contextLayer.test.ts` (append ConversationAgent section)

All commands run from `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/`.

- [ ] **Step 1: Append ConversationAgent tests to `tests/cortex/contextLayer.test.ts`**

Append to the end of the existing file (imports are already at the top from Task 3):

```typescript
describe('ConversationAgent — personal context', () => {
  let db: Database.Database;
  let originalFetch: typeof globalThis.fetch;

  before(() => {
    originalFetch = globalThis.fetch;
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
  });

  after(() => {
    globalThis.fetch = originalFetch;
    db.close();
  });

  beforeEach(() => { clearCircuitBreakerRegistry(); });

  function makeLLM(fetchImpl?: typeof globalThis.fetch) {
    return new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
  }

  it('injects personal_snapshot action when sidecar responds', async () => {
    const snapshotFetch = async (url: unknown) => {
      const u = url as string;
      if (u.includes('/personal/context/snapshot')) {
        return {
          ok: true,
          json: async () => ({ snapshot: 'Today: Monday\nCALENDAR: 2 events', assembled_at: '' }),
        } as any;
      }
      // LLM call
      return {
        ok: true,
        text: async () => '',
        json: async () => ({
          choices: [{ message: { content: 'You have 2 events.' }, finish_reason: 'stop' }],
          model: 'gpt-4o-mini',
          usage: { prompt_tokens: 50, completion_tokens: 20, total_tokens: 70 },
        }),
      } as any;
    };
    globalThis.fetch = snapshotFetch;

    const agent = new ConversationAgent(db, logger, null, null, makeLLM());
    const result = await agent.handle({
      category: 'user_request',
      sub_category: 'query',
      confidence: 0.9,
      entities: {},
      parameters: { text: 'What is on my calendar today?' },
    });

    assert.equal(result.success, true);
    assert.ok(result.actions.includes('personal_snapshot'));
  });

  it('proceeds without snapshot when sidecar is down', async () => {
    globalThis.fetch = async (url: unknown) => {
      const u = url as string;
      if (u.includes('/personal/context/snapshot')) {
        throw new Error('connection refused');
      }
      return {
        ok: true,
        text: async () => '',
        json: async () => ({
          choices: [{ message: { content: 'I can help with that.' }, finish_reason: 'stop' }],
          model: 'gpt-4o-mini',
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
      } as any;
    };

    const agent = new ConversationAgent(db, logger, null, null, makeLLM());
    const result = await agent.handle({
      category: 'user_request',
      sub_category: 'query',
      confidence: 0.9,
      entities: {},
      parameters: { text: 'Hello' },
    });

    assert.equal(result.success, true);
    assert.ok(!result.actions.includes('personal_snapshot'));
  });

  it('executes tool call loop and returns final response', async () => {
    let callCount = 0;
    globalThis.fetch = async (url: unknown) => {
      const u = url as string;
      if (u.includes('/personal/context/snapshot')) {
        return {
          ok: true,
          json: async () => ({ snapshot: 'Today: Monday', assembled_at: '' }),
        } as any;
      }
      if (u.includes('/personal/context/tool')) {
        return {
          ok: true,
          json: async () => ({ result: JSON.stringify([{ id: '1', title: 'Standup' }]), error: null }),
        } as any;
      }
      // LLM: first call returns tool_calls, second returns final answer
      callCount++;
      if (callCount === 1) {
        return {
          ok: true,
          text: async () => '',
          json: async () => ({
            choices: [{
              message: {
                content: '',
                tool_calls: [{
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'get_calendar_events', arguments: '{"date":"2026-04-12"}' },
                }],
              },
              finish_reason: 'tool_calls',
            }],
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 30, completion_tokens: 10, total_tokens: 40 },
          }),
        } as any;
      }
      return {
        ok: true,
        text: async () => '',
        json: async () => ({
          choices: [{ message: { content: 'You have Standup at 09:00.' }, finish_reason: 'stop' }],
          model: 'gpt-4o-mini',
          usage: { prompt_tokens: 50, completion_tokens: 15, total_tokens: 65 },
        }),
      } as any;
    };

    const agent = new ConversationAgent(db, logger, null, null, makeLLM());
    const result = await agent.handle({
      category: 'user_request',
      sub_category: 'query',
      confidence: 0.9,
      entities: {},
      parameters: { text: 'What is on my calendar today?' },
    });

    assert.equal(result.success, true);
    assert.ok(result.actions.some((a: string) => a.startsWith('tool_round:')));
    assert.equal(result.summary, 'You have Standup at 09:00.');
  });
});
```

- [ ] **Step 2: Build — confirm compile fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app 2>&1 | grep -E "error TS|fetchPersonalSnapshot|PERSONAL_CONTEXT_TOOLS" | head -10
```

Expected: The new test imports `ConversationAgent` and calls `.handle()`. At runtime the test will fail because the agent doesn't fetch snapshots or run tool loops yet. The compile will succeed (ConversationAgent exists), but the test assertions will fail.

Run tests to confirm:

```bash
NODE_ENV=test node --experimental-strip-types --test tests/cortex/contextLayer.test.ts 2>&1 | tail -20
```

Expected: New ConversationAgent tests fail — `personal_snapshot` action missing, tool_round action missing.

- [ ] **Step 3: Update `src/cortex/agents/conversationAgent.ts`**

**3a. Add imports at top of file** — after the existing imports, add:

```typescript
import type { ToolDefinition, ToolCall } from '../adapters/llm/LLMClient.js';
```

**3b. Add `PERSONAL_CONTEXT_TOOLS` constant** — add before the `ConversationAgent` class declaration:

```typescript
const PERSONAL_CONTEXT_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_calendar_events',
      description: 'Get calendar events. Use when the user asks about their schedule, upcoming events, or appointments.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Start date YYYY-MM-DD (default: today)' },
          days: { type: 'integer', description: 'Number of days to look ahead (default: 7)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_transactions',
      description: 'Get financial transactions. Use when the user asks about spending, transactions, or budget details.',
      parameters: {
        type: 'object',
        properties: {
          month: { type: 'string', description: 'Month in YYYY-MM format (default: current month)' },
          account_id: { type: 'string', description: 'Filter by account ID' },
          category: { type: 'string', description: 'Filter by category name' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_emails',
      description: 'Get email summaries from inbox. Use when the user asks about emails, messages, or their inbox.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'integer', description: 'Max number of emails to return (default: 10)' },
          unread_only: { type: 'boolean', description: 'Return only unread emails (default: true)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_routine_tasks',
      description: "Get daily routine tasks. Use when the user asks about their tasks, to-do list, or daily routine.",
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Date in YYYY-MM-DD format (default: today)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_contacts',
      description: 'Look up contacts by name or keyword.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Name or keyword to search for' },
        },
        required: ['query'],
      },
    },
  },
];
```

**3c. In `handle()`, add snapshot fetch before intelligence context (Phase 1.4)**

Locate the comment `// ── Phase 1.5: Intelligence Context ──` (around line 182). Insert immediately before it:

```typescript
      // ── Phase 1.4: Personal context snapshot ──
      const personalSnapshot = await this.fetchPersonalSnapshot();
      if (personalSnapshot) {
        contextFragments.push(`[Personal Context]\n${personalSnapshot}`);
        actions.push('personal_snapshot');
      }
```

**3d. Replace the LLM call block with the tool-call loop**

Find the current LLM call section (around line 199–221):

```typescript
      if (this.llm?.isEnabled && inputText.length > 0) {
        // Build context string for the LLM
        const contextBlock = contextFragments.length > 0
          ? contextFragments.join('\n')
          : 'No relevant context found in memory or knowledge systems.';

        try {
          const llmResponse = await this.llm.ask(inputText, contextBlock);
          summary = llmResponse.content;
          actions.push('llm_response');

          if (llmResponse.tokens_used.total > 0) {
            actions.push(`tokens:${llmResponse.tokens_used.total}`);
          }
        } catch {
          // LLM failure — fall back to context summary
          summary = this.buildFallbackSummary(contextFragments, intent);
          actions.push('llm_fallback');
        }
      } else {
        // No LLM available — return assembled context as the response
        summary = this.buildFallbackSummary(contextFragments, intent);
        if (contextFragments.length > 0) actions.push('context_response');
      }
```

Replace with:

```typescript
      if (this.llm?.isEnabled && inputText.length > 0) {
        const contextBlock = contextFragments.length > 0
          ? contextFragments.join('\n')
          : 'No relevant context found in memory or knowledge systems.';

        try {
          // Build initial messages with system prompt + context + history + user message
          const systemContent = `${this.llm.systemPrompt}\n\nRelevant context:\n${contextBlock}`;
          const llmMessages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_call_id?: string; tool_calls?: ToolCall[] }> = [
            { role: 'system', content: systemContent },
            ...(conversationHistory?.slice(-6) ?? []).map((h) => ({
              role: h.role as 'user' | 'assistant',
              content: h.content,
            })),
            { role: 'user', content: inputText },
          ];

          const MAX_TOOL_ROUNDS = 5;
          let toolRound = 0;

          while (toolRound < MAX_TOOL_ROUNDS) {
            const llmResponse = await this.llm.chatWithTools(llmMessages, PERSONAL_CONTEXT_TOOLS);

            if (!llmResponse.tool_calls?.length) {
              summary = llmResponse.content;
              actions.push('llm_response');
              if (llmResponse.tokens_used.total > 0) {
                actions.push(`tokens:${llmResponse.tokens_used.total}`);
              }
              break;
            }

            // Append assistant tool_calls message (required before tool results)
            llmMessages.push({
              role: 'assistant',
              content: '',
              tool_calls: llmResponse.tool_calls,
            });

            // Execute each tool and append results
            actions.push(`tool_round:${toolRound + 1}`);
            for (const tc of llmResponse.tool_calls) {
              const result = await this.executePersonalTool(
                tc.function.name,
                JSON.parse(tc.function.arguments),
              );
              llmMessages.push({ role: 'tool', tool_call_id: tc.id, content: result });
            }
            toolRound++;
          }

          if (toolRound >= MAX_TOOL_ROUNDS) {
            // Force final response without tools
            const finalResponse = await this.llm.chat(llmMessages);
            summary = finalResponse.content;
            actions.push('tool_limit_reached');
          }
        } catch {
          summary = this.buildFallbackSummary(contextFragments, intent);
          actions.push('llm_fallback');
        }
      } else {
        summary = this.buildFallbackSummary(contextFragments, intent);
        if (contextFragments.length > 0) actions.push('context_response');
      }
```

**3e. Add `fetchPersonalSnapshot()` and `executePersonalTool()` private methods** — add before `buildFallbackSummary`:

```typescript
  /**
   * Fetch daily personal context snapshot from the Python sidecar.
   * Returns null silently on any failure (chat proceeds without snapshot).
   */
  private async fetchPersonalSnapshot(): Promise<string | null> {
    const url = process.env.PERSONAL_AI_URL ?? 'http://localhost:8080';
    try {
      const res = await fetch(`${url}/personal/context/snapshot`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) return null;
      const data = await res.json() as { snapshot: string };
      return data.snapshot ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Execute a personal data tool call via the Python sidecar.
   * Returns a string result for inclusion in LLM messages.
   */
  private async executePersonalTool(
    tool: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    const url = process.env.PERSONAL_AI_URL ?? 'http://localhost:8080';
    try {
      const res = await fetch(`${url}/personal/context/tool`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, args }),
        signal: AbortSignal.timeout(5_000),
      });
      const data = await res.json() as { result?: string; error?: string };
      return data.error ? `Error: ${data.error}` : (data.result ?? '(no data)');
    } catch (err) {
      return `Tool execution failed: ${(err as Error).message}`;
    }
  }
```

- [ ] **Step 4: Build — confirm it compiles**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app 2>&1 | tail -5
```

Expected: exit 0, no TypeScript errors

- [ ] **Step 5: Run all contextLayer tests — confirm they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --experimental-strip-types --test tests/cortex/contextLayer.test.ts 2>&1 | tail -25
```

Expected: All 8 tests pass (5 LLMClient + 3 ConversationAgent)

- [ ] **Step 6: Run full test suite to verify no regressions**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm test 2>&1 | tail -20
```

Expected: all previously passing tests still pass

- [ ] **Step 7: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add src/cortex/agents/conversationAgent.ts tests/cortex/contextLayer.test.ts
git commit -m "feat: wire personal context snapshot and tool calling into ConversationAgent"
```
