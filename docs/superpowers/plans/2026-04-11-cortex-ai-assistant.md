# Cortex AI Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Cortex AI Assistant — a persistent chat sidebar in Personal Canvas that reads all data stores, surfaces proactive alerts, and can write data on behalf of the user.

**Architecture:** Backend adds `AIStore` + `ai_endpoint.py` (FastAPI router at `/personal/ai/*`) that assembles cross-store context and calls the existing Ollama inference bridge. Frontend adds `AIChatSidebar` (300px right panel, always mounted in `PersonalCanvasModal`) powered by `useAIChat` hook.

**Tech Stack:** Python/FastAPI (backend), React/TypeScript/Tailwind (frontend), existing `OllamaProvider` from `engine/inference_router.py`, existing `FinanceStore`/`CalendarStore`/`BlockStore`/`CompletionStore`.

---

## File Map

**Backend** (`/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/`):
- Modify: `engine/inference_router.py` — add `OllamaProvider.chat(messages)` multi-turn method
- Create: `personal/ai_store.py` — `AIStore` class + `build_context_snapshot()` function
- Create: `sidecar/ai_endpoint.py` — 5 FastAPI routes for chat, alerts, scan
- Modify: `sidecar/server.py` — register `ai_router`
- Create: `tests/test_ai_store.py`
- Create: `tests/test_ai_endpoint.py`

**Frontend** (`/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/`):
- Create: `lib/personalAI/aiChatClient.ts` — fetch wrappers for 5 AI endpoints
- Create: `lib/personalAI/useAIChat.ts` — React hook managing messages, alerts, sending state
- Create: `components/AIChatSidebar.tsx` — 300px sidebar UI component
- Modify: `components/PersonalCanvasModal.tsx` — split layout + sidebar toggle

---

## Task 1: OllamaProvider.chat() — Multi-Turn Inference

**Files:**
- Modify: `engine/inference_router.py`
- Test: `tests/test_inference_router.py` (create)

The existing `OllamaProvider.complete()` only sends the last user message. For multi-turn conversation, we need a `chat()` method that passes the full messages array.

- [ ] **Step 1: Write the failing test**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/tests/test_inference_router.py`:

```python
"""Tests for OllamaProvider.chat() multi-turn method."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from unittest.mock import patch, MagicMock
from engine.inference_router import OllamaProvider, InferenceResult


def _mock_response(text: str):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"message": {"content": text}}
    mock_resp.raise_for_status = lambda: None
    return mock_resp


class TestOllamaProviderChat:

    def test_chat_returns_inference_result(self):
        provider = OllamaProvider(host="http://localhost:11434", model="llama3.1:8b")
        messages = [
            {"role": "system", "content": "You are helpful."},
            {"role": "user", "content": "Hello"},
        ]
        with patch("engine.inference_router._requests") as mock_req:
            mock_req.post.return_value = _mock_response("Hi there!")
            mock_req.exceptions.ConnectionError = ConnectionError
            result = provider.chat(messages)
        assert isinstance(result, InferenceResult)
        assert result.text == "Hi there!"

    def test_chat_passes_full_messages_array(self):
        provider = OllamaProvider(host="http://localhost:11434", model="llama3.1:8b")
        messages = [
            {"role": "user", "content": "first"},
            {"role": "assistant", "content": "response"},
            {"role": "user", "content": "follow up"},
        ]
        with patch("engine.inference_router._requests") as mock_req:
            mock_req.post.return_value = _mock_response("answer")
            mock_req.exceptions.ConnectionError = ConnectionError
            provider.chat(messages)
        call_payload = mock_req.post.call_args[1]["json"]
        assert call_payload["messages"] == messages

    def test_chat_raises_provider_unavailable_on_connection_error(self):
        import pytest
        from engine.inference_router import ProviderUnavailableError
        provider = OllamaProvider(host="http://localhost:11434", model="llama3.1:8b")
        with patch("engine.inference_router._requests") as mock_req:
            mock_req.post.side_effect = ConnectionError("refused")
            mock_req.exceptions.ConnectionError = ConnectionError
            with pytest.raises(ProviderUnavailableError):
                provider.chat([{"role": "user", "content": "hi"}])
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python -m pytest tests/test_inference_router.py -v
```

Expected: `FAILED` — `AttributeError: 'OllamaProvider' object has no attribute 'chat'`

- [ ] **Step 3: Add `chat()` method to `OllamaProvider`**

In `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/engine/inference_router.py`, add this method to `OllamaProvider` after the `complete()` method (before `embed()`):

```python
    def chat(self, messages: list) -> InferenceResult:
        """Multi-turn chat using the full messages array.

        Unlike complete(), this passes the entire conversation history
        to Ollama's /api/chat endpoint.
        """
        if _requests is None:
            raise ProviderUnavailableError(
                "requests library not installed. Install with: pip install requests>=2.28.0"
            )
        payload = {
            "model": self._model,
            "messages": messages,
            "stream": False,
            "options": {"num_ctx": 8192, "temperature": 0.3, "num_gpu": 1},
        }
        try:
            start = time.time()
            resp = _requests.post(
                f"{self._host}/api/chat", json=payload, timeout=300
            )
            latency_ms = (time.time() - start) * 1000
            if resp.status_code == 404:
                raise ProviderUnavailableError(
                    f"Model '{self._model}' not available in Ollama. "
                    f"Pull with: ollama pull {self._model}"
                )
            resp.raise_for_status()
            data = resp.json()
            return InferenceResult(
                text=data["message"]["content"],
                model=self._model,
                source="local",
                latency_ms=latency_ms,
            )
        except ProviderUnavailableError:
            raise
        except _requests.exceptions.ConnectionError:
            raise ProviderUnavailableError(
                f"Ollama not running at {self._host}. Start with: ollama serve"
            )
        except Exception as e:
            raise ProviderUnavailableError(str(e))
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python -m pytest tests/test_inference_router.py -v
```

Expected: 3 PASSED

- [ ] **Step 5: Commit**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet"
git add system/engine/inference_router.py system/tests/test_inference_router.py
git commit -m "feat: add OllamaProvider.chat() for multi-turn conversation"
```

---

## Task 2: AIStore + build_context_snapshot

**Files:**
- Create: `personal/ai_store.py`
- Create: `tests/test_ai_store.py`

`AIStore` persists conversation history and alerts to `ai_context.json` using atomic writes (same pattern as `FinanceStore`). `build_context_snapshot` is a module-level function that assembles a plain-text data summary for the AI system prompt.

- [ ] **Step 1: Write the failing tests**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/tests/test_ai_store.py`:

```python
"""Tests for AIStore and build_context_snapshot."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
import datetime
from personal.ai_store import AIStore, build_context_snapshot


class TestAIStoreConversation:

    def test_get_conversation_empty_for_new_session(self, tmp_path):
        store = AIStore(str(tmp_path))
        assert store.get_conversation("sess1") == []

    def test_append_message_adds_to_conversation(self, tmp_path):
        store = AIStore(str(tmp_path))
        store.append_message("sess1", "user", "hello")
        msgs = store.get_conversation("sess1")
        assert len(msgs) == 1
        assert msgs[0] == {"role": "user", "content": "hello"}

    def test_append_multiple_messages_preserves_order(self, tmp_path):
        store = AIStore(str(tmp_path))
        store.append_message("sess1", "user", "hello")
        store.append_message("sess1", "assistant", "hi there")
        msgs = store.get_conversation("sess1")
        assert len(msgs) == 2
        assert msgs[1]["role"] == "assistant"

    def test_clear_conversation_removes_history(self, tmp_path):
        store = AIStore(str(tmp_path))
        store.append_message("sess1", "user", "hello")
        store.clear_conversation("sess1")
        assert store.get_conversation("sess1") == []

    def test_clear_nonexistent_session_is_noop(self, tmp_path):
        store = AIStore(str(tmp_path))
        store.clear_conversation("no-such-session")  # should not raise


class TestAIStoreAlerts:

    def test_add_alert_returns_alert_with_id(self, tmp_path):
        store = AIStore(str(tmp_path))
        a = store.add_alert(type="rule", message="Budget exceeded", severity="critical")
        assert a["id"] is not None
        assert a["dismissed"] is False
        assert a["severity"] == "critical"
        assert "created_at" in a

    def test_list_alerts_excludes_dismissed_by_default(self, tmp_path):
        store = AIStore(str(tmp_path))
        a = store.add_alert(type="rule", message="msg", severity="warn")
        store.dismiss_alert(a["id"])
        assert store.list_alerts() == []

    def test_list_alerts_include_dismissed(self, tmp_path):
        store = AIStore(str(tmp_path))
        a = store.add_alert(type="rule", message="msg", severity="warn")
        store.dismiss_alert(a["id"])
        assert len(store.list_alerts(include_dismissed=True)) == 1

    def test_dismiss_alert_unknown_id_raises_key_error(self, tmp_path):
        store = AIStore(str(tmp_path))
        with pytest.raises(KeyError):
            store.dismiss_alert("nonexistent")


class TestAIStoreRuleChecks:

    def _make_stores(self, tmp_path):
        from personal.finance_store import FinanceStore
        from personal.routine_store import BlockStore, CompletionStore
        from personal.calendar_store import CalendarStore
        return (
            FinanceStore(str(tmp_path)),
            CalendarStore(str(tmp_path)),
            BlockStore(str(tmp_path)),
            CompletionStore(str(tmp_path)),
        )

    def test_rule_checks_fires_warn_at_80_percent(self, tmp_path):
        fs, cs, bs, comps = self._make_stores(tmp_path)
        fs.create_budget(category="Groceries", monthly_limit=100.0, color="blue")
        today = datetime.date.today().isoformat()
        fs.create_transaction(date=today, amount=85.0, category="Groceries",
                              description="test", type="expense")
        store = AIStore(str(tmp_path / "ai"))
        new = store.run_rule_checks(fs, cs, bs, comps)
        assert len(new) == 1
        assert new[0]["severity"] == "warn"
        assert "Groceries" in new[0]["message"]

    def test_rule_checks_fires_critical_over_100_percent(self, tmp_path):
        fs, cs, bs, comps = self._make_stores(tmp_path)
        fs.create_budget(category="Dining", monthly_limit=50.0, color="gold")
        today = datetime.date.today().isoformat()
        fs.create_transaction(date=today, amount=75.0, category="Dining",
                              description="dinner", type="expense")
        store = AIStore(str(tmp_path / "ai"))
        new = store.run_rule_checks(fs, cs, bs, comps)
        assert any(a["severity"] == "critical" for a in new)

    def test_rule_checks_no_duplicate_alerts(self, tmp_path):
        fs, cs, bs, comps = self._make_stores(tmp_path)
        fs.create_budget(category="Groceries", monthly_limit=100.0, color="blue")
        today = datetime.date.today().isoformat()
        fs.create_transaction(date=today, amount=85.0, category="Groceries",
                              description="test", type="expense")
        store = AIStore(str(tmp_path / "ai"))
        store.run_rule_checks(fs, cs, bs, comps)
        new = store.run_rule_checks(fs, cs, bs, comps)
        assert len(new) == 0  # second call creates no new alerts

    def test_rule_checks_goal_no_deposit_in_30_days(self, tmp_path):
        fs, cs, bs, comps = self._make_stores(tmp_path)
        g = fs.create_goal(title="Emergency Fund", target_amount=10000.0, color="gold")
        # Deposit from 40 days ago
        old_date = (datetime.date.today() - datetime.timedelta(days=40)).isoformat()
        fs.deposit_goal(g["id"], 100.0, old_date)
        store = AIStore(str(tmp_path / "ai"))
        new = store.run_rule_checks(fs, cs, bs, comps)
        assert any("Emergency Fund" in a["message"] for a in new)


class TestAIStoreLastScan:

    def test_get_last_scan_returns_none_initially(self, tmp_path):
        store = AIStore(str(tmp_path))
        assert store.get_last_scan() is None

    def test_set_and_get_last_scan(self, tmp_path):
        store = AIStore(str(tmp_path))
        store.set_last_scan("2026-04-11T08:00:00")
        assert store.get_last_scan() == "2026-04-11T08:00:00"


class TestBuildContextSnapshot:

    def test_snapshot_includes_finance_section(self, tmp_path):
        from personal.finance_store import FinanceStore
        from personal.routine_store import BlockStore, CompletionStore
        from personal.calendar_store import CalendarStore
        fs = FinanceStore(str(tmp_path))
        today = datetime.date.today().isoformat()
        fs.create_transaction(date=today, amount=1000.0, category="Income",
                              description="paycheck", type="income")
        ctx = build_context_snapshot(
            fs, CalendarStore(str(tmp_path)),
            BlockStore(str(tmp_path)), CompletionStore(str(tmp_path)),
        )
        assert "Finance" in ctx
        assert "1000" in ctx

    def test_snapshot_includes_calendar_section(self, tmp_path):
        from personal.finance_store import FinanceStore
        from personal.routine_store import BlockStore, CompletionStore
        from personal.calendar_store import CalendarStore
        cs = CalendarStore(str(tmp_path))
        tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
        cs.create_event(title="Team standup", date=tomorrow, time="09:00",
                        duration_min=30, color="blue")
        ctx = build_context_snapshot(
            FinanceStore(str(tmp_path)), cs,
            BlockStore(str(tmp_path)), CompletionStore(str(tmp_path)),
        )
        assert "Calendar" in ctx
        assert "Team standup" in ctx
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python -m pytest tests/test_ai_store.py -v
```

Expected: `ModuleNotFoundError: No module named 'personal.ai_store'`

- [ ] **Step 3: Write `personal/ai_store.py`**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/personal/ai_store.py`:

```python
"""Local JSON-backed AI conversation and alert store."""
from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

_DATA_FILE = "ai_context.json"


class AIStore:
    def __init__(self, data_dir: str):
        self._path = Path(data_dir) / _DATA_FILE
        self._path.parent.mkdir(parents=True, exist_ok=True)

    def _load(self) -> Dict[str, Any]:
        if not self._path.exists():
            return {"conversations": {}, "alerts": [], "last_scan": None}
        with open(self._path, encoding="utf-8") as f:
            return json.load(f)

    def _save(self, data: Dict[str, Any]) -> None:
        tmp = self._path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(self._path)

    # ── Conversations ────────────────────────────────────────────────

    def get_conversation(self, session_id: str) -> List[Dict[str, Any]]:
        return self._load()["conversations"].get(session_id, [])

    def append_message(self, session_id: str, role: str, content: str) -> None:
        data = self._load()
        if session_id not in data["conversations"]:
            data["conversations"][session_id] = []
        data["conversations"][session_id].append({"role": role, "content": content})
        self._save(data)

    def clear_conversation(self, session_id: str) -> None:
        data = self._load()
        data["conversations"].pop(session_id, None)
        self._save(data)

    # ── Alerts ───────────────────────────────────────────────────────

    def list_alerts(self, include_dismissed: bool = False) -> List[Dict[str, Any]]:
        alerts = self._load()["alerts"]
        if not include_dismissed:
            alerts = [a for a in alerts if not a["dismissed"]]
        return alerts

    def add_alert(self, type: str, message: str, severity: str) -> Dict[str, Any]:
        data = self._load()
        alert: Dict[str, Any] = {
            "id": uuid.uuid4().hex,
            "type": type,
            "message": message,
            "severity": severity,
            "created_at": datetime.now().isoformat(timespec="seconds"),
            "dismissed": False,
        }
        data["alerts"].append(alert)
        self._save(data)
        return alert

    def dismiss_alert(self, id: str) -> None:
        data = self._load()
        for a in data["alerts"]:
            if a["id"] == id:
                a["dismissed"] = True
                self._save(data)
                return
        raise KeyError(id)

    # ── Scan timestamp ───────────────────────────────────────────────

    def get_last_scan(self) -> Optional[str]:
        return self._load()["last_scan"]

    def set_last_scan(self, ts: str) -> None:
        data = self._load()
        data["last_scan"] = ts
        self._save(data)

    # ── Rule checks ──────────────────────────────────────────────────

    def _alert_exists(self, data: Dict[str, Any], condition_key: str) -> bool:
        return any(
            not a["dismissed"] and a["message"].startswith(condition_key)
            for a in data["alerts"]
        )

    def run_rule_checks(
        self,
        finance_store: Any,
        calendar_store: Any,
        block_store: Any,
        completion_store: Any,
    ) -> List[Dict[str, Any]]:
        """Run deterministic threshold checks and return newly created alerts."""
        data = self._load()
        new_alerts: List[Dict[str, Any]] = []
        today = date.today()
        current_month = today.strftime("%Y-%m")

        # ── Budget checks ────────────────────────────────────────────
        budgets = finance_store.list_budgets()
        transactions = finance_store.list_transactions(month=current_month)
        spending: Dict[str, float] = {}
        for txn in transactions:
            if txn["type"] == "expense":
                spending[txn["category"]] = spending.get(txn["category"], 0.0) + txn["amount"]

        for budget in budgets:
            cat = budget["category"]
            limit = float(budget["monthly_limit"])
            spent = spending.get(cat, 0.0)
            if limit <= 0:
                continue
            pct = int(spent / limit * 100)

            if spent > limit:
                key = f"{cat} over budget"
                if not self._alert_exists(data, key):
                    a = self.add_alert(
                        type="rule",
                        message=f"{key} — ${spent:.0f} spent, ${limit:.0f} limit",
                        severity="critical",
                    )
                    new_alerts.append(a)
                    data = self._load()
            elif pct >= 80:
                key = f"{cat} budget at"
                if not self._alert_exists(data, key):
                    a = self.add_alert(
                        type="rule",
                        message=f"{key} {pct}% — ${spent:.0f} of ${limit:.0f} used",
                        severity="warn",
                    )
                    new_alerts.append(a)
                    data = self._load()

        # ── Goal checks ──────────────────────────────────────────────
        goals = finance_store.list_goals()
        for goal in goals:
            if goal["current_amount"] >= goal["target_amount"]:
                continue
            deposits = goal.get("deposits", [])
            if not deposits:
                days_since = 999
            else:
                last_date = max(d["date"] for d in deposits)
                days_since = (today - date.fromisoformat(last_date)).days
            if days_since >= 30:
                key = f"No deposit to '{goal['title']}'"
                if not self._alert_exists(data, key):
                    a = self.add_alert(
                        type="rule",
                        message=(
                            f"{key} in {days_since} days — "
                            f"${goal['current_amount']:.0f} of ${goal['target_amount']:.0f}"
                        ),
                        severity="warn",
                    )
                    new_alerts.append(a)
                    data = self._load()

        # ── Routine streak check ─────────────────────────────────────
        broken_days = 0
        for i in range(1, 4):
            d = (today - timedelta(days=i)).isoformat()
            completions = completion_store.list_for_date(d)
            if not any(c["done"] for c in completions):
                broken_days += 1
            else:
                break

        if broken_days >= 2:
            key = "Routine streak broken"
            if not self._alert_exists(data, key):
                a = self.add_alert(
                    type="rule",
                    message=f"{key} — {broken_days} days with no completed tasks",
                    severity="critical",
                )
                new_alerts.append(a)

        return new_alerts


def build_context_snapshot(
    finance_store: Any,
    calendar_store: Any,
    block_store: Any,
    completion_store: Any,
    storyboard_cards: Optional[List[Dict[str, Any]]] = None,
) -> str:
    """Assemble a plain-text data snapshot injected into the AI system prompt."""
    today = date.today()
    current_month = today.strftime("%Y-%m")
    lines: List[str] = []

    # Finance
    try:
        summary = finance_store.summary(current_month)
        lines.append("## Finance")
        lines.append(
            f"Month: {current_month} | "
            f"Income: ${summary['income']:.0f}  "
            f"Spent: ${summary['spent']:.0f}  "
            f"Remaining: ${summary['remaining']:.0f}  "
            f"Saved: ${summary['saved']:.0f}"
        )
        budgets = finance_store.list_budgets()
        txns = finance_store.list_transactions(month=current_month)
        spending: Dict[str, float] = {}
        for t in txns:
            if t["type"] == "expense":
                spending[t["category"]] = spending.get(t["category"], 0.0) + t["amount"]
        for b in budgets:
            spent = spending.get(b["category"], 0.0)
            pct = int(spent / b["monthly_limit"] * 100) if b["monthly_limit"] > 0 else 0
            lines.append(
                f"  Budget '{b['category']}': ${spent:.0f} / ${b['monthly_limit']:.0f} ({pct}%)"
            )
        goals = finance_store.list_goals()
        if goals:
            lines.append("  Goals:")
            for g in goals:
                pct = int(g["current_amount"] / g["target_amount"] * 100) if g["target_amount"] > 0 else 0
                lines.append(
                    f"    '{g['title']}': ${g['current_amount']:.0f} / ${g['target_amount']:.0f} ({pct}%)"
                )
    except Exception:
        lines.append("## Finance: unavailable")

    # Calendar — next 7 days
    try:
        end = (today + timedelta(days=7)).isoformat()
        events = calendar_store.list_events(start=today.isoformat(), end=end)
        lines.append("## Calendar (next 7 days)")
        if events:
            for e in sorted(events, key=lambda x: (x["date"], x.get("time", ""))):
                lines.append(f"  {e['date']} {e.get('time', '')} — {e['title']}")
        else:
            lines.append("  No upcoming events")
    except Exception:
        lines.append("## Calendar: unavailable")

    # Routine — today's blocks
    try:
        today_str = today.isoformat()
        blocks = block_store.list_blocks(date=today_str)
        completions = completion_store.list_for_date(today_str)
        done_ids = {c["habit_id"] for c in completions if c["done"]}
        lines.append(f"## Routine (today: {today_str})")
        if blocks:
            for b in sorted(blocks, key=lambda x: x.get("time", "")):
                status = "done" if b["id"] in done_ids else "pending"
                lines.append(f"  {b.get('time', '?')} {b['title']} [{status}]")
        else:
            lines.append("  No scheduled blocks today")
    except Exception:
        lines.append("## Routine: unavailable")

    # Storyboard
    if storyboard_cards:
        lines.append("## Recent Storyboard")
        for card in storyboard_cards[-5:]:
            title = card.get("title") or str(card.get("summary", ""))[:60]
            lines.append(f"  - {title}")

    return "\n".join(lines)
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python -m pytest tests/test_ai_store.py -v
```

Expected: All tests PASSED

- [ ] **Step 5: Commit**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet"
git add system/personal/ai_store.py system/tests/test_ai_store.py
git commit -m "feat: add AIStore and build_context_snapshot for Cortex AI assistant"
```

---

## Task 3: AI Endpoint + Server Registration

**Files:**
- Create: `sidecar/ai_endpoint.py`
- Modify: `sidecar/server.py`
- Create: `tests/test_ai_endpoint.py`

5 routes: `POST /personal/ai/chat`, `GET /personal/ai/alerts`, `POST /personal/ai/alerts/dismiss/{id}`, `POST /personal/ai/scan`, `DELETE /personal/ai/conversation/{session_id}`.

The `_call_inference(messages)` helper is extracted as a module-level function so tests can patch it without starting Ollama.

- [ ] **Step 1: Write the failing tests**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/tests/test_ai_endpoint.py`:

```python
"""AI endpoint route tests using the sidecar TestClient."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient


def _make_client(tmp_path):
    os.environ["EF_BASE_PATH"] = str(tmp_path)
    import importlib
    import sidecar.ai_endpoint as ae
    importlib.reload(ae)
    from sidecar.server import app
    return TestClient(app)


class TestChatEndpoint:

    def test_chat_returns_200_with_reply(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("sidecar.ai_endpoint._call_inference", return_value="Hello! How can I help?"):
            resp = client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Hi"})
        assert resp.status_code == 200
        assert resp.json()["reply"] == "Hello! How can I help?"

    def test_chat_returns_actions_taken_list(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("sidecar.ai_endpoint._call_inference", return_value="Done!"):
            resp = client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Hi"})
        assert "actions_taken" in resp.json()

    def test_chat_strips_action_tags_from_reply(self, tmp_path):
        client = _make_client(tmp_path)
        raw = 'Done! [[ACTION:add_transaction:{"date":"2026-04-11","amount":50.0,"category":"Groceries","description":"test","type":"expense"}]] Transaction added.'
        with patch("sidecar.ai_endpoint._call_inference", return_value=raw):
            resp = client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Add $50"})
        data = resp.json()
        assert "[[ACTION:" not in data["reply"]
        assert "Done!" in data["reply"]

    def test_chat_executes_add_transaction_action(self, tmp_path):
        client = _make_client(tmp_path)
        raw = '[[ACTION:add_transaction:{"date":"2026-04-11","amount":50.0,"category":"Groceries","description":"TJ","type":"expense"}]]'
        with patch("sidecar.ai_endpoint._call_inference", return_value=raw):
            resp = client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Add $50"})
        data = resp.json()
        assert len(data["actions_taken"]) == 1
        assert data["actions_taken"][0]["type"] == "add_transaction"

    def test_chat_malformed_action_tag_does_not_crash(self, tmp_path):
        client = _make_client(tmp_path)
        raw = "Here you go [[ACTION:add_transaction:{bad json}]]"
        with patch("sidecar.ai_endpoint._call_inference", return_value=raw):
            resp = client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Add something"})
        assert resp.status_code == 200
        assert resp.json()["actions_taken"] == []

    def test_chat_appends_to_conversation_history(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("sidecar.ai_endpoint._call_inference", return_value="Hi"):
            client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Hello"})
            client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Second message"})
        # Verify inference was called twice (history growing)
        # We can't easily inspect history directly, but we verify no error occurred
        with patch("sidecar.ai_endpoint._call_inference", return_value="Reply") as mock_inf:
            client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Third"})
            call_messages = mock_inf.call_args[0][0]
            # system_msg(1) + 4 prior stored msgs (Hello, Hi, Second, Reply) + new user(1) = 6
            assert len(call_messages) == 6


class TestAlertEndpoints:

    def test_get_alerts_returns_empty_initially(self, tmp_path):
        client = _make_client(tmp_path)
        resp = client.get("/personal/ai/alerts")
        assert resp.status_code == 200
        assert resp.json() == []

    def test_dismiss_alert_removes_from_list(self, tmp_path):
        client = _make_client(tmp_path)
        # Add an alert via the store directly (EF_BASE_PATH already set by _make_client)
        import sidecar.ai_endpoint as ae
        store = ae._ai_store()
        a = store.add_alert(type="rule", message="test alert", severity="warn")
        resp = client.post(f"/personal/ai/alerts/dismiss/{a['id']}")
        assert resp.status_code == 200
        assert client.get("/personal/ai/alerts").json() == []

    def test_dismiss_unknown_alert_returns_404(self, tmp_path):
        client = _make_client(tmp_path)
        resp = client.post("/personal/ai/alerts/dismiss/nonexistent")
        assert resp.status_code == 404


class TestScanEndpoint:

    def test_scan_returns_alerts_created_and_last_scan(self, tmp_path):
        client = _make_client(tmp_path)
        scan_reply = "You're spending 82% of your grocery budget.\nNo deposit to Emergency Fund in 45 days."
        with patch("sidecar.ai_endpoint._call_inference", return_value=scan_reply):
            resp = client.post("/personal/ai/scan")
        assert resp.status_code == 200
        assert resp.json()["alerts_created"] == 2
        assert resp.json()["last_scan"] is not None

    def test_scan_stores_alerts_as_ai_type(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("sidecar.ai_endpoint._call_inference", return_value="You're on track."):
            client.post("/personal/ai/scan")
        alerts = client.get("/personal/ai/alerts").json()
        assert any(a["type"] == "ai" for a in alerts)


class TestClearConversation:

    def test_delete_conversation_returns_200(self, tmp_path):
        client = _make_client(tmp_path)
        with patch("sidecar.ai_endpoint._call_inference", return_value="Hi"):
            client.post("/personal/ai/chat", json={"session_id": "sess1", "message": "Hi"})
        resp = client.delete("/personal/ai/conversation/sess1")
        assert resp.status_code == 200
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python -m pytest tests/test_ai_endpoint.py -v
```

Expected: `FAILED` — `ImportError: cannot import name 'ai_endpoint' from 'sidecar'`

- [ ] **Step 3: Write `sidecar/ai_endpoint.py`**

Create `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/ai_endpoint.py`:

```python
"""Cortex AI Assistant endpoints: chat, alerts, and insight scan."""
from __future__ import annotations

import json
import logging
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import List

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/personal/ai", tags=["ai"])

logger = logging.getLogger(__name__)

_ACTION_PATTERN = re.compile(r'\[\[ACTION:([^:]+):(\{.*?\})\]\]', re.DOTALL)

_SYSTEM_PROMPT_TEMPLATE = """\
You are Cortex, a personal AI assistant. You have access to the user's \
personal data across Finance, Calendar, Routine, and Goals. Answer questions \
directly using the data below. Keep responses concise.

When the user asks you to create or modify data, embed the appropriate \
[[ACTION:...]] tag in your response — it will be executed automatically.

Supported actions:
- [[ACTION:add_transaction:{{"date":"YYYY-MM-DD","amount":50.0,"category":"Groceries","description":"desc","type":"expense"}}]]
- [[ACTION:deposit_goal:{{"goal_id":"<id>","amount":100.0,"date":"YYYY-MM-DD"}}]]
- [[ACTION:create_event:{{"title":"Meeting","date":"YYYY-MM-DD","time":"HH:MM"}}]]
- [[ACTION:add_routine_task:{{"title":"Workout","date":"YYYY-MM-DD","time":"HH:MM"}}]]

Current data snapshot:
{context}"""


def _data_dir() -> str:
    base = Path(os.environ.get("EF_BASE_PATH", str(Path(__file__).parent.parent)))
    return str(base / "personal" / "data")


def _ensure_path() -> None:
    base = str(Path(__file__).parent.parent)
    if base not in sys.path:
        sys.path.insert(0, base)


def _ai_store():
    _ensure_path()
    from personal.ai_store import AIStore
    return AIStore(data_dir=_data_dir())


def _finance_store():
    _ensure_path()
    from personal.finance_store import FinanceStore
    return FinanceStore(data_dir=_data_dir())


def _calendar_store():
    _ensure_path()
    from personal.calendar_store import CalendarStore
    return CalendarStore(data_dir=_data_dir())


def _block_store():
    _ensure_path()
    from personal.routine_store import BlockStore
    return BlockStore(data_dir=_data_dir())


def _completion_store():
    _ensure_path()
    from personal.routine_store import CompletionStore
    return CompletionStore(data_dir=_data_dir())


def _call_inference(messages: list) -> str:
    """Call OllamaProvider.chat and return the reply text. Extracted for testability."""
    _ensure_path()
    from engine.inference_router import OllamaProvider, DEFAULT_LOCAL_MODEL
    ollama_host = os.environ.get("OLLAMA_HOST", "http://localhost:11434")
    provider = OllamaProvider(host=ollama_host, model=DEFAULT_LOCAL_MODEL)
    result = provider.chat(messages)
    return result.text


def _execute_action(
    action_type: str,
    payload: dict,
    finance_store,
    calendar_store,
    block_store,
) -> str:
    """Execute a single parsed action. Returns a human-readable description."""
    if action_type == "add_transaction":
        finance_store.create_transaction(**payload)
        return f"Transaction added: ${payload.get('amount', 0):.0f} {payload.get('category', '')}"
    elif action_type == "deposit_goal":
        goal_id = payload["goal_id"]
        finance_store.deposit_goal(goal_id, payload["amount"], payload["date"])
        return f"Deposited ${payload.get('amount', 0):.0f} to goal"
    elif action_type == "create_event":
        duration_min = payload.pop("duration_min", 60)
        color = payload.pop("color", "blue")
        calendar_store.create_event(**payload, duration_min=duration_min, color=color)
        return f"Event created: {payload.get('title', '')}"
    elif action_type == "add_routine_task":
        duration_min = payload.pop("duration_min", 60)
        color = payload.pop("color", "blue")
        block_store.create_block(**payload, duration_min=duration_min, color=color)
        return f"Routine task added: {payload.get('title', '')}"
    else:
        raise ValueError(f"Unknown action type: {action_type}")


def _parse_and_execute_actions(
    raw_reply: str,
    finance_store,
    calendar_store,
    block_store,
) -> tuple:
    """Strip [[ACTION:...]] tags, execute them, return (clean_reply, actions_taken)."""
    actions_taken: List[dict] = []

    def handle_match(m: re.Match) -> str:
        action_type = m.group(1)
        try:
            payload = json.loads(m.group(2))
            description = _execute_action(
                action_type, payload, finance_store, calendar_store, block_store
            )
            actions_taken.append({"type": action_type, "description": description})
        except Exception as e:
            logger.warning("AI action failed (%s): %s", action_type, e)
        return ""

    clean = _ACTION_PATTERN.sub(handle_match, raw_reply).strip()
    return clean, actions_taken


# ── Pydantic models ───────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    session_id: str
    message: str


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/chat")
def ai_chat(body: ChatRequest):
    _ensure_path()
    from personal.ai_store import build_context_snapshot

    ai_store = _ai_store()
    finance_store = _finance_store()
    calendar_store = _calendar_store()
    block_store = _block_store()
    completion_store = _completion_store()

    # Run rule checks (cheap, in-memory — alerts fire as data changes)
    ai_store.run_rule_checks(finance_store, calendar_store, block_store, completion_store)

    # Build fresh context snapshot (always uses current data)
    context = build_context_snapshot(finance_store, calendar_store, block_store, completion_store)
    system_msg = {"role": "system", "content": _SYSTEM_PROMPT_TEMPLATE.format(context=context)}

    # Get existing conversation history (user/assistant only — no system msgs stored)
    history = ai_store.get_conversation(body.session_id)

    # Save user message before calling inference
    ai_store.append_message(body.session_id, "user", body.message)

    # Build full messages array: system + history + new user message
    messages = [system_msg] + history + [{"role": "user", "content": body.message}]

    try:
        raw_reply = _call_inference(messages)
    except Exception as e:
        raise HTTPException(status_code=503, detail=str(e))

    clean_reply, actions_taken = _parse_and_execute_actions(
        raw_reply, finance_store, calendar_store, block_store
    )

    ai_store.append_message(body.session_id, "assistant", clean_reply)
    return {"reply": clean_reply, "actions_taken": actions_taken}


@router.get("/alerts")
def get_alerts():
    return _ai_store().list_alerts()


@router.post("/alerts/dismiss/{alert_id}")
def dismiss_alert(alert_id: str):
    try:
        _ai_store().dismiss_alert(alert_id)
        return {"dismissed": alert_id}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")


@router.post("/scan")
def ai_scan():
    _ensure_path()
    from personal.ai_store import build_context_snapshot

    ai_store = _ai_store()
    context = build_context_snapshot(
        _finance_store(), _calendar_store(), _block_store(), _completion_store()
    )

    scan_prompt = (
        "Review the user's personal data below and identify 2-3 actionable insights "
        "worth surfacing. Be specific (include numbers). Return each insight as a single "
        "sentence on its own line, with no numbering or bullet points.\n\n" + context
    )

    try:
        raw = _call_inference([
            {"role": "system", "content": "You are a personal finance and productivity analyst. Be concise."},
            {"role": "user", "content": scan_prompt},
        ])
    except Exception as e:
        raise HTTPException(status_code=503, detail=str(e))

    # Parse: one insight per line, strip empty lines and leading bullets/numbers
    insights = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        line = re.sub(r'^[\d]+[.)]\s*', '', line)
        line = re.sub(r'^[-•*]\s*', '', line)
        if line:
            insights.append(line)

    created = 0
    for insight in insights[:3]:
        ai_store.add_alert(type="ai", message=insight, severity="info")
        created += 1

    ts = datetime.now().isoformat(timespec="seconds")
    ai_store.set_last_scan(ts)
    return {"alerts_created": created, "last_scan": ts}


@router.delete("/conversation/{session_id}")
def clear_conversation(session_id: str):
    _ai_store().clear_conversation(session_id)
    return {"cleared": session_id}
```

- [ ] **Step 4: Register the router in `sidecar/server.py`**

In `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/sidecar/server.py`, add one line to the existing imports block (after `from sidecar.finance_endpoint import router as finance_router`):

```python
from sidecar.ai_endpoint import router as ai_router
```

And add one line after `app.include_router(finance_router)`:

```python
app.include_router(ai_router)
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet/system"
python -m pytest tests/test_ai_endpoint.py -v
```

Expected: All tests PASSED

- [ ] **Step 6: Commit**

```bash
cd "/Users/marshallnorriscott/Desktop/Enterprise Fleet"
git add system/sidecar/ai_endpoint.py system/sidecar/server.py system/tests/test_ai_endpoint.py
git commit -m "feat: add AI assistant endpoint with chat, alerts, and scan routes"
```

---

## Task 4: aiChatClient.ts + useAIChat.ts

**Files:**
- Create: `web/cortex/lib/personalAI/aiChatClient.ts`
- Create: `web/cortex/lib/personalAI/useAIChat.ts`

No automated tests — verify by TypeScript compilation check only.

- [ ] **Step 1: Create `aiChatClient.ts`**

Create `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/lib/personalAI/aiChatClient.ts`:

```typescript
const BASE = '/api/personal/ai';

export interface ActionTaken {
  type: string;
  description: string;
}

export interface ChatResponse {
  reply: string;
  actions_taken: ActionTaken[];
}

export interface AIAlert {
  id: string;
  type: 'rule' | 'ai';
  message: string;
  severity: 'info' | 'warn' | 'critical';
  created_at: string;
  dismissed: boolean;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export function sendMessage(session_id: string, message: string): Promise<ChatResponse> {
  return fetch(`${BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id, message }),
  }).then(json<ChatResponse>);
}

export function getAlerts(): Promise<AIAlert[]> {
  return fetch(`${BASE}/alerts`).then(json<AIAlert[]>);
}

export function dismissAlert(id: string): Promise<void> {
  return fetch(`${BASE}/alerts/dismiss/${id}`, { method: 'POST' }).then((res) => {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  });
}

export function triggerScan(): Promise<{ alerts_created: number; last_scan: string }> {
  return fetch(`${BASE}/scan`, { method: 'POST' }).then(json<{ alerts_created: number; last_scan: string }>);
}

export function clearConversation(session_id: string): Promise<void> {
  return fetch(`${BASE}/conversation/${session_id}`, { method: 'DELETE' }).then((res) => {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  });
}
```

- [ ] **Step 2: Create `useAIChat.ts`**

Create `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/lib/personalAI/useAIChat.ts`:

```typescript
'use client';

import { useState, useEffect, useCallback } from 'react';
import { usePersonalAI } from './usePersonalAI';
import type { AIAlert, ActionTaken } from './aiChatClient';
import {
  sendMessage as apiSendMessage,
  getAlerts,
  dismissAlert as apiDismissAlert,
  triggerScan as apiTriggerScan,
  clearConversation as apiClearConversation,
} from './aiChatClient';

export interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
  actions?: ActionTaken[];
}

export interface UseAIChatReturn {
  messages: AIChatMessage[];
  alerts: AIAlert[];
  sending: boolean;
  error: string | null;
  sendMessage: (text: string) => Promise<void>;
  dismissAlert: (id: string) => Promise<void>;
  triggerScan: () => Promise<void>;
  clearConversation: () => Promise<void>;
}

export function useAIChat(): UseAIChatReturn {
  const { sessionId } = usePersonalAI();
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [alerts, setAlerts] = useState<AIAlert[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    try {
      setAlerts(await getAlerts());
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!sessionId || !text.trim()) return;
      setError(null);
      setMessages((prev) => [...prev, { role: 'user', content: text }]);
      setSending(true);
      try {
        const resp = await apiSendMessage(sessionId, text);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: resp.reply,
            actions: resp.actions_taken.length > 0 ? resp.actions_taken : undefined,
          },
        ]);
        await fetchAlerts();
      } catch (e) {
        setError(String(e));
        setMessages((prev) => prev.slice(0, -1));
      } finally {
        setSending(false);
      }
    },
    [sessionId, fetchAlerts],
  );

  const dismissAlertFn = useCallback(async (id: string) => {
    setError(null);
    try {
      await apiDismissAlert(id);
      setAlerts((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const triggerScanFn = useCallback(async () => {
    setError(null);
    try {
      await apiTriggerScan();
      await fetchAlerts();
    } catch (e) {
      setError(String(e));
    }
  }, [fetchAlerts]);

  const clearConversationFn = useCallback(async () => {
    if (!sessionId) return;
    setError(null);
    try {
      await apiClearConversation(sessionId);
      setMessages([]);
    } catch (e) {
      setError(String(e));
    }
  }, [sessionId]);

  return {
    messages,
    alerts,
    sending,
    error,
    sendMessage,
    dismissAlert: dismissAlertFn,
    triggerScan: triggerScanFn,
    clearConversation: clearConversationFn,
  };
}
```

- [ ] **Step 3: TypeScript type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npx tsc --noEmit 2>&1 | grep -E "aiChatClient|useAIChat" | head -20
```

Expected: No output (no errors in these files)

- [ ] **Step 4: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/lib/personalAI/aiChatClient.ts web/cortex/lib/personalAI/useAIChat.ts
git commit -m "feat: add aiChatClient and useAIChat hook for Cortex AI assistant"
```

---

## Task 5: AIChatSidebar Component

**Files:**
- Create: `web/cortex/components/AIChatSidebar.tsx`

The sidebar is 300px wide, flex column, always mounted. It shows: alert banners (warn/critical only) at the top, scrollable chat thread in the middle, and an input row at the bottom.

- [ ] **Step 1: Create `AIChatSidebar.tsx`**

Create `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/components/AIChatSidebar.tsx`:

```tsx
'use client';

import { useState, useRef, useEffect } from 'react';
import { useAIChat } from '@/lib/personalAI/useAIChat';

export function AIChatSidebar() {
  const {
    messages, alerts, sending, error,
    sendMessage, dismissAlert, triggerScan, clearConversation,
  } = useAIChat();
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setDraft('');
    await sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const visibleAlerts = alerts.filter((a) => a.severity === 'warn' || a.severity === 'critical');

  return (
    <div className="w-[300px] shrink-0 border-l border-white/10 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 h-8 border-b border-white/10 shrink-0">
        <span className="text-[11px] font-semibold text-cyan-400">✦ Cortex AI</span>
        <div className="flex items-center gap-3">
          <button
            onClick={triggerScan}
            className="text-[9px] uppercase tracking-widest text-arc-text-3 hover:text-arc-text-1 transition-colors"
            title="Run AI insight scan"
          >
            Scan
          </button>
          <button
            onClick={clearConversation}
            className="text-[9px] uppercase tracking-widest text-arc-text-3 hover:text-arc-text-1 transition-colors"
            title="Clear conversation"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Alert banners — warn and critical only */}
      {visibleAlerts.length > 0 && (
        <div className="shrink-0 flex flex-col gap-1 p-2">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.id}
              className={[
                'flex items-start justify-between gap-2 rounded px-2 py-1.5 text-[10px]',
                alert.severity === 'critical'
                  ? 'border border-red-500/30 bg-red-950/40 text-red-300'
                  : 'border border-yellow-500/30 bg-yellow-950/40 text-yellow-200',
              ].join(' ')}
            >
              <span>{alert.message}</span>
              <button
                onClick={() => dismissAlert(alert.id)}
                className="shrink-0 text-[9px] opacity-60 hover:opacity-100 transition-opacity leading-none"
                aria-label={`dismiss alert: ${alert.message}`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2 min-h-0">
        {messages.length === 0 && (
          <p className="text-[11px] text-arc-text-3 text-center mt-8">
            Ask about your finances, calendar, or routine.
          </p>
        )}
        {messages.map((msg, i) => (
          <div
            key={i}
            className={['flex flex-col gap-0.5', msg.role === 'user' ? 'items-end' : 'items-start'].join(' ')}
          >
            <div
              className={[
                'rounded-lg px-3 py-2 text-[11px] max-w-[90%] leading-relaxed',
                msg.role === 'user'
                  ? 'bg-white/10 text-arc-text-1'
                  : 'bg-cyan-950/40 text-arc-text-1 border border-cyan-500/10',
              ].join(' ')}
            >
              {msg.content}
            </div>
            {msg.actions && msg.actions.length > 0 && (
              <div className="flex flex-col gap-0.5 px-1">
                {msg.actions.map((a, j) => (
                  <span key={j} className="text-[10px] text-arc-text-3">
                    ✓ {a.description}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="flex items-start">
            <div className="rounded-lg px-3 py-2 text-[11px] bg-cyan-950/40 border border-cyan-500/10 text-arc-text-3">
              …
            </div>
          </div>
        )}
        {error && (
          <p className="text-[10px] text-red-400 text-center px-2">{error}</p>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-white/10 p-2 flex gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything…"
          rows={2}
          disabled={sending}
          className="flex-1 resize-none rounded border border-white/10 bg-white/5 px-2 py-1.5 text-[11px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors disabled:opacity-50"
        />
        <button
          onClick={handleSend}
          disabled={sending || !draft.trim()}
          className="shrink-0 self-end px-3 py-1.5 rounded text-[10px] bg-cyan-900/40 text-cyan-300 border border-cyan-500/20 hover:bg-cyan-900/60 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Send
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: TypeScript type-check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npx tsc --noEmit 2>&1 | grep "AIChatSidebar" | head -10
```

Expected: No output

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/AIChatSidebar.tsx
git commit -m "feat: add AIChatSidebar component for Cortex AI assistant"
```

---

## Task 6: PersonalCanvasModal — Sidebar Layout Integration

**Files:**
- Modify: `web/cortex/components/PersonalCanvasModal.tsx`

Split the content area into a flex row. Tab content takes `flex-1`. Sidebar is 300px, mounted when `sidebarOpen` is true. Header gains a toggle button.

Current content area (line 105–111):
```tsx
<div className="flex-1 min-h-0 overflow-hidden px-4 pt-4">
  {activeTab === 'canvas'     && <PersonalCanvasContent />}
  {activeTab === 'calendar'   && <CalendarContent />}
  {activeTab === 'storyboard' && <StoryboardContent entries={storyboard} />}
  {activeTab === 'finance'    && <FinanceContent />}
  {activeTab === 'routine'    && <RoutineContent />}
</div>
```

- [ ] **Step 1: Read the current file**

Read `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/components/PersonalCanvasModal.tsx` to confirm exact line numbers before editing.

- [ ] **Step 2: Add import and `sidebarOpen` state**

Add the import at the top of the file (after existing imports):

```tsx
import { AIChatSidebar } from './AIChatSidebar';
```

Add `sidebarOpen` state inside the component (after the existing `useState<Tab>` line):

```tsx
const [sidebarOpen, setSidebarOpen] = useState(true);
```

- [ ] **Step 3: Add sidebar toggle button to the header**

In the `{/* Right: actions */}` div (currently contains the pop-out and close buttons), add the toggle button before the pop-out button:

```tsx
<button
  onClick={() => setSidebarOpen((o) => !o)}
  className="text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
>
  {sidebarOpen ? '✦ Hide AI' : '✦ AI'}
</button>
```

- [ ] **Step 4: Replace the content area with the split layout**

Replace:
```tsx
<div className="flex-1 min-h-0 overflow-hidden px-4 pt-4">
  {activeTab === 'canvas'     && <PersonalCanvasContent />}
  {activeTab === 'calendar'   && <CalendarContent />}
  {activeTab === 'storyboard' && <StoryboardContent entries={storyboard} />}
  {activeTab === 'finance'    && <FinanceContent />}
  {activeTab === 'routine'    && <RoutineContent />}
</div>
```

With:
```tsx
<div className="flex flex-1 min-h-0 overflow-hidden">
  <div className="flex-1 min-h-0 overflow-hidden px-4 pt-4">
    {activeTab === 'canvas'     && <PersonalCanvasContent />}
    {activeTab === 'calendar'   && <CalendarContent />}
    {activeTab === 'storyboard' && <StoryboardContent entries={storyboard} />}
    {activeTab === 'finance'    && <FinanceContent />}
    {activeTab === 'routine'    && <RoutineContent />}
  </div>
  {sidebarOpen && <AIChatSidebar />}
</div>
```

- [ ] **Step 5: TypeScript type-check and visual verify**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npx tsc --noEmit 2>&1 | grep "PersonalCanvasModal" | head -10
```

Expected: No output. Then open the Personal Canvas in the browser and verify: sidebar appears on the right, tabs still work, toggle button hides/shows the sidebar.

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/cortex/components/PersonalCanvasModal.tsx
git commit -m "feat: integrate AIChatSidebar into PersonalCanvasModal with collapsible toggle"
```
