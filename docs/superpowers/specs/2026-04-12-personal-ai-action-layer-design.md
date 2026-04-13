# Personal AI Action Layer — Design Spec

**Date:** 2026-04-12
**Status:** Approved
**Subsystem:** 2 of 4 — Personal AI Assistant

---

## Goal

Give the Arc-Cortex AI assistant the ability to act on your behalf — creating calendar events, logging transactions, marking habits done, sending emails, and adding contacts — without leaving the chat. Subsystem 1 gave the AI eyes (read-only context). Subsystem 2 gives it hands.

---

## Architecture

Three parts change, nothing from subsystem 1 is touched:

1. **Python sidecar** gains `sidecar/action_endpoint.py` — a new router at `/personal/action/tool` with 10 write tool dispatchers across all five personal data domains. Registered in `sidecar/server.py`.

2. **`ConversationAgent.ts`** gains a second tool set (`PERSONAL_ACTION_TOOLS`) included in every `chatWithTools()` call alongside the existing read tools. The agent intercepts write tool calls before dispatching them to the sidecar:
   - **Auto-execute tier:** dispatched immediately, result returned to LLM.
   - **Confirm / Always-confirm tiers:** serialized into `data.pendingAction` in the `AgentResult` — sidecar is not called until the user confirms.

3. **`MessageBubble.tsx`** (Cortex chat) renders an `ActionConfirmBubble` component when `data.pendingAction` is present. The bubble shows the action summary, Confirm and Cancel buttons. For Always-confirm tools it also shows an expanded preview (full email body, specific item being deleted) before the Confirm button activates.

---

## Data Flow

```
User: "Schedule a meeting with Sarah next Tuesday at 2pm"
  ↓ ConversationAgent.handle()
  ↓ chatWithTools() — LLM returns create_event tool call
  ↓ Agent detects write tool in Confirm tier
  ↓ Does NOT call sidecar
  ↓ Returns AgentResult { summary: "I'll schedule that...", data: { pendingAction: {...} } }
  ↓ MessageBubble renders ActionConfirmBubble
User clicks Confirm (or types "yes")
  ↓ Next message: parameters.confirmed = true, parameters.pendingAction = <payload>
  ↓ ConversationAgent detects confirmed + pendingAction
  ↓ Skips LLM call — directly dispatches POST /personal/action/tool
  ↓ Returns result: "Done — Meeting with Sarah added for Tuesday at 2pm."
```

For **auto-execute** tools, the sidecar is called immediately on the first turn with no confirmation step.

---

## Write Tools

Ten write tools across five domains:

| Tool | Domain | Args | Tier |
|------|--------|------|------|
| `create_event` | Calendar | `title`, `date` (YYYY-MM-DD), `time` (HH:MM), `duration_min?`, `color?`, `notes?` | Confirm |
| `delete_event` | Calendar | `event_id` | Always confirm |
| `log_transaction` | Finance | `amount` (float), `category`, `description?`, `date?`, `type?` (expense/income, default expense) | Confirm |
| `update_budget` | Finance | `category`, `amount` (float) | Confirm |
| `mark_habit_done` | Routine | `habit_title`, `date?` (default today) | **Auto-execute** |
| `create_block` | Routine | `title`, `date` (YYYY-MM-DD), `time` (HH:MM), `duration_min?` | Confirm |
| `send_email` | Email | `to`, `subject`, `body` | Always confirm |
| `reply_email` | Email | `thread_id`, `body` | Always confirm |
| `trash_thread` | Email | `thread_id` | Always confirm |
| `create_contact` | Contacts | `name`, `email?`, `phone?` | Confirm |

**Tier definitions:**
- **Auto-execute** — runs immediately, agent tells you what it did. Used only for low-stakes, easily-reversible actions.
- **Confirm** — agent proposes with assumptions filled in, waits for user approval before calling the sidecar.
- **Always confirm** — same as Confirm, but the `ActionConfirmBubble` also renders an expanded preview (full email body, specific event/thread being acted on) before the Confirm button activates.

---

## Lookup-First Pattern

Tools that need an ID (`delete_event`, `reply_email`, `trash_thread`) cannot be called directly by name. The LLM must first call a read tool to find the item, then call the write tool with the resolved ID. The agent names the specific item in the confirmation summary:

> "Reply to the thread from Alex Nguyen, Apr 10 — 'Project kickoff': [body preview]?"

> "Delete event: Dentist at 2 Family Dental, Thursday Apr 17 at 2pm?"

This pattern is enforced by the tool descriptions, which instruct the LLM to look up IDs before calling write tools.

---

## Missing Information Handling

When required information is absent, the LLM fills in reasonable assumptions and includes them in the proposed action summary. The user can correct the assumption inline ("actually make it 3pm") during confirmation. A revised `pendingAction` is generated and presented for re-confirmation before executing.

The LLM asks before proposing only when the missing information cannot be reasonably assumed — for example, the recipient of a new email.

---

## Confirmation Flow Detail

**Turn 1 — Agent proposes:**

```typescript
// AgentResult shape (new pendingAction field)
{
  agent: 'conversation',
  success: true,
  actions: ['personal_snapshot', 'llm_response', 'pending_action:create_event'],
  summary: "I'll schedule that. Does this look right?",
  data: {
    pendingAction: {
      tool: 'create_event',
      args: { title: 'Meeting with Sarah', date: '2026-04-14', time: '14:00', duration_min: 60 },
      summary: 'Create event: Meeting with Sarah — Tuesday Apr 14 at 2:00pm (1hr)',
      tier: 'confirm',
    },
    context_fragments: 3,
    llm_used: true,
  },
}
```

**Turn 2 — User confirms:**
- Button click: frontend sends next message with `parameters.pendingAction = <payload>` and `parameters.confirmed = true`
- Natural language ("yes", "go ahead"): same, confirmed flag set
- Inline revision ("actually 3pm"): LLM revises args, generates new `pendingAction`, re-presents for confirmation

**Turn 2 — Agent executes:**
1. Agent detects `intent.parameters.confirmed === true` and `intent.parameters.pendingAction` present
2. Skips LLM call
3. Dispatches `POST /personal/action/tool` with stored tool + args
4. Returns result summary

**Cancel:** Frontend drops `pendingAction`, sends clean next message. No sidecar call is ever made.

---

## Python Sidecar Changes

### New file: `sidecar/action_endpoint.py`

```python
router = APIRouter(tags=["actions"])

_KNOWN_ACTION_TOOLS = {
    "create_event", "delete_event",
    "log_transaction", "update_budget",
    "mark_habit_done", "create_block",
    "send_email", "reply_email", "trash_thread",
    "create_contact",
}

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
        return ActionToolResponse(result=json.dumps(result) if not isinstance(result, str) else result, error=None)
    except Exception as exc:
        logger.warning("Action tool %s failed: %s", body.tool, exc)
        return ActionToolResponse(result="", error=str(exc))
```

Each dispatcher calls the existing store write methods:
- `create_event` → `CalendarStore.create_event()`
- `delete_event` → `CalendarStore.delete_event()`
- `log_transaction` → `FinanceStore.create_transaction()`
- `update_budget` → `FinanceStore.list_budgets()` (find by category) + `FinanceStore.update_budget(id, amount=...)`
- `mark_habit_done` → `HabitStore.list_habits()` (find by title) + `CompletionStore.toggle()`
- `create_block` → `BlockStore.create_block()`
- `send_email` → `GmailProvider.send()`
- `reply_email` → `GmailProvider.get_thread()` (fetch last message ID) + `GmailProvider.send()` with `thread_id` and `reply_to_message_id`
- `trash_thread` → `GmailProvider.trash_thread()`
- `create_contact` → `ContactStore.create_contact()`

### Modify: `sidecar/server.py`

```python
from sidecar.action_endpoint import router as action_router
app.include_router(action_router)
```

---

## TypeScript Changes

### `src/cortex/agents/conversationAgent.ts`

**Add `PERSONAL_ACTION_TOOLS` constant** (10 tool definitions with descriptions that include the lookup-first instruction for ID-based tools).

**Add `AUTO_EXECUTE_TOOLS` set:**
```typescript
const AUTO_EXECUTE_TOOLS = new Set(['mark_habit_done']);
```

**Add `CONFIRM_TOOLS` set** (all write tools except auto-execute):
```typescript
const CONFIRM_TOOLS = new Set([
  'create_event', 'delete_event', 'log_transaction', 'update_budget',
  'create_block', 'send_email', 'reply_email', 'trash_thread', 'create_contact',
]);
```

**Update `chatWithTools()` call** to include both read and write tools:
```typescript
const allTools = [...PERSONAL_CONTEXT_TOOLS, ...PERSONAL_ACTION_TOOLS];
const llmResponse = await this.llm.chatWithTools(llmMessages, allTools);
```

**Intercept write tool calls in the tool loop:**
```typescript
const writeCalls = llmResponse.tool_calls.filter(tc => CONFIRM_TOOLS.has(tc.function.name));
const autoExecuteCalls = llmResponse.tool_calls.filter(tc => AUTO_EXECUTE_TOOLS.has(tc.function.name));

// Auto-execute tools: dispatch immediately
for (const tc of autoExecuteCalls) {
  const result = await this.executeActionTool(tc.function.name, parsedArgs);
  llmMessages.push({ role: 'tool', tool_call_id: tc.id, content: result });
}

// Confirm-tier tools: serialize as pendingAction, break loop
if (writeCalls.length > 0) {
  const tc = writeCalls[0]; // handle one at a time
  const args = JSON.parse(tc.function.arguments);
  pendingAction = { tool: tc.function.name, args, summary: buildActionSummary(tc.function.name, args) };
  break;
}
```

**Handle `confirmed: true` at the start of `handle()`:**
```typescript
const confirmed = intent.parameters?.confirmed as boolean | undefined;
const pendingAction = intent.parameters?.pendingAction as PendingAction | undefined;

if (confirmed && pendingAction) {
  const result = await this.executeActionTool(pendingAction.tool, pendingAction.args);
  return { agent: 'conversation', success: true, actions: [`action_executed:${pendingAction.tool}`], summary: result };
}
```

**Add `executeActionTool()` private method** (mirrors `executePersonalTool()` but calls `/personal/action/tool`).

**Add `buildActionSummary()` private method** — generates the human-readable summary string for each tool/args combination.

### `AgentResult` type

Add `pendingAction` to the `data` field:
```typescript
data?: {
  entity_id?: string;
  context_fragments: number;
  llm_used: boolean;
  pendingAction?: {
    tool: string;
    args: Record<string, unknown>;
    summary: string;
    tier: 'confirm' | 'always_confirm';
  };
};
```

---

## Frontend Changes

### New: `web/cortex/components/ActionConfirmBubble.tsx`

Renders within `MessageBubble` when `message.data?.pendingAction` is present.

- Shows `pendingAction.summary` as the action description
- For `tier === 'always_confirm'`: renders expanded preview (email body, event details) before activating the Confirm button
- **Confirm button:** calls `onConfirm(pendingAction)` → parent sends next message with `confirmed: true` + payload
- **Cancel button:** calls `onCancel()` → parent sends clean message, no payload

### Modify: `web/cortex/components/MessageBubble.tsx`

Import and render `ActionConfirmBubble` when `message.data?.pendingAction` is set.

### Modify: `web/cortex/components/ChatView.tsx`

Pass `onConfirm` and `onCancel` handlers down to `MessageBubble`. `onConfirm` appends the next user message with the pending action payload attached to `parameters`.

---

## Error Handling

| Failure point | Behavior |
|---|---|
| Write tool sidecar call fails | Returns error string; agent replies "I wasn't able to complete that — [reason]" |
| ID-based tool (delete/reply/trash) — read lookup finds nothing | Agent replies "I couldn't find [item] — can you be more specific?" |
| User revises assumption during confirm ("actually 3pm") | LLM revises args, new `pendingAction` presented for re-confirmation |
| `send_email` missing `to` | LLM asks "Who should I send this to?" before proposing |
| Sidecar times out on execute | Reports failure, no partial write |
| User cancels | `pendingAction` dropped client-side, no sidecar call |
| Multiple write tool calls in one LLM response | Agent handles one at a time; first write tool triggers confirm flow |

---

## Testing

**Python (`action_endpoint.py`):**
- Each of the 10 tools dispatches and returns expected shape
- Unknown tool returns `{"error": "unknown tool: ..."}` with HTTP 200
- Store exceptions return error body, not HTTP 500
- `mark_habit_done` with unknown habit title returns descriptive error

**TypeScript (`ConversationAgent.ts`):**
- Write tool call (confirm tier) → `pendingAction` in response, sidecar NOT called
- Auto-execute tool (`mark_habit_done`) → sidecar called immediately, no `pendingAction`
- `confirmed: true` + valid `pendingAction` → sidecar called, result in summary, LLM skipped
- Always-confirm tool (`send_email`) → `pendingAction` with `tier: 'always_confirm'`

**Frontend (`ActionConfirmBubble`):**
- Renders when `data.pendingAction` present; not rendered otherwise
- Confirm fires `onConfirm` with correct payload
- Cancel fires `onCancel`, no payload
- Always-confirm renders expanded preview; Confirm button disabled until preview visible

---

## What This Is Not

- No proactive alerts or push notifications (subsystem 3)
- No memory of past actions across sessions beyond what the stores hold
- No batch actions ("cancel all my meetings this week") — one action per confirmation turn
- No Google Calendar sync writes — writes go to the local `CalendarStore` only
- No Plaid writes — `log_transaction` writes to local `FinanceStore`, not bank accounts
