-- ================================================================
-- 104 AI Chat — Conversations + Messages + Usage Log Fix
--
-- Adds tables for the LLM-backed AI assistant:
--   ai_conversations — chat session tracking
--   ai_messages      — per-message log with role, tokens, cost
--
-- Also recreates ai_usage_log to expand the service CHECK constraint
-- from ('vision','embedding','ocr','metadata') to include 'chat'.
-- SQLite doesn't support ALTER TABLE ... ALTER CHECK, so we must
-- recreate the table.
-- ================================================================

-- 1. AI Conversations (one per chat session)
CREATE TABLE IF NOT EXISTS ai_conversations (
  conversation_id   TEXT PRIMARY KEY,
  person_id         TEXT NOT NULL,
  title             TEXT,
  model             TEXT NOT NULL DEFAULT 'gpt-4o',
  message_count     INTEGER NOT NULL DEFAULT 0,
  total_tokens      INTEGER NOT NULL DEFAULT 0,
  total_cost_usd    REAL NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (person_id) REFERENCES people(person_id)
);
CREATE INDEX IF NOT EXISTS idx_ai_conv_person ON ai_conversations(person_id, updated_at);

-- 2. AI Messages (append-only message log within conversations)
CREATE TABLE IF NOT EXISTS ai_messages (
  message_id        TEXT PRIMARY KEY,
  conversation_id   TEXT NOT NULL,
  role              TEXT NOT NULL CHECK(role IN ('user','assistant','system','tool')),
  content           TEXT,
  tool_calls_json   TEXT,
  tool_results_json TEXT,
  input_tokens      INTEGER DEFAULT 0,
  output_tokens     INTEGER DEFAULT 0,
  cost_usd          REAL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES ai_conversations(conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_ai_msg_conv ON ai_messages(conversation_id, created_at);

-- 3. Recreate ai_usage_log with expanded CHECK constraint
-- Step A: Rename existing table
ALTER TABLE ai_usage_log RENAME TO ai_usage_log_old;

-- Step B: Create new table with 'chat' in CHECK
CREATE TABLE ai_usage_log (
  usage_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  service TEXT NOT NULL CHECK(service IN ('vision','embedding','ocr','metadata','chat')),
  model TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_usd REAL DEFAULT 0,
  master_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_person ON ai_usage_log(person_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_service ON ai_usage_log(service);

-- Step C: Copy existing data
INSERT INTO ai_usage_log (usage_id, person_id, service, model, input_tokens, output_tokens, cost_usd, master_id, created_at)
SELECT usage_id, person_id, service, model, input_tokens, output_tokens, cost_usd, master_id, created_at
FROM ai_usage_log_old;

-- Step D: Drop old table
DROP TABLE ai_usage_log_old;
