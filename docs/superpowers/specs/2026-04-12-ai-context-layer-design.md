# AI Context Layer — Design Spec

**Date:** 2026-04-12
**Status:** Approved
**Subsystem:** 1 of 4 — Personal AI Assistant

---

## Goal

Give the Arc-Cortex AI assistant real-time awareness of your personal life — calendar events, finances, email, and daily routine — so it can answer questions and offer insight without you having to paste data into the chat. Read-only this phase; the Action Layer (subsystem 2) will handle writes.

---

## Architecture

Two layers of change:

1. **Python sidecar** gains two new files that expose personal data to any caller:
   - `personal/context_assembler.py` — assembles a compact (~300 token) daily snapshot
   - `sidecar/context_endpoint.py` — router with two endpoints: snapshot fetch and tool execution

2. **Fastify ConversationAgent** is updated to pull that snapshot and use OpenAI function calling:
   - `LLMClient.ts` gains a `chatWithTools()` method
   - `ConversationAgent.ts` injects the snapshot, defines tools, and handles the tool-call loop

The existing `ai_endpoint.py` (Personal Canvas chat, Ollama-backed) is **not touched** in this phase. The context layer targets the main Cortex chat in the enterprise portal.

---

## Data Flow

```
User message → ConversationAgent
  ↓ GET /personal/context/snapshot
  Python sidecar → context_assembler.py → ~300 token string
  ↓ inject snapshot into system prompt
  ↓ send to OpenAI with tool definitions
  OpenAI responds:
    → directly (snapshot was enough) → reply
    → tool_calls → POST /personal/context/tool
      Python sidecar executes tool → returns data
      Loop (max 5 rounds) until non-tool response
  → final reply to user
```

---

## Python Sidecar Changes

### New file: `personal/context_assembler.py`

Assembles a human-readable snapshot string from live store data. Called once per chat message.

**Snapshot format (~300 tokens):**

```
Today: Monday, April 12 2026

CALENDAR (3 events):
• 9:00am — Team standup (30m)
• 2:00pm — Dentist at 2 Family Dental (1h)
• 6:00pm — Dinner with Sarah

FINANCE (April):
• Spent $1,240 of $2,000 budget (62%)
• Top categories: Groceries $312, Dining $198, Transport $87
• Accounts: Chase Checking $3,420 | Savings $12,100
• 3 unreviewed transactions

EMAIL:
• 7 unread

ROUTINE (today):
• ✓ Morning workout
• ✗ Review weekly goals
• ✗ Evening walk
```

**Interface:**

```python
class ContextAssembler:
    def __init__(self, data_dir: str) -> None: ...

    def build_snapshot(self) -> str:
        """
        Returns compact snapshot string.
        Tolerates missing stores — omits sections that fail silently.
        Never raises.
        """
```

Each section is built by a private method (`_calendar_section`, `_finance_section`, etc.) that catches all exceptions and returns an empty string on failure. The assembler includes a section only if it returns content. This means partial data is always better than a crash.

**Dependencies:** `calendar_store.CalendarStore`, `finance_store.FinanceStore`, `routine_store.BlockStore` + `CompletionStore`. No network calls — reads local JSON stores only.

---

### New file: `sidecar/context_endpoint.py`

FastAPI router. Two endpoints.

**`GET /personal/context/snapshot`**

Returns the assembled snapshot as a JSON string. Used by ConversationAgent before each message.

```python
class SnapshotResponse(BaseModel):
    snapshot: str
    assembled_at: str  # ISO datetime

@router.get("/personal/context/snapshot")
async def get_snapshot() -> SnapshotResponse:
    assembler = ContextAssembler(data_dir=_data_dir())
    snapshot = assembler.build_snapshot()
    return SnapshotResponse(snapshot=snapshot, assembled_at=datetime.utcnow().isoformat())
```

**`POST /personal/context/tool`**

Executes a single tool call by name. Used by ConversationAgent when OpenAI returns `tool_calls`.

```python
class ToolCallRequest(BaseModel):
    tool: str   # e.g. "get_calendar_events"
    args: dict  # JSON args from OpenAI

class ToolCallResponse(BaseModel):
    result: str  # Serialized result (always a string for LLM consumption)
    error: str | None = None

@router.post("/personal/context/tool")
async def execute_tool(body: ToolCallRequest) -> ToolCallResponse:
    ...
```

**Supported tools:**

| Tool | Args | Returns |
|------|------|---------|
| `get_calendar_events` | `date?: str (YYYY-MM-DD)`, `days?: int (default 7)` | JSON list of events with title, date, time, duration |
| `get_transactions` | `month?: str (YYYY-MM)`, `account_id?: str`, `category?: str` | JSON list of transactions |
| `get_emails` | `limit?: int (default 10)`, `unread_only?: bool (default true)` | JSON list of email summaries (subject, from, date, snippet) |
| `get_routine_tasks` | `date?: str (YYYY-MM-DD, default today)` | JSON list of tasks with completion status |
| `get_contacts` | `query?: str` | JSON list of matching contacts |

Unknown `tool` name returns `{"error": "unknown tool: <name>"}` with HTTP 200 (so LLM can see the error and recover).

**Registration in `sidecar/server.py`:** add `from sidecar.context_endpoint import router as context_router` and `app.include_router(context_router)`.

---

## Fastify Changes

### `src/cortex/adapters/llm/LLMClient.ts`

Add `chatWithTools()` method alongside existing `chat()`. Does not modify `chat()` or `chatStream()`.

```typescript
export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;  // JSON Schema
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

async chatWithTools(
  messages: ChatMessage[],
  tools: ToolDefinition[],
  opts?: { temperature?: number; maxTokens?: number }
): Promise<LLMToolResponse>
```

Implementation is identical to `chat()` except:
- Adds `tools` array to the request body
- Adds `tool_choice: 'auto'` to the request body
- When `finish_reason === 'tool_calls'`, parses `choices[0].message.tool_calls` and returns them in `LLMToolResponse.tool_calls`; `content` will be empty string
- When disabled/fallback, returns normal fallback response with no `tool_calls`
- Message serialization must include `tool_call_id` when `role === 'tool'`: `messages.map((m) => ({ role: m.role, content: m.content, ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}) }))`

**Tool definitions** (hardcoded as a constant `PERSONAL_CONTEXT_TOOLS: ToolDefinition[]` in `ConversationAgent.ts`):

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
      description: "Get daily routine tasks and completion status. Use when the user asks about their tasks, to-do list, or daily routine.",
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

---

### `src/cortex/agents/ConversationAgent.ts`

Two additions to `handle()`:

**1. Snapshot injection (Phase 1.4, before intelligence context)**

```typescript
// Phase 1.4: Personal context snapshot
const personalSnapshot = await this.fetchPersonalSnapshot();
if (personalSnapshot) {
  contextFragments.push(`[Personal Context]\n${personalSnapshot}`);
  actions.push('personal_snapshot');
}
```

`fetchPersonalSnapshot()` is a private method:

```typescript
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
    return null;  // non-critical, chat proceeds without it
  }
}
```

**2. Tool call loop (replaces the current `this.llm.ask()` call)**

When the LLM requests tool calls, execute them against the sidecar and feed results back until a non-tool response is received or the round limit (5) is reached.

```typescript
// Phase 2: LLM Response Generation
// Build initial messages: system prompt with context, conversation history, current user message
const systemContent = `${this.llm.systemPrompt}\n\nRelevant context:\n${contextBlock}`;
const llmMessages: ChatMessage[] = [
  { role: 'system', content: systemContent },
  ...(conversationHistory?.slice(-6) ?? []).map((h) => ({ role: h.role as 'user' | 'assistant', content: h.content })),
  { role: 'user', content: inputText },
];

const MAX_TOOL_ROUNDS = 5;
let toolRound = 0;

while (toolRound < MAX_TOOL_ROUNDS) {
  const llmResponse = await this.llm.chatWithTools(llmMessages, PERSONAL_CONTEXT_TOOLS);

  if (!llmResponse.tool_calls?.length) {
    summary = llmResponse.content;
    actions.push('llm_response');
    break;
  }

  // Append the assistant's tool_calls message first (required by OpenAI API)
  llmMessages.push({ role: 'assistant', content: '', tool_calls: llmResponse.tool_calls });

  // Execute each tool call and append results
  actions.push(`tool_round:${toolRound + 1}`);
  for (const tc of llmResponse.tool_calls) {
    const result = await this.executePersonalTool(tc.function.name, JSON.parse(tc.function.arguments));
    llmMessages.push({ role: 'tool', tool_call_id: tc.id, content: result });
  }
  toolRound++;
}

if (toolRound >= MAX_TOOL_ROUNDS) {
  // Force a final response without tools
  const finalResponse = await this.llm.chat(llmMessages);
  summary = finalResponse.content;
  actions.push('tool_limit_reached');
}
```

`executePersonalTool()` is a private method that calls `POST /personal/context/tool`:

```typescript
private async executePersonalTool(tool: string, args: Record<string, unknown>): Promise<string> {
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

`ChatMessage` needs two new optional fields. Update the interface in `LLMClient.ts`:

```typescript
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;   // required when role === 'tool'
  tool_calls?: ToolCall[]; // present on assistant messages that request tool calls
}
```

Also expose `systemPrompt` as a readonly getter on `LLMClient` so `ConversationAgent` can prefix it when building the system message:

```typescript
get systemPrompt(): string { return this.systemPrompt; }
```

(Rename the private field to `_systemPrompt` to avoid collision.)

---

## Configuration

No new env vars needed. Uses existing:
- `PERSONAL_AI_URL` — Python sidecar URL (default: `http://localhost:8080`)
- `OPENAI_API_KEY` — already set
- `ENABLE_CORTEX_LLM=true` — already set to enable LLM

---

## Error Handling

| Failure point | Behavior |
|---------------|----------|
| Snapshot fetch times out / fails | `fetchPersonalSnapshot()` returns `null`; chat continues without snapshot |
| Tool call execution fails | Returns error string to LLM; LLM can acknowledge and continue |
| LLM returns tool_calls with invalid JSON args | `JSON.parse` throws → tool result is `"Tool execution failed: ..."` |
| Tool loop hits 5 rounds | Forces final `chat()` call without tools |
| Entire `chatWithTools()` fails | Falls back to existing `fallbackResponse()` |

---

## Testing

**Python (`context_assembler.py`):**
- Snapshot includes all four sections when stores have data
- Missing store (no file on disk) → section omitted, no exception
- Empty store (no events/transactions) → section omitted
- `build_snapshot()` never raises

**Python (`context_endpoint.py`):**
- `GET /personal/context/snapshot` returns 200 with `snapshot` and `assembled_at`
- `POST /personal/context/tool` with known tool name returns result
- `POST /personal/context/tool` with unknown tool name returns `{"error": "unknown tool: ..."}`
- Tool args forwarded correctly to store methods

**TypeScript (`LLMClient.ts`):**
- `chatWithTools()` when disabled returns fallback with no `tool_calls`
- `chatWithTools()` with mocked OpenAI response containing `tool_calls` parses and returns them
- `chatWithTools()` with normal (non-tool) response returns content normally

**TypeScript (`ConversationAgent.ts`):**
- Snapshot injected as `[Personal Context]` fragment when sidecar available
- Snapshot absent (sidecar down) — chat proceeds without it
- Tool call loop executes and feeds results back
- Loop terminates after 5 rounds and forces final response

---

## What This Is Not

- No writes to any store (read-only phase)
- No email reply generation
- No proactive notifications or push
- No changes to the existing Personal Canvas AI chat (`ai_endpoint.py`)
- No calendar/finance/email data syncing changes — uses whatever is already stored
