---
chapter: 21
title: "Cortex AI Shell"
part: "5 — Cortex"
cluster: "Cortex"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 21 — Cortex AI Shell

**Part:** 5 — Cortex | **Cluster:** Cortex | **Last updated:** 2026-04-05

---

## 1. Overview

The Cortex AI Shell is the primary daily interface for operators. It runs at port 3960 and combines three things in a single full-screen experience: an animated visualization of the platform's state, a conversation interface powered by the backend LLM, and the Constellation — the interactive node map of the ARC platform (16 portal nodes, 30 module neurons, 16 subsystem neurons; see Chapter 22 for the full Constellation reference).

Operators start their shift here, ask Cortex what needs attention, and navigate to other portals by clicking nodes in the Constellation. The shell stays open in the background while operators work in other portals; the connection status indicator in the topbar confirms that the backend SSE stream is alive.

The AI is not purely decorative. It can report system state, summarize queue lengths, surface flagged items from any part of the platform, and — when the agent mode is set to `execute` — take actions on the platform's behalf in response to operator intent.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Operator** | Full — all features | Primary audience; opens Cortex as the first portal each shift |
| **Administrator** | Full — all features | Also uses Cortex Dashboard (3950) for AI observability detail |
| **Platform Admin** | Full | Manages agent mode settings |

**Required capabilities:**

| Capability | Used For |
|-----------|---------|
| `cap:cortex.shell.access` | Access the Cortex portal at all |
| `cap:ops.admin_api.read` | View agent mode, catalog, and run history |
| `cap:ops.admin_api.write` | Change agent mode, create runs, execute actions |

The AI chat endpoints (`/ai/chat`, `/ai/chat/stream`) require a valid JWT but no specific capability beyond authentication. Any authenticated user who can reach the portal can use the chat. The agent action endpoints — which allow Cortex to act on the platform — require `cap:ops.admin_api.write`.

---

## 3. Architecture

```
Browser (port 3960)
  CortexAIShell        — layout shell: topbar auth, clock, calendar popup, SSE status
    ChatView           — main viewport
      CortexBrainViz   — full-bleed canvas layer: matrix rain + neural particles + InteractiveBrain
        InteractiveBrain — 3D brain mesh + Saturn ring + Constellation node graph
      SessionSidebar   — past conversations list (left edge)
      Chat panel       — bottom-right floating panel (380px, height drag-resizable 20–90%)
        useCortexChat  — SSE streaming, session management, history loading
      MusicPlayerPopup — portal-rendered popup, activated from Constellation
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `POST /ai/chat` | Non-streaming LLM response (fallback when SSE unavailable) |
| `POST /ai/chat/stream` | SSE streaming LLM response — primary path |
| `GET /ai/chat/conversations` | List past sessions |
| `GET /ai/chat/conversations/:id` | Load session history |
| `DELETE /ai/chat/conversations/:id` | Delete session |
| `GET /ops/agent/mode` | Get current agent operating mode |
| `POST /ops/agent/mode` | Set agent mode |
| `GET /ops/agent/catalog` | List available AI actions |
| `GET /ops/agent/runs` | List recent agent runs |
| `POST /ops/agent/runs` | Create a new agent run |
| `POST /ops/agent/runs/:id/actions` | Execute an action within a run |
| `GET /v1/hub/modules/stats` | Per-module request / error / latency stats |
| `GET /music/*` | Music player — proxied through Next.js API route to the backend |

**SSE event stream:** `useEventStream` (`@arc/shared/hooks/useEventStream`) opens a persistent SSE connection to the backend. The connection status indicator in the topbar reflects this stream's state. `CortexBrainViz` receives the event stream and uses it to modulate the matrix rain intensity.

**Portal health polling:** `usePortalHealth` fires a `no-cors` fetch against every portal's root URL every 30 seconds (first check 2 s after mount). Results are stored in a ref and passed to `InteractiveBrain` to render per-node status colors in the Constellation.

**Module stats polling:** `useModuleStatsCortex` calls `/v1/hub/modules/stats` every 30 seconds and stores the response in a ref. The Constellation uses these stats to display per-node request counts and error rates on hover.

---

## 4. Interface Walkthrough

### Topbar

The topbar is a 48px strip at the top of the viewport (`z-[30]`). It contains, from left to right:

- **ARC CORTEX** wordmark (gold, display font) with **CONSTELLATION** badge (cyan pill)
- **Digital clock** (center) — 12-hour format with month/day/year and AM/PM, monospace, updates every second. Click it to open the calendar popup.
- **Calendar popup** — a 224px dropdown below the clock. Navigate months with ‹ / ›. Today's date is highlighted in cyan. Click outside to close.
- **Connection status** (right) — a 2×2 dot: emerald if the SSE stream is connected, gray if not. Label reads "Connected" or "Offline".
- **User display name** — the authenticated actor's `full_name` or `actor_person_id` if no name is set.
- **Sign Out** — calls `logout()` and redirects to `/login`.

### Background canvas layer

The full-screen background (`z-0`) is `CortexBrainViz`, which renders four visual layers stacked on top of each other:

1. **Matrix rain canvas** — 3D-perspective falling columns of Latin letters, Japanese katakana, and math symbols in cyan. Columns have per-column `z` depth values (0.05–1.0) that control font size, speed, opacity, and horizontal convergence toward the center. When the AI is streaming (`active=true`), column speed and brightness increase. Some columns are designated "thought columns" — they render fragments of actual text from the `useThoughtPool` hook, displayed in a lighter cyan.

2. **Neural particles canvas** — Small points of light that drift and collide. Intensity is modulated by a `Float32Array` of per-region values.

3. **3D brain mesh + Saturn ring** — `InteractiveBrain` renders a WebGL brain mesh with a breathing animation. Orbiting it is a rotating Saturn ring built from color-wheel arc segments with wave-modulated band widths.

4. **Constellation overlay** (portal nodes) — Rendered on a separate `<canvas>` element passed in via `portalCanvasRef` so that portal labels and click targets are always rendered above the brain and ring without being occluded.

### Constellation

The Constellation is the interactive portal map. Nodes orbit the brain in one of five color-coded clusters. Each cluster contains portal nodes (navigable — click to open in a new tab) and subsystem neurons (non-navigable — indicate system component health).

| Cluster | Color | Portal Nodes | Subsystem Neurons |
|---------|-------|-------------|-------------------|
| Community | Amber | Marketplace, Creator Portal, ARC Community | — |
| Production | Orange | Eagle Portal, Eagle Customer, Eagle Merch, Eagle Public | EFOS (RIP engine) |
| Creative | Cyan | Chroma, Chroma Portal, Chroma Artist Portal | Color Engine |
| Governance | Emerald | Trust Center (Public Portal), Licensing Portal, Developer Portal, ARC Exchange, Gallery Exchange | — |
| Cortex | Violet | Cortex, Cortex Dashboard, Cortex Lab, Arc Hub | — |

Portal nodes navigate to their portal URL when clicked. Subsystem neurons are visual indicators only. Module neurons (30 total, not shown in this table) represent backend services within each cluster. See Chapter 22 — Constellation for the complete node reference.

**Node interactions:**
- **Hover** — shows the portal name and a stats tooltip (requests, errors, latency from `useModuleStatsCortex`). Node color shifts to full brightness.
- **Click** — opens the portal in a new browser tab by navigating to `http://localhost:{port}`.
- **Drag** — detaches the node as a floating preview sub-window. Up to 4 preview windows can be open simultaneously; each is z-stacked in open order and can be moved around the canvas. A `pointercancel` cleanup prevents stuck drag states on browser focus loss.

### Chat panel

The chat panel is a floating panel anchored to the bottom-right corner of the viewport. It is 380px wide and starts at 40% of the viewport height. Its behavior:

- **Hidden by default.** Becomes visible when the first message is sent or when the AI begins streaming.
- **Auto-hides** after 30 seconds of no activity (no streaming, no new messages).
- **Double-clicking the background canvas** toggles visibility.
- **Reopen tab** — when the panel is hidden, a small chat icon button is visible at the bottom-right corner. Clicking it reopens the panel and resets the 30-second idle timer.

The panel header shows "Chat with Cortex" and can be dragged vertically to resize the panel between 20% and 90% of the viewport height. Pointer capture on the header ensures the drag works even if the pointer leaves the header element.

The messages area scrolls to the bottom whenever a new message arrives or the stream updates. A streaming in-progress state renders an animated three-dot bounce indicator, then replaces it with the live streaming text with a blinking cursor once text begins arriving.

### Session sidebar

The session sidebar lists past chat sessions along the left edge of the viewport. Each entry shows a preview of the last message and a relative timestamp. Sessions can be selected (loads history into the chat panel), started fresh (New Chat button), or deleted via a per-row delete button.

### Music player

A trigger in the Constellation opens the `MusicPlayerPopup`. The popup is rendered via `createPortal` directly into `document.body` at `z-[70]` so it floats above all other content. It positions itself above the trigger anchor point and is constrained to stay within the viewport.

The popup controls: now-playing track name and artist, a progress bar, transport controls (previous / play-pause / next), shuffle toggle, volume slider, and a collapsible queue drawer. All controls call the Next.js proxy API route at `/api/music`, which forwards to the backend's `/music/*` routes. State is polled every 10 seconds.

---

## 5. Key Workflows

### Workflow 1 — Operator Daily Start

1. Open `http://localhost:3960` (or the production Cortex URL).
2. Log in with operator credentials. The portal redirects to the main `ChatView` after auth.
3. Observe the topbar: verify the connection status shows "Connected" (emerald dot). If it shows "Offline", the backend is not running — see Troubleshooting.
4. Watch the Constellation for a few seconds. Nodes that are glowing brightly are online portals; dimmed nodes indicate the portal did not respond to the health check.
5. Double-click the background canvas or click the chat icon to open the chat panel.
6. Send: `What needs attention today?` — Cortex will summarize pending print jobs, flagged assets, agent alerts, and any system warnings.
7. Navigate to any portal by clicking its Constellation node.

### Workflow 2 — Starting a New Chat Session

1. Open the chat panel (double-click canvas or click the bottom-right chat icon).
2. Click **New Chat** in the session sidebar.
3. Type a message in the input bar and press Enter or click Send.
4. The panel expands and the streaming response appears with a blinking cursor. The matrix rain brightens while the AI is generating.
5. After the response, the session is added to the sidebar automatically.

### Workflow 3 — Loading a Past Session

1. In the session sidebar (left edge of the viewport), click any listed session.
2. The full message history for that session loads into the chat panel.
3. Continue the conversation — new messages are appended to the existing session.

### Workflow 4 — Checking and Setting Agent Mode

1. Send: `What is your current operating mode?` — Cortex will report whether it is in `listen`, `draft`, or `execute` mode.
2. To change the mode, `POST /ops/agent/mode` with `{ "mode": "listen" | "draft" | "execute" }`. Optionally include `"execute_for_minutes": N` to automatically revert to `listen` after N minutes.
3. **listen** — Cortex observes system events but takes no actions.
4. **draft** — Cortex prepares action plans and shows them for operator review but does not execute.
5. **execute** — Cortex can act autonomously within its defined risk tiers. High-risk and critical actions always require explicit operator confirmation regardless of mode.

### Workflow 5 — Using the Music Player

1. Click the music trigger in the Constellation to open the `MusicPlayerPopup` above the trigger point.
2. Use the transport controls (play/pause, previous, next), shuffle toggle, and volume slider.
3. Click the **Queue** icon to see upcoming tracks. The queue drawer expands to show all tracks when there are more than 4.
4. Click outside the popup to close it.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/cortex/.env.local` | `http://localhost:3000` | Backend API base URL |
| Portal port | `web/cortex/package.json` `dev` script | `3960` | Cortex portal port |
| `OPENAI_API_KEY` | Backend `.env` | — | Required for AI chat; without it, `/ai/chat` returns 500 |
| Agent mode | Runtime — `POST /ops/agent/mode` | `listen` | Operating mode: `listen` / `draft` / `execute` |
| `execute_for_minutes` | `POST /ops/agent/mode` body | — | Optional: automatically revert to `listen` after N minutes in `execute` mode |
| Health poll interval | `usePortalHealth` hook (hardcoded) | 30 s (initial: 2 s) | How often portal health is re-checked |
| Module stats interval | `useModuleStatsCortex` hook (hardcoded) | 30 s | How often `/v1/hub/modules/stats` is polled |
| Music poll interval | `MusicPlayerPopup` (hardcoded) | 10 s | How often now-playing state is refreshed |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| "Offline" in topbar | SSE connection to backend is not established | Confirm backend is running: `curl http://localhost:3000/health`. Start with `npm run dev:api`. |
| Chat sends but no response appears | `OPENAI_API_KEY` not set or invalid | Check server logs for `aiChatService` errors. Set the key and restart the backend. |
| `401 Unauthorized` on chat send | JWT expired or not present | Re-login. The portal redirects to `/login` on auth failure. |
| `403 Forbidden` on agent mode change | Actor lacks `cap:ops.admin_api.write` | Grant the capability via Admin Console → Roles. |
| All Constellation nodes dimmed | Portal health checks failing for all portals | Confirm portals are running (`npm run dev:all`). In production, check that portal pods are healthy in K8s. |
| Music popup shows "No track playing" | Music application not running or `/music/*` routes unreachable | Verify the music service is running and the routes are registered in `src/server.ts`. |
| Drag preview window gets stuck | `pointercancel` event not firing | Use desktop Chrome/Safari. Mobile drag is not a supported workflow. |
| Session history not loading | `GET /ai/chat/conversations/:id` returns 404 | Session may have been deleted. Start a new chat. |
| Stream stops mid-response | SSE connection dropped | Hook falls back to non-streaming `POST /ai/chat`. Full response arrives without stream display. Check backend logs for disconnection reason. |

---

## 8. Troubleshooting

**Problem:** Cortex shows "Offline" immediately after login
**Check:** `curl http://localhost:3000/health` — does it return `{"ok":true}`?
**Fix:** The backend is not running. Start it with `npm run dev:api`. If it crashes on start, check for a missing `JWT_SECRET` or `OPENAI_API_KEY` in `.env`.

---

**Problem:** Typing a message and pressing Send does nothing, or loading dots appear but no text comes back
**Check:** Open browser devtools → Network. Look for the `/ai/chat/stream` request. Is it returning 200 with `Content-Type: text/event-stream`, or an error code?
**Fix:** If 500, `OPENAI_API_KEY` is missing or invalid — check server logs. If 401, the JWT expired — sign out and back in.

---

**Problem:** The calendar popup does not open when clicking the clock
**Check:** Is there a JavaScript error in the browser console?
**Fix:** Clear the Next.js build cache (`rm -rf web/cortex/.next`) and restart the dev server.

---

**Problem:** Double-clicking the background opens the chat panel but it immediately hides again
**Check:** Are there no messages in the session? The auto-hide timer starts immediately when the panel is shown.
**Fix:** The panel auto-hides after 30 seconds with no activity. Send a message to keep it open, or click the bottom-right chat icon to toggle it back.

---

**Problem:** Music popup appears but controls don't respond
**Check:** `curl http://localhost:3000/music/now-playing` — does it return data?
**Fix:** If 404, the music service routes are not registered — check that `musicControl.ts` is imported in `src/server.ts`. If the route returns data but the popup doesn't update, check browser devtools → Network for the `/api/music` Next.js proxy calls.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Cortex AI Shell** | The primary operator portal (port 3960). Combines the Constellation visualization, AI chat, and agent control. |
| **Constellation** | The interactive node map in the Cortex shell: 16 navigable portal nodes, 30 module neurons, and 16 subsystem neurons across five color-coded clusters (Community, Production, Creative, Governance, Cortex). See Chapter 22 for the full reference. |
| **Agent mode** | The operating mode of the Cortex AI runtime. `listen` — observe only. `draft` — plan but don't act. `execute` — act autonomously within defined risk limits. |
| **Agent run** | A single interaction record created when Cortex parses operator intent and prepares or executes a plan. Runs are visible in Cortex Dashboard. |
| **Action** | A discrete step within an agent run. Actions have a `risk_tier` (`low`, `medium`, `high`, `critical`). High/critical actions require explicit operator confirmation. |
| **useCortexChat** | The React hook (`web/cortex/hooks/useCortexChat.ts`) that manages LLM chat state, SSE streaming, session loading, and session deletion. |
| **SSE (Server-Sent Events)** | The streaming protocol used by `/ai/chat/stream`. The backend pushes `data: { text: "..." }` chunks; the hook accumulates them into the displayed response. |
| **Matrix rain** | The animated canvas background in `CortexBrainViz`. Falling columns of characters rendered with per-column 3D depth, speed, and brightness. |
| **Thought column** | A matrix rain column designated by the `useThoughtPool` hook. Renders characters from meaningful text fragments rather than random glyphs. |
| **CortexBrainViz** | The full-screen canvas component rendering the matrix rain, neural particles, 3D brain mesh, Saturn ring, and Constellation. |
| **MusicPlayerPopup** | A `createPortal`-rendered popup that controls the system music player via the backend `/music/*` routes. |
| **Portal health** | Binary online/offline status of each ARC portal, checked every 30 seconds by `usePortalHealth` via `no-cors` fetch. Used to shade Constellation nodes. |
| **Session sidebar** | The left-edge panel listing past AI chat sessions with previews. Allows loading, continuing, or deleting sessions. |
