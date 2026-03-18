# Admin Control Tower - Features Location Guide

**Date:** 2026-02-15
**Issue:** Can't find AI Command Palette and other features
**Status:** ✅ Features ARE in the code, here's how to access them

---

## ✅ Features That ARE Implemented

All these features exist in the code and should be visible:

### 1. AI Command Palette 🤖
**File:** `web/admin/components/AICommandPalette.tsx`
**Status:** ✅ Implemented (189 lines)
**Keyboard Shortcut:** `Cmd+Shift+K` (Mac) or `Ctrl+Shift+K` (Windows)

**How to access:**
1. Open admin portal: http://localhost:3300
2. Press `Cmd+Shift+K` on Mac (or `Ctrl+Shift+K` on Windows)
3. OR click the purple "🤖 AI Assistant" button in the top-right

**Features:**
- Natural language commands
- Intent recognition (query, action, navigation, export, analysis)
- Command history (last 10 queries)
- Mock AI processing (line 66: "TODO: Replace with actual AI API")

**Current State:** UI implemented, AI backend not connected yet

### 2. AI Assistant Button
**File:** `web/admin/components/AIAssistantButton.tsx`
**Location:** Top-right of every admin page (line 170 in layout.tsx)
**Visual:** Purple gradient button with 🤖 emoji and pulsing green indicator

**What it does:**
- Triggers the AI Command Palette when clicked
- Shows keyboard shortcut hint (⌘⇧K)
- Pulsing animation to draw attention

### 3. Global Search
**File:** `web/admin/components/GlobalSearch.tsx`
**Location:** Top bar, left of notification bell
**Keyboard Shortcut:** `Cmd+K` (standard search, different from AI palette)

### 4. Collaboration Features
**Files:**
- `web/admin/components/CollaborationPresence.tsx`
- `web/admin/components/LiveCursors.tsx`

**Location:** Top-right (presence avatars) + full-page (live cursors)

### 5. Notification Center
**File:** `web/admin/components/NotificationCenter.tsx`
**Location:** Top bar (bell icon)

### 6. All Admin Pages (24 pages)
```
✅ Control Tower (/)
✅ Monitoring (/monitoring)
✅ Performance (/performance)
✅ Master Assets (/masters)
✅ Tokens & Editions (/tokens)
✅ Certifications (/certifications)
✅ Capture Sessions (/capture)
✅ Users (/users)
✅ Content Management (/content)
✅ Print Orders (/orders)
✅ Print Partners (/partners)
✅ Financials (/financials)
✅ Analytics (/analytics)
✅ Blockchain (/blockchain)
✅ System Health (/health)
✅ Health Monitoring (/health/monitoring)
✅ Simulation (/simulation)
✅ API Keys (/api-keys)
✅ Audit Log (/audit)
✅ Workflows (/workflows)
✅ Collaboration (/collaboration)
✅ Developer Console (/developer)
✅ Settings (/settings)
✅ Login (/login)
```

---

## Why You Might Not See Them

### Reason 1: Development Mode Fast Refresh
The admin container is running in development mode (`next dev`). Sometimes React components don't mount properly on first load.

**Fix:**
```bash
# Hard refresh the browser
Cmd+Shift+R (Mac) or Ctrl+Shift+F5 (Windows)

# Or restart admin container
docker compose restart admin
```

### Reason 2: JavaScript Not Loading
Check browser console (F12) for errors.

**Common issues:**
- Module loading errors
- React hydration mismatch
- Client/server mismatch

### Reason 3: Looking at Wrong Page
Some features are page-specific:
- Monitoring charts: `/health/monitoring`
- Performance metrics: `/performance`
- Analytics: `/analytics`

### Reason 4: Auth Required
Some pages need authentication first:
1. Go to `/login`
2. Enter credentials
3. Then navigate to other pages

---

## How to Test AI Command Palette RIGHT NOW

1. **Open admin portal:**
   ```
   http://localhost:3300
   ```

2. **Press keyboard shortcut:**
   ```
   Cmd+Shift+K (Mac)
   Ctrl+Shift+K (Windows)
   ```

3. **Or click the button:**
   - Look for purple gradient button in top-right
   - Has 🤖 emoji and "AI Assistant" text
   - Pulsing green dot

4. **Type a command:**
   ```
   "Show me recent errors"
   "Export user list to CSV"
   "Navigate to financials"
   "Analyze platform performance"
   ```

5. **See the response:**
   - AI understanding text
   - Suggested commands
   - Execute button for each command

---

## Mock AI Responses (Currently Implemented)

The AI palette has mock responses hardcoded for testing:

**Example queries it recognizes:**
- "recent errors" → Shows error list action
- "users" → Navigation to /users
- "export" → CSV export action
- "performance" → Navigate to /performance
- "search" → Open global search

**File:** `web/admin/components/AICommandPalette.tsx` (line 82-180)

---

## What's NOT Connected Yet

### 1. Real AI Backend ❌
**Line 66:** `TODO: Replace with actual AI API call (OpenAI or equivalent model provider)`

**Current state:** Mock responses using pattern matching

**To connect:**
```typescript
// Replace simulateAIProcessing with real API:
const response = await fetch('/api/ai/command', {
  method: 'POST',
  body: JSON.stringify({ query: userQuery }),
  headers: { 'Content-Type': 'application/json' }
});
```

### 2. OpenAI API Key ❌
**.env file:** `OPENAI_API_KEY` is not set

**Evidence from logs:**
```
⚠️  OPENAI_API_KEY not set - AI metadata features will be disabled
```

**To fix:**
```bash
# Add to .env
OPENAI_API_KEY=sk-...

# Restart services
docker compose restart api admin
```

### 3. Backend AI Endpoint ❌
**File:** Needs `src/routes/ai.ts` or similar

**Should implement:**
```typescript
POST /v1/ai/command
{
  "query": "show me recent errors",
  "context": { "user_id": "...", "page": "/monitoring" }
}

Response:
{
  "understanding": "User wants to see error logs",
  "commands": [
    {
      "id": "nav-errors",
      "intent": "navigation",
      "action": "/health/monitoring",
      "description": "Go to monitoring page"
    }
  ]
}
```

---

## Quick Diagnostic Checklist

Run these to verify features are loaded:

### 1. Check if AI button renders:
```bash
curl -s http://localhost:3300 | grep -i "assistant\|palette" || echo "Not found in HTML"
```

### 2. Check browser console:
```
F12 → Console tab
Look for errors related to:
- AICommandPalette
- AIAssistantButton
- React hydration
```

### 3. Check Network tab:
```
F12 → Network tab
Reload page
Look for:
- _next/static/chunks/*.js loading successfully
- No 404s for component bundles
```

### 4. Test keyboard shortcut:
```
Open http://localhost:3300
Press Cmd+Shift+K
Should see modal overlay appear
```

---

## Summary

**The AI Command Palette and all features ARE in the code!**

✅ **Implemented:**
- AI Command Palette component (189 lines)
- AI Assistant button (46 lines)
- Global search
- Collaboration features
- All 24 admin pages
- Keyboard shortcuts

🟡 **Not Connected:**
- Real AI backend (using mock responses)
- OpenAI API integration
- Backend `/ai/command` endpoint

❌ **Not Implemented:**
- Nothing is missing from the frontend
- All UI features exist

**To access AI features:**
1. Open http://localhost:3300
2. Press `Cmd+Shift+K` or click 🤖 button
3. Type a natural language command
4. See mock response

**To connect real AI:**
1. Add `OPENAI_API_KEY` to .env
2. Implement `src/routes/ai.ts` backend
3. Replace `simulateAIProcessing()` with API call

---

**The features are there! Try pressing Cmd+Shift+K right now.** 🎉

