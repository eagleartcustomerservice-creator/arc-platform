# Cortex AI Assistant Design

**Date:** 2026-04-11  
**Status:** Approved

---

## Goal

Implement an Active Cortex AI Assistant — a persistent chat sidebar inside the Personal Canvas modal that can read and write data across all tabs (Finance, Calendar, Routine, Goals) and surface proactive alerts from both rule-based monitors and a scheduled AI insight scan.

This is the AI foundation layer. The AI Daily/Weekly Summary and future Contacts/Emails tabs will be built on top of this same infrastructure.

---

## Architecture

Three layers on top of the existing infrastructure:

1. **`AIStore`** — persists conversation history and alerts to `ai_context.json`
2. **`/personal/ai/*` endpoints** — FastAPI router that assembles cross-store context, calls the existing Ollama inference endpoint, parses write actions, and manages alerts
3. **`AIChatSidebar`** — persistent right panel (300px, collapsible) inside `PersonalCanvasModal`, always mounted, always showing the last conversation

The AI uses the existing Ollama inference bridge at `POST /v1/chat/completions`. It does **not** share state with the pyramid/card system directly — it is a separate conversation thread — but it can explicitly reference storyboard cards via context injection.

---

## Data Model

### File: `system/personal/data/ai_context.json`

```json
{
  "conversations": {
    "<session_id>": [
      { "role": "system", "content": "..." },
      { "role": "user", "content": "..." },
      { "role": "assistant", "content": "..." }
    ]
  },
  "alerts": [
    {
      "id": "uuid-hex",
      "type": "rule",
      "message": "Grocery budget at 82% — $328 of $400 used",
      "severity": "info | warn | critical",
      "created_at": "2026-04-11T09:00:00",
      "dismissed": false
    }
  ],
  "last_scan": "2026-04-11T08:00:00"
}
```

**Alert types:**
- `"rule"` — fired by deterministic threshold checks (cheap, runs on every chat request)
- `"ai"` — fired by scheduled AI insight scan (`POST /personal/ai/scan`)

**Alert severity:**
- `"info"` — neutral insight (e.g., "You've hit your savings goal for the month")
- `"warn"` — approaching a threshold (budget > 80%, goal no deposit in 30d)
- `"critical"` — threshold exceeded (budget > 100%, routine streak broken 3+ days)

### Write Actions (embedded in AI response)

The AI embeds structured action tags in its reply. Backend strips them before returning `reply` to the frontend, executes them against the appropriate store, and returns results in `actions_taken`.

```
[[ACTION:add_transaction:{"date":"2026-04-11","amount":50,"category":"Groceries","description":"Trader Joe's","type":"expense"}]]
[[ACTION:deposit_goal:{"goal_id":"<id>","amount":200,"date":"2026-04-11"}]]
[[ACTION:create_event:{"title":"Dentist","date":"2026-04-12","time":"14:00"}]]
```

Supported action types (Phase 1):
- `add_transaction` — creates a Finance transaction
- `deposit_goal` — appends deposit to a Goal
- `create_event` — creates a Calendar event
- `add_routine_task` — adds a task to Routine

---

## Backend

### File: `system/personal/ai_store.py`

`AIStore` class. Constructor: `data_dir: str`. Stores to `{data_dir}/ai_context.json`. Uses atomic tmp-then-replace, consistent with `FinanceStore`, `CalendarStore`, `RoutineStore`.

**Methods:**

```python
_load() -> dict               # returns {"conversations": {}, "alerts": [], "last_scan": null}
_save(data: dict) -> None     # atomic write

get_conversation(session_id: str) -> list[dict]
append_message(session_id: str, role: str, content: str) -> None
clear_conversation(session_id: str) -> None

list_alerts(include_dismissed: bool = False) -> list[dict]
add_alert(type: str, message: str, severity: str) -> dict   # assigns uuid id, created_at
dismiss_alert(id: str) -> None                               # raises KeyError if not found

get_last_scan() -> str | None
set_last_scan(ts: str) -> None

run_rule_checks(finance_store, calendar_store, routine_store) -> list[dict]
# Checks (only adds alert if no existing undismissed alert for same condition):
#   - Any budget category spent > 80% of monthly_limit → warn
#   - Any budget category spent > 100% of monthly_limit → critical
#   - Any goal with no deposit in last 30 days and current_amount < target_amount → warn
#   - Routine streak broken (missed 2+ consecutive days) → critical
# Returns list of newly created alerts
```

**Context assembly helper:**

```python
build_context_snapshot(finance_store, calendar_store, routine_store, ai_store, session_id: str) -> str
# Returns a plain-text context block injected into the system prompt:
#   - Finance: current month summary (income/spent/remaining), budget status per category, active goals
#   - Calendar: next 7 days events (title, date, time)
#   - Routine: today's tasks + streak status (streak = consecutive days with at least one completed task)
#   - Storyboard: last 5 storyboard cards from conversation history (title + summary), if present
```

### File: `system/sidecar/ai_endpoint.py`

FastAPI router, `prefix="/personal/ai"`, `tags=["ai"]`.

**Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/personal/ai/chat` | Send a message, get AI reply |
| GET | `/personal/ai/alerts` | List active (non-dismissed) alerts |
| POST | `/personal/ai/alerts/dismiss/{id}` | Dismiss an alert |
| POST | `/personal/ai/scan` | Trigger AI insight scan |
| DELETE | `/personal/ai/conversation/{session_id}` | Clear conversation history |

**`POST /personal/ai/chat` — request:**
```json
{ "session_id": "abc12345", "message": "How much did I spend on groceries?" }
```

**Flow:**
1. Run `run_rule_checks()` — fire any new threshold alerts
2. Assemble context snapshot via `build_context_snapshot()`
3. Get conversation history via `get_conversation(session_id)`
4. If first message in session, prepend system prompt (see below)
5. Append user message
6. Call `POST /v1/chat/completions` with full messages array
7. Parse AI reply for `[[ACTION:...]]` tags — execute each against appropriate store. If a tag has malformed JSON or an unknown action type, skip it and log a warning (do not crash the response)
8. Strip all `[[ACTION:...]]` tags from reply text (including failed ones)
9. Append assistant reply to history
10. Return `{ "reply": str, "actions_taken": [{"type": str, "description": str}] }`

**System prompt injected at conversation start:**
```
You are Cortex, a personal AI assistant. You have access to the user's personal data across Finance, Calendar, Routine, and Goals. Answer questions directly using the data below. When the user asks you to create or modify data, include the appropriate [[ACTION:...]] tags in your response — they will be executed automatically.

Current data snapshot:
{context_snapshot}
```

**`POST /personal/ai/scan` — flow:**
1. Assemble full context snapshot
2. Send to inference with prompt: "Review the user's personal data below and identify 2-3 actionable insights worth surfacing. Be specific (include numbers). Return each insight as a single sentence."
3. Parse response into individual insights (split by newline or numbered list)
4. Store each as `type: "ai"` alert with appropriate severity
5. Update `last_scan` timestamp
6. Return `{ "alerts_created": int, "last_scan": str }`

### File: `system/sidecar/server.py` (modification)

```python
from sidecar.ai_endpoint import router as ai_router
app.include_router(ai_router)
```

---

## Frontend

### File: `web/cortex/lib/personalAI/aiChatClient.ts`

`const BASE = '/api/personal/ai'`

```ts
export interface ChatMessage { role: 'user' | 'assistant' | 'system'; content: string; }
export interface ActionTaken { type: string; description: string; }
export interface ChatResponse { reply: string; actions_taken: ActionTaken[]; }
export interface AIAlert { id: string; type: 'rule' | 'ai'; message: string; severity: 'info' | 'warn' | 'critical'; created_at: string; dismissed: boolean; }

sendMessage(session_id: string, message: string): Promise<ChatResponse>
getAlerts(): Promise<AIAlert[]>
dismissAlert(id: string): Promise<void>
triggerScan(): Promise<{ alerts_created: number; last_scan: string }>
clearConversation(session_id: string): Promise<void>
```

### File: `web/cortex/lib/personalAI/useAIChat.ts`

`'use client'`

```ts
export interface UseAIChatReturn {
  messages: { role: 'user' | 'assistant'; content: string; actions?: ActionTaken[] }[];
  alerts: AIAlert[];
  sending: boolean;
  error: string | null;
  sendMessage: (text: string) => Promise<void>;
  dismissAlert: (id: string) => Promise<void>;
  triggerScan: () => Promise<void>;
  clearConversation: () => Promise<void>;
}
```

- `sessionId` pulled from `usePersonalAI()` context (shared session)
- `messages` is local state (conversation visible in UI), initialized empty
- Alerts fetched on mount and after every `sendMessage` (rule checks run server-side on each chat request)
- `sending` disables input while waiting for AI response
- `sendMessage` optimistically appends user message before awaiting reply

### File: `web/cortex/components/AIChatSidebar.tsx`

`'use client'`

Layout (300px wide, `border-l border-white/10`, `flex flex-col h-full`):

```
┌─ AIChatSidebar ─────────────────────────────┐
│ Header: "✦ Cortex AI" + scan button + clear  │  shrink-0, h-8, border-b
├─────────────────────────────────────────────┤
│ Alert banners (warn/critical only, dismissible) │  shrink-0, shown if alerts.length > 0
├─────────────────────────────────────────────┤
│ Scrollable message thread                    │  flex-1, overflow-y-auto
│   User message (right-aligned, bg-white/10) │
│   Assistant reply (left-aligned, bg-cyan/10)│
│   Action confirmations (below reply, muted) │
├─────────────────────────────────────────────┤
│ Input row: textarea + Send button            │  shrink-0, border-t
└─────────────────────────────────────────────┘
```

- Info alerts are not shown as banners (too noisy) — they are only visible in a future "Alerts" view
- Warn → amber border/background; critical → red border/background
- Action confirmations render as `text-[10px] text-arc-text-3` lines below the assistant message: "✓ Transaction added: $50 Groceries"
- `textarea` auto-submits on Enter (without Shift), sends on button click
- Empty input or `sending=true` disables Send

### File: `web/cortex/components/PersonalCanvasModal.tsx` (modification)

Tab content area changes from full-width to split:

```tsx
// Before:
<div className="flex-1 min-h-0 overflow-hidden px-4 pt-4">
  {/* tab content */}
</div>

// After:
<div className="flex flex-1 min-h-0 overflow-hidden">
  <div className="flex-1 min-h-0 overflow-hidden px-4 pt-4">
    {/* tab content */}
  </div>
  {sidebarOpen && <AIChatSidebar />}
</div>
```

Header gains a toggle button (between tabs and close button):

```tsx
<button onClick={() => setSidebarOpen(o => !o)} className="...">
  ✦ {sidebarOpen ? 'Hide AI' : 'AI'}
</button>
```

`sidebarOpen` defaults to `true`.

---

## Proactive Alert Rules

All checks run in `run_rule_checks()`. A check only creates a new alert if no existing **undismissed** alert exists for the same condition (deduplication by condition key).

| Condition | Severity | Message format |
|-----------|----------|----------------|
| Budget category spent > 80% of limit | warn | `"{category} budget at {pct}% — ${spent} of ${limit} used"` |
| Budget category spent > 100% of limit | critical | `"{category} over budget — ${spent} spent, ${limit} limit"` |
| Goal no deposit in 30+ days, not complete | warn | `"No deposit to '{title}' in {days} days — ${current} of ${target}"` |
| Routine streak broken 2+ consecutive days | critical | `"Routine streak broken — {days} days with no completed tasks"` |

---

## Out of Scope (Phase 2+)

- Ollama tool/function calling (replacing `[[ACTION:...]]` tag parsing)
- AI Daily/Weekly Summary (separate spec — builds on this foundation)
- Contacts tab
- Emails tab
- Alert history view
- Conversation search
- AI-generated routine suggestions
