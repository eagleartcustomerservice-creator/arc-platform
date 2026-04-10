# Routine Tab — Design Spec

## Overview

A Routine tab inside the Cortex Personal Canvas modal. Displays a unified daily timeline that merges schedule blocks and habit items in chronological order. A "NOW" marker divides the day at the current time. Habits are toggleable; streaks are tracked. Local storage first.

---

## Layout

**Timeline view:** A single scrollable column for the selected day. Each item has:
- A left-side time label (e.g. `6:00`)
- A thin vertical accent line (colored for habits, neutral for schedule blocks)
- A row card

**Schedule block row:** Blue left-border card. Shows title and duration. No checkbox.

**Habit row (done):** Colored card with filled checkbox, title, `Habit · N min · ✓ done`, streak flame badge `🔥 N`.

**Habit row (not done — past):** Neutral card, empty checkbox, title, `not done` sub-line.

**Habit row (upcoming):** Same as not-done but dimmed (opacity 0.6).

**NOW marker:** A gold horizontal rule with a dot at the left edge and the label `NOW` in the time column. Appears between the last past item and the first upcoming item.

**Day navigation:** `‹ prev` and `next ›` buttons + the current day label at the top.

**Summary bar:** Below the day nav. Shows `Habits N/M` and `Schedule N blocks`.

**Add button:** A dashed `+ Add block or habit` row at the bottom of the timeline.

**Add form (inline):** Appears above the add button. Toggle: `Schedule block` | `Habit`. Fields: title, time, duration (for schedule blocks only; habits have a fixed time + duration). Save / Cancel.

**Habit detail:** Clicking a habit row expands a detail section showing a 14-dot history strip (last 14 days; filled = done, empty = missed, current day = gold border) and the streak count.

---

## Data Models

```ts
interface ScheduleBlock {
  id: string;
  title: string;
  date: string;         // "YYYY-MM-DD" — blocks are per-day
  time: string;         // "HH:MM" 24h
  duration_min: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

interface Habit {
  id: string;
  title: string;
  time: string;         // scheduled time "HH:MM"
  duration_min: number;
  color: 'green' | 'purple' | 'blue' | 'gold' | 'orange';
}

interface HabitCompletion {
  habit_id: string;
  date: string;         // "YYYY-MM-DD"
  done: boolean;
}
```

```ts
interface DayPayload {
  blocks: ScheduleBlock[];
  habits: Habit[];
  completions: HabitCompletion[];
}
```

Schedule blocks are per-day (the `date` field is on the block itself). Habits are definitions that repeat every day — no `date` on the `Habit` record. Completions are separate records keyed by `habit_id + date`.

**Backend storage files:**
- `system/personal/data/routine_blocks.json` → `{"blocks": [ScheduleBlock & {date}]}`
- `system/personal/data/routine_habits.json` → `{"habits": [Habit]}`
- `system/personal/data/routine_completions.json` → `{"completions": [HabitCompletion]}`

---

## Backend

**Storage:** `system/personal/routine_store.py`

Three stores: `BlockStore`, `HabitStore`, `CompletionStore` — each reads/writes its own JSON file atomically. `CompletionStore.toggle(habit_id, date)` flips the done state (insert if missing, flip if present).

**Routes** (added to `system/api/routes_personal.py`):

| Method | Path | Description |
|--------|------|-------------|
| GET | `/routine/day` | `?date=YYYY-MM-DD` → `{blocks: [...], habits: [...], completions: [...]}` |
| POST | `/routine/blocks` | Create schedule block, return with ID |
| PUT | `/routine/blocks/{id}` | Update block |
| DELETE | `/routine/blocks/{id}` | Delete block |
| POST | `/routine/habits` | Create habit definition, return with ID |
| PUT | `/routine/habits/{id}` | Update habit |
| DELETE | `/routine/habits/{id}` | Delete habit |
| POST | `/routine/habits/{id}/toggle` | Toggle completion for `?date=YYYY-MM-DD`, return `{done: bool}` |

`GET /routine/day` is the primary read — returns everything needed to render the timeline for a single day.

---

## Next.js Proxy Extension

Same as Calendar: `PUT` and `DELETE` exports added to `web/cortex/app/api/personal/[...path]/route.ts`. (Shared with Calendar task — only needs to be done once.)

---

## Frontend

**`web/cortex/lib/personalAI/routineClient.ts`**

```ts
getDay(date: string): Promise<DayPayload>           // {blocks, habits, completions}
createBlock(data: Omit<ScheduleBlock,'id'>): Promise<ScheduleBlock>
updateBlock(id: string, data: Partial<ScheduleBlock>): Promise<ScheduleBlock>
deleteBlock(id: string): Promise<void>
createHabit(data: Omit<Habit,'id'>): Promise<Habit>
updateHabit(id: string, data: Partial<Habit>): Promise<Habit>
deleteHabit(id: string): Promise<void>
toggleHabit(id: string, date: string): Promise<{done: boolean}>
```

**`web/cortex/lib/personalAI/useRoutine.ts`**

State: `day: DayPayload | null`, `loading`, `error`, `selectedDate: string` (ISO, defaults to today). Exposes:
- `setDate(date: string)` — changes selected date and reloads
- `addBlock`, `removeBlock`, `addHabit`, `removeHabit`
- `toggleCompletion(habitId)` — calls toggle endpoint for `selectedDate`, updates completions in local state
- `timelineItems` — computed: merges blocks + habits for `selectedDate`, sorted by time, annotated with `status: 'done' | 'missed' | 'upcoming'` based on current time vs `time` field and completion record. Injects `{type:'now'}` sentinel between past and upcoming items.

**`web/cortex/components/RoutineContent.tsx`**

Renders the daily timeline using `useRoutine`. Maps `timelineItems` to row components:

- `<BlockRow>` — title, duration, left-border accent (blue default)
- `<HabitRow>` — checkbox (calls `toggleCompletion`), title, status sub-line, streak flame badge, expandable 14-day history strip
- `<NowMarker>` — gold rule with `NOW` label in time column
- `<AddForm>` — inline toggle Schedule/Habit, title + time + duration fields

State: `addingOpen: boolean`, `expandedHabitId: string | null`.

Streak is computed client-side from `completions`: count consecutive done days backwards from yesterday (today doesn't count until toggled).

14-day history: generate last 14 ISO dates, look up each in completions, render filled or empty dots.

---

## Wire-up

In `PersonalCanvasModal.tsx`, replace the Routine `StubTab` with `<RoutineContent />`:

```tsx
{activeTab === 'routine' && <RoutineContent />}
```

---

## Testing

**Backend (`system/tests/test_routine.py`):**
- `BlockStore`: CRUD; persistence across instances
- `HabitStore`: CRUD; persistence
- `CompletionStore`: toggle insert (false→true); toggle flip (true→false); multi-habit isolation
- Route: `GET /routine/day` returns merged payload; `POST /routine/blocks`; `POST /routine/habits/{id}/toggle` flips done and returns `{done: bool}`; 404 on missing IDs

**Frontend (`web/cortex/tests/personalAI/routineClient.test.ts`):**
- Mock fetch; assert URLs, methods, bodies for each function

**Frontend component (`web/cortex/tests/personalAI/RoutineContent.test.tsx`):**
- Renders timeline with mocked `useRoutine` data including NOW marker in correct position
- Clicking habit checkbox calls `toggleCompletion`
- `+ Add` opens form; schedule block type submit calls `addBlock`

---

## Out of Scope

- Recurring schedule blocks (blocks are per-day in this phase)
- GCal sync for schedule blocks
- Habit frequency settings (daily only)
- Reminder notifications
- Week/month habit overview
