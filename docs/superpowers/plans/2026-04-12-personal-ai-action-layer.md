# Personal AI Action Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Arc-Cortex AI the ability to take actions on your behalf — creating events, logging transactions, marking habits done, sending emails, and adding contacts — with a confirmation layer that intercepts write actions before they execute.

**Architecture:** Python sidecar gets `action_endpoint.py` with 10 write tool dispatchers. `ConversationAgent.ts` gets a second tool set, write tool interception (confirm-tier tools become `pendingAction` in the response; auto-execute tier runs immediately), and an early-return handler when the user confirms. Frontend gets `ActionConfirmBubble` rendered inside `MessageBubble` with Confirm/Cancel buttons wired through `useCortexChat`.

**Tech Stack:** Python 3.9, FastAPI, pytest (sidecar); TypeScript, Node.js built-in test runner (backend); React 19, Vitest + Testing Library (frontend).

---

## Reference: existing patterns

**Python test pattern** — follow `tests/test_context_endpoint.py`:
```python
def _make_client(tmp_path, monkeypatch):
    monkeypatch.setenv("EF_BASE_PATH", str(tmp_path))
    import importlib
    import sidecar.action_endpoint as ae
    importlib.reload(ae)
    test_app = FastAPI()
    test_app.include_router(ae.router)
    return TestClient(test_app)
```

**TypeScript test run command** (from arc-core root):
```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cortex/actionLayer.test.ts
```

**Python test run command** (from Enterprise Fleet/system):
```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system" && python -m pytest tests/test_action_endpoint.py -v
```

---

## File Map

| Action | File |
|--------|------|
| Create | `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/action_endpoint.py` |
| Modify | `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/server.py` |
| Create | `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/tests/test_action_endpoint.py` |
| Modify | `src/cortex/agents/conversationAgent.ts` |
| Modify | `src/cortex/runtime/cortexEngine.ts` |
| Modify | `src/cortex/routes/cortex.chat.routes.ts` |
| Create | `tests/cortex/actionLayer.test.ts` |
| Create | `web/cortex/components/ActionConfirmBubble.tsx` |
| Modify | `web/cortex/components/MessageBubble.tsx` |
| Modify | `web/cortex/hooks/useCortexChat.ts` |
| Modify | `web/cortex/components/ChatView.tsx` |
| Modify | `web/shared/lib/api-client.ts` |

---

## Task 1: Python sidecar — `action_endpoint.py` + tests

**Files:**
- Create: `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/action_endpoint.py`
- Create: `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/tests/test_action_endpoint.py`
- Modify: `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/server.py`

- [ ] **Step 1: Write the failing tests**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/tests/test_action_endpoint.py`:

```python
"""Tests for action_endpoint FastAPI routes."""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import json
import pytest
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient


def _make_client(tmp_path, monkeypatch):
    monkeypatch.setenv("EF_BASE_PATH", str(tmp_path))
    import importlib
    import sidecar.action_endpoint as ae
    importlib.reload(ae)
    test_app = FastAPI()
    test_app.include_router(ae.router)
    return TestClient(test_app)


class TestActionEndpoint:

    def test_unknown_tool_returns_error(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        resp = client.post("/personal/action/tool", json={"tool": "do_magic", "args": {}})
        assert resp.status_code == 200
        assert resp.json()["error"] == "unknown tool: do_magic"

    def test_create_event_returns_result(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        mock_event = {"id": "e1", "title": "Standup", "date": "2026-04-14",
                      "time": "09:00", "duration_min": 30, "color": "blue", "notes": ""}
        with patch("personal.calendar_store.CalendarStore.create_event", return_value=mock_event):
            resp = client.post("/personal/action/tool", json={
                "tool": "create_event",
                "args": {"title": "Standup", "date": "2026-04-14", "time": "09:00", "duration_min": 30},
            })
        assert resp.status_code == 200
        result = json.loads(resp.json()["result"])
        assert result["title"] == "Standup"
        assert resp.json()["error"] is None

    def test_delete_event_returns_confirmation(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        with patch("personal.calendar_store.CalendarStore.delete_event", return_value=None):
            resp = client.post("/personal/action/tool", json={
                "tool": "delete_event",
                "args": {"event_id": "e1"},
            })
        assert resp.status_code == 200
        assert "deleted" in resp.json()["result"]
        assert resp.json()["error"] is None

    def test_log_transaction_returns_result(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        mock_txn = {"id": "t1", "amount": 45.0, "category": "Groceries",
                    "type": "expense", "date": "2026-04-12"}
        with patch("personal.finance_store.FinanceStore.create_transaction", return_value=mock_txn):
            resp = client.post("/personal/action/tool", json={
                "tool": "log_transaction",
                "args": {"amount": 45.0, "category": "Groceries"},
            })
        result = json.loads(resp.json()["result"])
        assert result["category"] == "Groceries"
        assert resp.json()["error"] is None

    def test_update_budget_finds_by_category(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        budgets = [{"id": "b1", "category": "Dining", "amount": 200.0}]
        updated = {"id": "b1", "category": "Dining", "amount": 300.0}
        with patch("personal.finance_store.FinanceStore.list_budgets", return_value=budgets), \
             patch("personal.finance_store.FinanceStore.update_budget", return_value=updated):
            resp = client.post("/personal/action/tool", json={
                "tool": "update_budget",
                "args": {"category": "Dining", "amount": 300.0},
            })
        result = json.loads(resp.json()["result"])
        assert result["amount"] == 300.0

    def test_update_budget_unknown_category_returns_error(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        with patch("personal.finance_store.FinanceStore.list_budgets", return_value=[]):
            resp = client.post("/personal/action/tool", json={
                "tool": "update_budget",
                "args": {"category": "NonExistent", "amount": 100.0},
            })
        assert resp.json()["error"] is not None
        assert "no budget found" in resp.json()["error"]

    def test_mark_habit_done_returns_status(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        habits = [{"id": "h1", "title": "Workout", "time": "07:00",
                   "duration_min": 45, "color": "green"}]
        with patch("personal.routine_store.HabitStore.list_habits", return_value=habits), \
             patch("personal.routine_store.CompletionStore.toggle", return_value=True):
            resp = client.post("/personal/action/tool", json={
                "tool": "mark_habit_done",
                "args": {"habit_title": "workout"},
            })
        assert resp.status_code == 200
        assert "done" in resp.json()["result"]
        assert resp.json()["error"] is None

    def test_mark_habit_done_unknown_habit_returns_error(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        with patch("personal.routine_store.HabitStore.list_habits", return_value=[]):
            resp = client.post("/personal/action/tool", json={
                "tool": "mark_habit_done",
                "args": {"habit_title": "nonexistent"},
            })
        assert resp.json()["error"] is not None

    def test_create_block_returns_result(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        mock_block = {"id": "bl1", "title": "Walk", "date": "2026-04-12",
                      "time": "19:00", "duration_min": 30, "color": "blue"}
        with patch("personal.routine_store.BlockStore.create_block", return_value=mock_block):
            resp = client.post("/personal/action/tool", json={
                "tool": "create_block",
                "args": {"title": "Walk", "date": "2026-04-12", "time": "19:00"},
            })
        result = json.loads(resp.json()["result"])
        assert result["title"] == "Walk"

    def test_create_contact_returns_result(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        mock_contact = {"id": "c1", "name": "Alice",
                        "email": "alice@example.com", "source": "local"}
        with patch("personal.contacts_store.ContactStore.create_contact",
                   return_value=mock_contact):
            resp = client.post("/personal/action/tool", json={
                "tool": "create_contact",
                "args": {"name": "Alice", "email": "alice@example.com"},
            })
        result = json.loads(resp.json()["result"])
        assert result["name"] == "Alice"

    def test_tool_exception_returns_error_not_500(self, tmp_path, monkeypatch):
        client = _make_client(tmp_path, monkeypatch)
        with patch("personal.calendar_store.CalendarStore.create_event",
                   side_effect=RuntimeError("disk full")):
            resp = client.post("/personal/action/tool", json={
                "tool": "create_event",
                "args": {"title": "Test", "date": "2026-04-14", "time": "10:00"},
            })
        assert resp.status_code == 200
        assert resp.json()["error"] is not None
        assert "disk full" in resp.json()["error"]
```

- [ ] **Step 2: Run — verify tests fail**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system" && python -m pytest tests/test_action_endpoint.py -v 2>&1 | head -20
```

Expected: `ModuleNotFoundError: No module named 'sidecar.action_endpoint'`

- [ ] **Step 3: Create `action_endpoint.py`**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/action_endpoint.py`:

```python
"""Action Layer endpoints: write tool execution on behalf of the user."""
from __future__ import annotations

import json
import logging
import os
import sys
from datetime import date
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter
from pydantic import BaseModel

_PROJECT_ROOT = str(Path(__file__).parent.parent)
if _PROJECT_ROOT not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT)

router = APIRouter(tags=["actions"])
logger = logging.getLogger(__name__)

_KNOWN_ACTION_TOOLS = {
    "create_event",
    "delete_event",
    "log_transaction",
    "update_budget",
    "mark_habit_done",
    "create_block",
    "send_email",
    "reply_email",
    "trash_thread",
    "create_contact",
}


def _data_dir() -> str:
    base = Path(os.environ.get("EF_BASE_PATH", str(Path(__file__).parent.parent)))
    return str(base / "personal" / "data")


class ActionToolRequest(BaseModel):
    tool: str
    args: Dict[str, Any] = {}


class ActionToolResponse(BaseModel):
    result: str
    error: Optional[str] = None


@router.post("/personal/action/tool")
async def execute_action(body: ActionToolRequest) -> ActionToolResponse:
    if body.tool not in _KNOWN_ACTION_TOOLS:
        return ActionToolResponse(result="", error=f"unknown tool: {body.tool}")
    try:
        result = _dispatch_action(body.tool, body.args)
        out = json.dumps(result) if not isinstance(result, str) else result
        return ActionToolResponse(result=out, error=None)
    except Exception as exc:
        logger.warning("Action tool %s failed: %s", body.tool, exc)
        return ActionToolResponse(result="", error=str(exc))


def _dispatch_action(tool: str, args: Dict[str, Any]) -> Any:
    data_dir = _data_dir()
    if tool == "create_event":
        return _create_event(data_dir, args)
    if tool == "delete_event":
        return _delete_event(data_dir, args)
    if tool == "log_transaction":
        return _log_transaction(data_dir, args)
    if tool == "update_budget":
        return _update_budget(data_dir, args)
    if tool == "mark_habit_done":
        return _mark_habit_done(data_dir, args)
    if tool == "create_block":
        return _create_block(data_dir, args)
    if tool == "send_email":
        return _send_email(data_dir, args)
    if tool == "reply_email":
        return _reply_email(data_dir, args)
    if tool == "trash_thread":
        return _trash_thread(data_dir, args)
    if tool == "create_contact":
        return _create_contact(data_dir, args)
    raise ValueError(f"unhandled tool: {tool}")


def _create_event(data_dir: str, args: Dict[str, Any]) -> Dict[str, Any]:
    from personal.calendar_store import CalendarStore
    store = CalendarStore(data_dir=data_dir)
    return store.create_event(
        title=str(args["title"]),
        date=str(args.get("date") or str(date.today())),
        time=str(args.get("time", "09:00")),
        duration_min=int(args.get("duration_min", 60)),
        color=str(args.get("color", "blue")),
        notes=str(args.get("notes", "")),
    )


def _delete_event(data_dir: str, args: Dict[str, Any]) -> str:
    from personal.calendar_store import CalendarStore
    CalendarStore(data_dir=data_dir).delete_event(str(args["event_id"]))
    return "Event deleted."


def _log_transaction(data_dir: str, args: Dict[str, Any]) -> Dict[str, Any]:
    from personal.finance_store import FinanceStore
    return FinanceStore(data_dir=data_dir).create_transaction(
        amount=float(args["amount"]),
        category=str(args["category"]),
        description=str(args.get("description", "")),
        date=str(args.get("date") or str(date.today())),
        type=str(args.get("type", "expense")),
    )


def _update_budget(data_dir: str, args: Dict[str, Any]) -> Dict[str, Any]:
    from personal.finance_store import FinanceStore
    store = FinanceStore(data_dir=data_dir)
    category = str(args["category"]).lower()
    match = next(
        (b for b in store.list_budgets() if b.get("category", "").lower() == category),
        None,
    )
    if match is None:
        raise ValueError(f"no budget found for category: {args['category']}")
    return store.update_budget(match["id"], amount=float(args["amount"]))


def _mark_habit_done(data_dir: str, args: Dict[str, Any]) -> str:
    from personal.routine_store import HabitStore, CompletionStore
    title = str(args["habit_title"]).lower()
    habits = HabitStore(data_dir=data_dir).list_habits()
    match = next((h for h in habits if h.get("title", "").lower() == title), None)
    if match is None:
        raise ValueError(f"habit not found: {args['habit_title']}")
    habit_date = str(args.get("date") or str(date.today()))
    done = CompletionStore(data_dir=data_dir).toggle(match["id"], habit_date)
    status = "done" if done else "undone"
    return f"Habit '{match['title']}' marked {status} for {habit_date}."


def _create_block(data_dir: str, args: Dict[str, Any]) -> Dict[str, Any]:
    from personal.routine_store import BlockStore
    return BlockStore(data_dir=data_dir).create_block(
        title=str(args["title"]),
        date=str(args.get("date") or str(date.today())),
        time=str(args.get("time", "09:00")),
        duration_min=int(args.get("duration_min", 30)),
        color=str(args.get("color", "blue")),
    )


def _send_email(data_dir: str, args: Dict[str, Any]) -> str:
    from personal.gmail_provider import GmailProvider
    provider = GmailProvider(
        data_dir=data_dir,
        client_id=os.environ.get("GOOGLE_CLIENT_ID", ""),
        client_secret=os.environ.get("GOOGLE_CLIENT_SECRET", ""),
    )
    to = args["to"]
    if isinstance(to, str):
        to = [to]
    provider.send(to=to, subject=str(args["subject"]), body_html=str(args["body"]))
    return f"Email sent to {', '.join(to)}."


def _reply_email(data_dir: str, args: Dict[str, Any]) -> str:
    from personal.gmail_provider import GmailProvider
    provider = GmailProvider(
        data_dir=data_dir,
        client_id=os.environ.get("GOOGLE_CLIENT_ID", ""),
        client_secret=os.environ.get("GOOGLE_CLIENT_SECRET", ""),
    )
    thread_id = str(args["thread_id"])
    thread = provider.get_thread(thread_id)
    messages = thread.get("messages", [])
    last_message_id = messages[-1]["id"] if messages else None
    from_addr = thread.get("from", "")
    subject = thread.get("subject", "")
    reply_subject = subject if subject.startswith("Re:") else f"Re: {subject}"
    provider.send(
        to=[from_addr] if from_addr else [],
        subject=reply_subject,
        body_html=str(args["body"]),
        thread_id=thread_id,
        reply_to_message_id=last_message_id,
    )
    return "Reply sent."


def _trash_thread(data_dir: str, args: Dict[str, Any]) -> str:
    from personal.gmail_provider import GmailProvider
    GmailProvider(
        data_dir=data_dir,
        client_id=os.environ.get("GOOGLE_CLIENT_ID", ""),
        client_secret=os.environ.get("GOOGLE_CLIENT_SECRET", ""),
    ).trash_thread(str(args["thread_id"]))
    return "Thread moved to trash."


def _create_contact(data_dir: str, args: Dict[str, Any]) -> Dict[str, Any]:
    from personal.contacts_store import ContactStore
    return ContactStore(data_dir=data_dir).create_contact(
        name=str(args["name"]),
        email=str(args.get("email", "")),
        phone=str(args.get("phone", "")),
    )
```

- [ ] **Step 4: Register in `server.py`**

In `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/server.py`, add after the existing context router import and registration:

```python
from sidecar.action_endpoint import router as action_router
# ...
app.include_router(action_router)
```

- [ ] **Step 5: Run tests — verify they pass**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system" && python -m pytest tests/test_action_endpoint.py -v
```

Expected: 11 tests pass.

- [ ] **Step 6: Commit**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
git add sidecar/action_endpoint.py sidecar/server.py tests/test_action_endpoint.py
git commit -m "feat(sidecar): add action_endpoint with 10 write tool dispatchers"
```

---

## Task 2: TypeScript — `PERSONAL_ACTION_TOOLS`, action sets, `executeActionTool`, `buildActionSummary`

**Files:**
- Modify: `src/cortex/agents/conversationAgent.ts`
- Create: `tests/cortex/actionLayer.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `tests/cortex/actionLayer.test.ts`:

```typescript
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { LLMClient } from '../../dist-app/src/cortex/adapters/llm/LLMClient.js';
import { ConversationAgent } from '../../dist-app/src/cortex/agents/conversationAgent.js';
import { clearCircuitBreakerRegistry } from '../../dist-app/src/utils/circuitBreaker.js';

const logger = { info: () => {}, warn: () => {} };

describe('ConversationAgent — action layer', () => {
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

  function makeLLM() {
    return new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
  }

  it('confirm-tier write tool call → pendingAction in data, sidecar not called', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';
    let actionToolCalled = false;

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return { ok: true, json: async () => ({ snapshot: 'Today: Sunday', assembled_at: '' }) } as any;
        }
        if (u.includes('/kb/search')) {
          return { ok: true, json: async () => ({ chunks: [] }) } as any;
        }
        if (u.includes('/personal/action/tool')) {
          actionToolCalled = true;
          return { ok: true, text: async () => '', json: async () => ({ result: '{}', error: null }) } as any;
        }
        // LLM: returns create_event tool call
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
                  function: { name: 'create_event', arguments: '{"title":"Meeting","date":"2026-04-14","time":"14:00","duration_min":60}' },
                }],
              },
              finish_reason: 'tool_calls',
            }],
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 30, completion_tokens: 10, total_tokens: 40 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Schedule a meeting on Tuesday at 2pm' },
      });

      assert.equal(result.success, true);
      assert.ok(result.data?.pendingAction, 'pendingAction should be present in data');
      assert.equal((result.data?.pendingAction as any).tool, 'create_event');
      assert.equal((result.data?.pendingAction as any).tier, 'confirm');
      assert.ok(!actionToolCalled, 'action sidecar should NOT be called before confirmation');
      assert.ok(result.actions.some((a: string) => a.startsWith('pending_action:')));
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });

  it('auto-execute tool (mark_habit_done) → sidecar called immediately, no pendingAction', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';
    let actionToolCalled = false;
    let llmCallCount = 0;

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return { ok: true, json: async () => ({ snapshot: 'Today: Sunday', assembled_at: '' }) } as any;
        }
        if (u.includes('/kb/search')) {
          return { ok: true, json: async () => ({ chunks: [] }) } as any;
        }
        if (u.includes('/personal/action/tool')) {
          actionToolCalled = true;
          return { ok: true, text: async () => '', json: async () => ({ result: 'Habit \'Workout\' marked done for 2026-04-12.', error: null }) } as any;
        }
        // LLM: first call returns mark_habit_done, second returns final answer
        llmCallCount++;
        if (llmCallCount === 1) {
          return {
            ok: true, text: async () => '',
            json: async () => ({
              choices: [{
                message: { content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'mark_habit_done', arguments: '{"habit_title":"Workout"}' } }] },
                finish_reason: 'tool_calls',
              }],
              model: 'gpt-4o-mini', usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
            }),
          } as any;
        }
        return {
          ok: true, text: async () => '',
          json: async () => ({
            choices: [{ message: { content: 'Workout marked as done!' }, finish_reason: 'stop' }],
            model: 'gpt-4o-mini', usage: { prompt_tokens: 30, completion_tokens: 8, total_tokens: 38 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Mark my workout as done' },
      });

      assert.equal(result.success, true);
      assert.ok(actionToolCalled, 'action sidecar SHOULD be called for auto-execute tools');
      assert.ok(!result.data?.pendingAction, 'no pendingAction for auto-execute tools');
      assert.ok(result.actions.some((a: string) => a.startsWith('auto_executed:')));
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });

  it('always_confirm tool (send_email) → pendingAction with tier always_confirm', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return { ok: true, json: async () => ({ snapshot: 'Today: Sunday', assembled_at: '' }) } as any;
        }
        if (u.includes('/kb/search')) {
          return { ok: true, json: async () => ({ chunks: [] }) } as any;
        }
        return {
          ok: true, text: async () => '',
          json: async () => ({
            choices: [{
              message: { content: '', tool_calls: [{ id: 'call_2', type: 'function', function: { name: 'send_email', arguments: '{"to":"alice@example.com","subject":"Hello","body":"Hi Alice!"}' } }] },
              finish_reason: 'tool_calls',
            }],
            model: 'gpt-4o-mini', usage: { prompt_tokens: 25, completion_tokens: 10, total_tokens: 35 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Send an email to Alice saying hi' },
      });

      assert.equal(result.success, true);
      assert.ok(result.data?.pendingAction);
      assert.equal((result.data?.pendingAction as any).tier, 'always_confirm');
      assert.equal((result.data?.pendingAction as any).tool, 'send_email');
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });

  it('confirmed: true + pendingAction → executes action, skips LLM', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';
    let llmCalled = false;
    let actionToolCalled = false;

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/action/tool')) {
          actionToolCalled = true;
          return { ok: true, text: async () => '', json: async () => ({ result: 'Done — Meeting added.', error: null }) } as any;
        }
        // Any other fetch (LLM, snapshot) should not be called
        llmCalled = true;
        return { ok: true, text: async () => '', json: async () => ({}) } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: {
          text: 'yes',
          confirmed: true,
          pendingAction: {
            tool: 'create_event',
            args: { title: 'Meeting', date: '2026-04-14', time: '14:00', duration_min: 60 },
            summary: 'Create event: Meeting — Tuesday Apr 14 at 2:00pm (1hr)',
            tier: 'confirm',
          },
        },
      });

      assert.equal(result.success, true);
      assert.ok(actionToolCalled, 'action sidecar MUST be called on confirm');
      assert.ok(!llmCalled, 'LLM must NOT be called when executing confirmed action');
      assert.ok(result.actions.some((a: string) => a.startsWith('action_executed:')));
      assert.equal(result.summary, 'Done — Meeting added.');
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });
});
```

- [ ] **Step 2: Build and run — verify tests fail**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npm run build:app 2>&1 | tail -5
NODE_ENV=test node --experimental-strip-types --test tests/cortex/actionLayer.test.ts 2>&1 | tail -10
```

Expected: tests fail (PERSONAL_ACTION_TOOLS not defined, executeActionTool not found).

- [ ] **Step 3: Add `PERSONAL_ACTION_TOOLS`, action sets, `executeActionTool`, `buildActionSummary` to `conversationAgent.ts`**

In `src/cortex/agents/conversationAgent.ts`, add after the existing `PERSONAL_CONTEXT_TOOLS` constant:

```typescript
// ─── Action Layer ─────────────────────────────────────────────────────────────

interface PendingAction {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  tier: 'confirm' | 'always_confirm';
}

const AUTO_EXECUTE_TOOLS = new Set(['mark_habit_done']);

const CONFIRM_TOOLS = new Set([
  'create_event', 'log_transaction', 'update_budget', 'create_block', 'create_contact',
]);

const ALWAYS_CONFIRM_TOOLS = new Set([
  'delete_event', 'send_email', 'reply_email', 'trash_thread',
]);

function buildActionSummary(tool: string, args: Record<string, unknown>): string {
  switch (tool) {
    case 'create_event':
      return `Create event: ${args.title} — ${args.date} at ${args.time}${args.duration_min ? ` (${args.duration_min}min)` : ''}`;
    case 'delete_event':
      return `Delete event ID: ${args.event_id}`;
    case 'log_transaction':
      return `Log ${args.type ?? 'expense'}: $${args.amount} — ${args.category}${args.description ? ` (${args.description})` : ''}`;
    case 'update_budget':
      return `Update ${args.category} budget to $${args.amount}`;
    case 'mark_habit_done':
      return `Mark habit done: ${args.habit_title}${args.date ? ` on ${args.date}` : ' (today)'}`;
    case 'create_block':
      return `Add routine block: ${args.title} — ${args.date} at ${args.time}${args.duration_min ? ` (${args.duration_min}min)` : ''}`;
    case 'send_email':
      return `Send email to ${args.to} — Subject: "${args.subject}"`;
    case 'reply_email':
      return `Reply to thread ${args.thread_id}`;
    case 'trash_thread':
      return `Move thread ${args.thread_id} to trash`;
    case 'create_contact':
      return `Add contact: ${args.name}${args.email ? ` (${args.email})` : ''}`;
    default:
      return `Execute ${tool}`;
  }
}

const PERSONAL_ACTION_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'create_event',
      description: 'Create a calendar event. Use when the user wants to schedule or add something to their calendar.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Event title' },
          date: { type: 'string', description: 'Date YYYY-MM-DD' },
          time: { type: 'string', description: 'Start time HH:MM (24h)' },
          duration_min: { type: 'integer', description: 'Duration in minutes (default: 60)' },
          color: { type: 'string', description: 'Color label (default: blue)' },
          notes: { type: 'string', description: 'Optional notes' },
        },
        required: ['title', 'date', 'time'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_event',
      description: 'Delete a calendar event. First call get_calendar_events to find the event_id, then call this.',
      parameters: {
        type: 'object',
        properties: {
          event_id: { type: 'string', description: 'ID of the event to delete' },
        },
        required: ['event_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'log_transaction',
      description: 'Log a financial transaction (expense or income). Use when the user wants to record spending or income.',
      parameters: {
        type: 'object',
        properties: {
          amount: { type: 'number', description: 'Transaction amount (positive number)' },
          category: { type: 'string', description: 'Category (e.g. Groceries, Dining, Transport)' },
          description: { type: 'string', description: 'Optional description' },
          date: { type: 'string', description: 'Date YYYY-MM-DD (default: today)' },
          type: { type: 'string', description: 'expense or income (default: expense)' },
        },
        required: ['amount', 'category'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_budget',
      description: 'Update the spending cap for a budget category.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Budget category name (must match exactly)' },
          amount: { type: 'number', description: 'New budget amount' },
        },
        required: ['category', 'amount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mark_habit_done',
      description: "Mark a daily habit as complete. Use when the user says they've done something from their routine.",
      parameters: {
        type: 'object',
        properties: {
          habit_title: { type: 'string', description: 'Habit title (case-insensitive match)' },
          date: { type: 'string', description: 'Date YYYY-MM-DD (default: today)' },
        },
        required: ['habit_title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_block',
      description: 'Add a time block to the daily routine.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Block title' },
          date: { type: 'string', description: 'Date YYYY-MM-DD' },
          time: { type: 'string', description: 'Start time HH:MM (24h)' },
          duration_min: { type: 'integer', description: 'Duration in minutes (default: 30)' },
        },
        required: ['title', 'date', 'time'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_email',
      description: 'Compose and send a new email.',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'Recipient email address' },
          subject: { type: 'string', description: 'Email subject line' },
          body: { type: 'string', description: 'Email body (plain text or HTML)' },
        },
        required: ['to', 'subject', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reply_email',
      description: 'Reply to an existing email thread. First call get_emails to find the thread_id.',
      parameters: {
        type: 'object',
        properties: {
          thread_id: { type: 'string', description: 'ID of the thread to reply to' },
          body: { type: 'string', description: 'Reply body text' },
        },
        required: ['thread_id', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trash_thread',
      description: 'Move an email thread to trash. First call get_emails to find the thread_id.',
      parameters: {
        type: 'object',
        properties: {
          thread_id: { type: 'string', description: 'ID of the thread to trash' },
        },
        required: ['thread_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_contact',
      description: 'Add a new contact to the contacts list.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Full name' },
          email: { type: 'string', description: 'Email address' },
          phone: { type: 'string', description: 'Phone number' },
        },
        required: ['name'],
      },
    },
  },
];
```

Then add `executeActionTool` as a private method on `ConversationAgent` (after `executePersonalTool`):

```typescript
private async executeActionTool(tool: string, args: Record<string, unknown>): Promise<string> {
  const url = process.env.PERSONAL_AI_URL;
  if (!url) return '(action sidecar not configured)';
  try {
    const res = await fetch(`${url}/personal/action/tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, args }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return `Action failed: HTTP ${res.status}`;
    const data = await res.json() as { result?: string; error?: string };
    return data.error ? `Error: ${data.error}` : (data.result ?? '(no result)');
  } catch (err) {
    return `Action failed: ${(err as Error).message}`;
  }
}
```

- [ ] **Step 4: Build and run tests — verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npm run build:app 2>&1 | tail -5
NODE_ENV=test node --experimental-strip-types --test tests/cortex/actionLayer.test.ts 2>&1 | tail -15
```

Expected: Tests that check for `pendingAction` and `executeActionTool` still fail (write tool interception not yet in the tool loop). Tests that check exports compile. Fix any TypeScript errors before proceeding.

- [ ] **Step 5: Commit what compiles**

```bash
git add src/cortex/agents/conversationAgent.ts tests/cortex/actionLayer.test.ts
git commit -m "feat(cortex): add PERSONAL_ACTION_TOOLS, action sets, executeActionTool, buildActionSummary"
```

---

## Task 3: TypeScript — write tool interception + confirmation handler

**Files:**
- Modify: `src/cortex/agents/conversationAgent.ts`
- Modify: `src/cortex/runtime/cortexEngine.ts`
- Modify: `src/cortex/routes/cortex.chat.routes.ts`

- [ ] **Step 1: Add write tool interception to the tool loop in `conversationAgent.ts`**

Find the existing `while (toolRound < MAX_TOOL_ROUNDS)` loop (around line 315). Replace it entirely with:

```typescript
let pendingAction: PendingAction | undefined;

while (toolRound < MAX_TOOL_ROUNDS) {
  const allTools = [...PERSONAL_CONTEXT_TOOLS, ...PERSONAL_ACTION_TOOLS];
  const llmResponse = await this.llm.chatWithTools(llmMessages, allTools);

  if (!llmResponse.tool_calls?.length) {
    summary = llmResponse.content;
    actions.push('llm_response');
    if (llmResponse.tokens_used.total > 0) {
      actions.push(`tokens:${llmResponse.tokens_used.total}`);
    }
    break;
  }

  // Check for confirm-tier write tools first — intercept before executing
  const confirmCall = llmResponse.tool_calls.find(
    (tc) => CONFIRM_TOOLS.has(tc.function.name) || ALWAYS_CONFIRM_TOOLS.has(tc.function.name),
  );
  if (confirmCall) {
    let parsedArgs: Record<string, unknown>;
    try { parsedArgs = JSON.parse(confirmCall.function.arguments); } catch { parsedArgs = {}; }
    const tier: 'confirm' | 'always_confirm' = ALWAYS_CONFIRM_TOOLS.has(confirmCall.function.name)
      ? 'always_confirm'
      : 'confirm';
    pendingAction = {
      tool: confirmCall.function.name,
      args: parsedArgs,
      summary: buildActionSummary(confirmCall.function.name, parsedArgs),
      tier,
    };
    summary = "I've prepared that action for you. Does this look right?";
    actions.push(`pending_action:${confirmCall.function.name}`);
    break;
  }

  // All remaining tool calls are read tools or auto-execute tools
  llmMessages.push({ role: 'assistant', content: '', tool_calls: llmResponse.tool_calls });
  actions.push(`tool_round:${toolRound + 1}`);

  for (const tc of llmResponse.tool_calls) {
    let parsedArgs: Record<string, unknown>;
    try { parsedArgs = JSON.parse(tc.function.arguments); } catch { parsedArgs = {}; }

    let result: string;
    if (AUTO_EXECUTE_TOOLS.has(tc.function.name)) {
      result = await this.executeActionTool(tc.function.name, parsedArgs);
      actions.push(`auto_executed:${tc.function.name}`);
    } else {
      result = await this.executePersonalTool(tc.function.name, parsedArgs);
    }
    llmMessages.push({ role: 'tool', tool_call_id: tc.id, content: result });
  }
  toolRound++;
}

if (toolRound >= MAX_TOOL_ROUNDS) {
  const finalResponse = await this.llm.chat(llmMessages);
  summary = finalResponse.content;
  actions.push('tool_limit_reached');
}
```

Then update the return statement to include `pendingAction` in `data`:

```typescript
return {
  agent: 'conversation',
  success: true,
  actions,
  summary,
  data: {
    ...(entityId ? { entity_id: entityId } : {}),
    context_fragments: contextFragments.length,
    llm_used: actions.includes('llm_response'),
    ...(pendingAction ? { pendingAction } : {}),
  },
};
```

- [ ] **Step 2: Add early-return confirmation handler at the top of `handle()`**

In `conversationAgent.ts`, inside the `async handle(intent: RoutedIntent)` method, add this block immediately after extracting `inputText` (before any context assembly):

```typescript
// ── Pre-check: executing a previously confirmed action ──
const confirmed = intent.parameters?.confirmed as boolean | undefined;
const pendingActionParam = intent.parameters?.pendingAction as PendingAction | undefined;

if (confirmed && pendingActionParam) {
  try {
    const result = await this.executeActionTool(pendingActionParam.tool, pendingActionParam.args);
    return {
      agent: 'conversation',
      success: true,
      actions: [`action_executed:${pendingActionParam.tool}`],
      summary: result,
    };
  } catch (err) {
    return {
      agent: 'conversation',
      success: false,
      actions: ['action_failed'],
      summary: `Action failed: ${(err as Error).message}`,
    };
  }
}
```

- [ ] **Step 3: Extend `processUserRequest` in `cortexEngine.ts`**

Find the `async processUserRequest(text: string, opts?: {` signature (around line 221). Add `confirmed` and `pendingAction` to the opts type and payload:

```typescript
async processUserRequest(text: string, opts?: {
  person_id?: string;
  session_id?: string;
  force_autonomous?: boolean;
  conversation_history?: Array<{ role: string; content: string }>;
  confirmed?: boolean;
  pendingAction?: unknown;
}): Promise<AgentResult> {
  const payload: Record<string, unknown> = {
    text,
    message: text,
    person_id: opts?.person_id,
    session_id: opts?.session_id,
    conversation_history: opts?.conversation_history,
    ...(opts?.confirmed !== undefined ? { confirmed: opts.confirmed } : {}),
    ...(opts?.pendingAction !== undefined ? { pendingAction: opts.pendingAction } : {}),
  };
```

- [ ] **Step 4: Extend the chat route body in `cortex.chat.routes.ts`**

Find the `const body = request.body as {` block (around line 22). Add `confirmed` and `pendingAction`:

```typescript
const body = request.body as {
  text: string;
  session_id?: string;
  person_id?: string;
  confirmed?: boolean;
  pendingAction?: unknown;
};
```

And update the `processUserRequest` call to pass them:

```typescript
const result = await engine().processUserRequest(body.text, {
  person_id: body.person_id,
  session_id: session.session_id,
  conversation_history: history,
  confirmed: body.confirmed,
  pendingAction: body.pendingAction,
});
```

- [ ] **Step 5: Build**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npm run build:app 2>&1 | tail -10
```

Expected: clean build, no type errors.

- [ ] **Step 6: Run all four action layer tests — verify they pass**

```bash
NODE_ENV=test node --experimental-strip-types --test tests/cortex/actionLayer.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 7: Run full cortex suite to check for regressions**

```bash
NODE_ENV=test node --experimental-strip-types --test tests/cortex/contextLayer.test.ts tests/cortex/actionLayer.test.ts
```

Expected: 8 + 4 = 12 tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/cortex/agents/conversationAgent.ts src/cortex/runtime/cortexEngine.ts src/cortex/routes/cortex.chat.routes.ts
git commit -m "feat(cortex): add write tool interception and confirmed-action handler to ConversationAgent"
```

---

## Task 4: Frontend — `ActionConfirmBubble`, `MessageBubble`, `useCortexChat`, `ChatView`

**Files:**
- Create: `web/cortex/components/ActionConfirmBubble.tsx`
- Modify: `web/cortex/components/MessageBubble.tsx`
- Modify: `web/cortex/hooks/useCortexChat.ts`
- Modify: `web/cortex/components/ChatView.tsx`
- Modify: `web/shared/lib/api-client.ts`

All commands run from `web/cortex/` unless noted.

- [ ] **Step 1: Write a failing test for `ActionConfirmBubble`**

Check the test directory pattern:
```bash
find /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web -name "*.test.tsx" | head -5
```

Then create `web/cortex/components/__tests__/ActionConfirmBubble.test.tsx`:

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ActionConfirmBubble } from '../ActionConfirmBubble';

const mockPending = {
  tool: 'create_event',
  args: { title: 'Meeting', date: '2026-04-14', time: '14:00', duration_min: 60 },
  summary: 'Create event: Meeting — Tuesday Apr 14 at 2:00pm (1hr)',
  tier: 'confirm' as const,
};

describe('ActionConfirmBubble', () => {
  it('renders the action summary', () => {
    render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText(mockPending.summary)).toBeTruthy();
  });

  it('calls onConfirm with pendingAction when Confirm clicked', () => {
    const onConfirm = vi.fn();
    render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onConfirm).toHaveBeenCalledWith(mockPending);
  });

  it('calls onCancel when Cancel clicked', () => {
    const onCancel = vi.fn();
    render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('shows body preview for always_confirm tier', () => {
    const emailPending = {
      tool: 'send_email',
      args: { to: 'alice@example.com', subject: 'Hello', body: 'Hi Alice!' },
      summary: 'Send email to alice@example.com — Subject: "Hello"',
      tier: 'always_confirm' as const,
    };
    render(
      <ActionConfirmBubble
        pendingAction={emailPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('Hi Alice!')).toBeTruthy();
  });

  it('does not show body preview for confirm tier', () => {
    const { container } = render(
      <ActionConfirmBubble
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    // No <pre> preview block for non-always_confirm tier
    expect(container.querySelector('pre')).toBeNull();
  });
});
```

- [ ] **Step 2: Run — verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/components/__tests__/ActionConfirmBubble.test.tsx 2>&1 | tail -10
```

Expected: `Cannot find module '../ActionConfirmBubble'`

- [ ] **Step 3: Create `ActionConfirmBubble.tsx`**

Create `web/cortex/components/ActionConfirmBubble.tsx`:

```tsx
'use client';

export interface PendingAction {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  tier: 'confirm' | 'always_confirm';
}

interface ActionConfirmBubbleProps {
  pendingAction: PendingAction;
  onConfirm: (pendingAction: PendingAction) => void;
  onCancel: () => void;
}

export function ActionConfirmBubble({ pendingAction, onConfirm, onCancel }: ActionConfirmBubbleProps) {
  return (
    <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
      <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-amber-400/70">
        Proposed Action
      </p>
      <p className="mb-3 text-sm text-arc-text-1">{pendingAction.summary}</p>
      {pendingAction.tier === 'always_confirm' && pendingAction.args.body && (
        <pre className="mb-3 max-h-32 overflow-y-auto rounded-lg bg-arc-black/50 p-2 text-xs text-arc-text-2 whitespace-pre-wrap">
          {String(pendingAction.args.body)}
        </pre>
      )}
      <div className="flex gap-2">
        <button
          onClick={() => onConfirm(pendingAction)}
          className="rounded-lg border border-amber-500/30 bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/30"
        >
          Confirm
        </button>
        <button
          onClick={onCancel}
          className="rounded-lg border border-arc-border-2 bg-arc-bg-3 px-3 py-1.5 text-xs font-medium text-arc-text-2 transition-colors hover:bg-arc-bg-2"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/components/__tests__/ActionConfirmBubble.test.tsx
```

Expected: 5 tests pass.

- [ ] **Step 5: Add `confirmAction` method to `api-client.ts`**

In `web/shared/lib/api-client.ts`, find the `chat` function inside the `cortex` object (around line 7354). Add `confirmAction` immediately after it:

```typescript
/** Execute a previously confirmed pending action */
confirmAction: async (text: string, sessionId?: string, pendingAction?: unknown): Promise<any> => {
  return request('/cortex/chat', {
    method: 'POST',
    body: { text, session_id: sessionId, confirmed: true, pendingAction },
    unwrapData: false,
  });
},
```

- [ ] **Step 6: Add `confirmAction` and `cancelAction` to `useCortexChat.ts`**

Add `PendingAction` import and two new hook outputs. In `web/cortex/hooks/useCortexChat.ts`:

Add import at the top:
```typescript
import type { PendingAction } from '../components/ActionConfirmBubble';
```

Extend `UseCortexChatResult` interface:
```typescript
interface UseCortexChatResult {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentStream: string;
  sessionId: string | null;
  sessions: ChatSession[];
  sendMessage: (text: string) => Promise<void>;
  confirmAction: (pendingAction: PendingAction) => Promise<void>;
  cancelAction: () => void;
  loadSession: (sessionId: string) => Promise<void>;
  newChat: () => void;
  deleteSession: (sessionId: string) => Promise<void>;
  refreshSessions: () => Promise<void>;
}
```

Add `confirmAction` inside `useCortexChat()` (after `sendMessage`):
```typescript
const confirmAction = useCallback(async (pendingAction: PendingAction) => {
  // Remove pendingAction from the last assistant message (it's been acted on)
  setMessages((prev) => prev.map((m, i) =>
    i === prev.length - 1 && m.role === 'assistant'
      ? { ...m, data: { ...m.data, pendingAction: undefined } }
      : m,
  ));

  const userMsg: ChatMessage = {
    id: `msg-${++msgCounter}`,
    role: 'user',
    content: `Confirm: ${pendingAction.summary}`,
    timestamp: new Date().toISOString(),
  };
  setMessages((prev) => [...prev, userMsg]);
  setIsStreaming(true);
  setCurrentStream('');

  try {
    const result = await api.cortex.confirmAction(
      `Confirm: ${pendingAction.summary}`,
      sessionId ?? undefined,
      pendingAction,
    );
    if (result.session_id) setSessionId(result.session_id);
    const assistantMsg: ChatMessage = {
      id: `msg-${++msgCounter}`,
      role: 'assistant',
      content: result.response ?? result.summary ?? 'Done.',
      agent: result.agent,
      actions: result.actions,
      data: result.data,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, assistantMsg]);
  } catch {
    const errMsg: ChatMessage = {
      id: `msg-${++msgCounter}`,
      role: 'assistant',
      content: 'Action failed. Please try again.',
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, errMsg]);
  } finally {
    setIsStreaming(false);
  }
}, [sessionId]);

const cancelAction = useCallback(() => {
  // Remove pendingAction from the last assistant message without sending anything
  setMessages((prev) => prev.map((m, i) =>
    i === prev.length - 1 && m.role === 'assistant'
      ? { ...m, data: { ...m.data, pendingAction: undefined } }
      : m,
  ));
}, []);
```

Add `confirmAction` and `cancelAction` to the return value:
```typescript
return {
  messages,
  isStreaming,
  currentStream,
  sessionId,
  sessions,
  sendMessage,
  confirmAction,
  cancelAction,
  loadSession,
  newChat,
  deleteSession,
  refreshSessions,
};
```

- [ ] **Step 7: Modify `MessageBubble.tsx` to render `ActionConfirmBubble`**

In `web/cortex/components/MessageBubble.tsx`, add the import and new props:

```typescript
import { ActionConfirmBubble } from './ActionConfirmBubble';
import type { PendingAction } from './ActionConfirmBubble';

interface MessageBubbleProps {
  message: ChatMessage;
  onConfirmAction?: (pendingAction: PendingAction) => void;
  onCancelAction?: () => void;
}
```

Update the component signature:
```typescript
export function MessageBubble({ message, onConfirmAction, onCancelAction }: MessageBubbleProps) {
```

Add the `ActionConfirmBubble` render block inside the message container, after the `{/* Tool card */}` block and before the `{/* Actions */}` block:

```tsx
{/* Action confirm bubble */}
{message.data?.pendingAction && onConfirmAction && onCancelAction && (
  <ActionConfirmBubble
    pendingAction={message.data.pendingAction as PendingAction}
    onConfirm={onConfirmAction}
    onCancel={onCancelAction}
  />
)}
```

- [ ] **Step 8: Wire handlers in `ChatView.tsx`**

In `web/cortex/components/ChatView.tsx`, destructure `confirmAction` and `cancelAction` from the hook:

```typescript
const {
  messages,
  isStreaming,
  currentStream,
  sessionId,
  sessions,
  sendMessage,
  confirmAction,
  cancelAction,
  loadSession,
  newChat,
  deleteSession,
} = useCortexChat();
```

Find where `MessageBubble` is rendered (look for `<MessageBubble`). Add the new props:

```tsx
<MessageBubble
  key={message.id}
  message={message}
  onConfirmAction={confirmAction}
  onCancelAction={cancelAction}
/>
```

- [ ] **Step 9: Type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit 2>&1 | grep -E "error TS" | head -20
```

Expected: no errors. Fix any type mismatches before proceeding.

- [ ] **Step 10: Run all tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/components/__tests__/ActionConfirmBubble.test.tsx
```

Expected: 5 tests pass.

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/cortex/contextLayer.test.ts tests/cortex/actionLayer.test.ts
```

Expected: 12 tests pass (8 contextLayer + 4 actionLayer).

- [ ] **Step 11: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/ActionConfirmBubble.tsx \
        web/cortex/components/__tests__/ActionConfirmBubble.test.tsx \
        web/cortex/components/MessageBubble.tsx \
        web/cortex/hooks/useCortexChat.ts \
        web/cortex/components/ChatView.tsx \
        web/shared/lib/api-client.ts
git commit -m "feat(cortex-ui): add ActionConfirmBubble and wire confirm/cancel handlers"
```
