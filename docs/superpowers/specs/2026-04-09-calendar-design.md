# Calendar Tab — Design Spec

## Overview

A Calendar tab inside the Cortex Personal Canvas modal. Displays events in a week view (default) with a day view on click. Local storage first; GCal sync is out of scope.

---

## Layout

**Week view (default):** 7 card columns (Mon–Sun). Each column shows a date header (today highlighted gold) and stacked event cards with a time prefix. A `+ Add` button sits at the bottom of each column.

**Day view:** Clicking any day column switches to day view — single day with time-prefixed, left-border event rows. Day navigation arrows (`‹ prev · next ›`) at the top. A `+ Add event` button at the bottom.

**View toggle:** Pill buttons in the top-right corner (`Week` / `Day`) with the active one gold-highlighted.

**Add event form:** An inline form that appears in-column (week view) or below the list (day view). Fields: title (text input), time (text, e.g. `9:30`), duration (text, e.g. `60 min`), color (5-dot picker: blue, gold, green, purple, orange). Save / Cancel.

---

## Event Data Model

```ts
interface CalendarEvent {
  id: string;           // uuid
  title: string;
  date: string;         // ISO date "YYYY-MM-DD"
  time: string;         // "HH:MM" 24h
  duration_min: number; // minutes
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}
```

---

## Backend

**Storage:** `system/personal/calendar_store.py` — reads/writes a JSON file at `system/personal/data/calendar.json`. File is `{"events": [...]}`. Uses `uuid` for IDs, writes atomically (write temp → rename).

**Routes** (added to `system/api/routes_personal.py`):

| Method | Path | Description |
|--------|------|-------------|
| GET | `/calendar/events` | Return all events (optionally `?start=YYYY-MM-DD&end=YYYY-MM-DD`) |
| POST | `/calendar/events` | Create event, return created event with ID |
| PUT | `/calendar/events/{id}` | Update event fields |
| DELETE | `/calendar/events/{id}` | Delete event, return `{"deleted": id}` |

**Request/response models** are Pydantic. PUT accepts a partial body (only provided fields are updated).

---

## Next.js Proxy Extension

`web/cortex/app/api/personal/[...path]/route.ts` currently only exports `GET` and `POST`. Add `PUT` and `DELETE` exports that forward to the FastAPI sidecar the same way GET/POST do:

```ts
export async function PUT(req: NextRequest, ctx: { params: { path: string[] } }) { ... }
export async function DELETE(req: NextRequest, ctx: { params: { path: string[] } }) { ... }
```

---

## Frontend

**`web/cortex/lib/personalAI/calendarClient.ts`**

Typed fetch wrapper — mirrors the backend routes:

```ts
getEvents(start?: string, end?: string): Promise<CalendarEvent[]>
createEvent(data: Omit<CalendarEvent, 'id'>): Promise<CalendarEvent>
updateEvent(id: string, data: Partial<Omit<CalendarEvent, 'id'>>): Promise<CalendarEvent>
deleteEvent(id: string): Promise<void>
```

All calls go to `/api/personal/calendar/events[/{id}]`.

**`web/cortex/lib/personalAI/useCalendar.ts`**

React hook. State: `events: CalendarEvent[]`, `loading: boolean`, `error: string | null`. Loads all events on mount. Exposes: `addEvent`, `editEvent`, `removeEvent` — each calls the client and updates local state optimistically. Provides a `weekEvents(startDate: Date)` selector that filters to the 7-day window.

**`web/cortex/components/CalendarContent.tsx`**

Main component. State: `view: 'week' | 'day'`, `weekStart: Date` (Monday of current week), `selectedDay: Date`, `addingForDay: string | null` (ISO date of open add form).

- Week view: `display:grid; grid-template-columns: repeat(7,1fr)`. Each column renders `EventCard` items and an `AddEventForm` when `addingForDay === day`.
- Day view: renders events for `selectedDay` as left-border rows sorted by time. Clicking a week column sets `view = 'day'` and `selectedDay`.
- `EventCard`: shows `{time} · {title}` headline + duration sub-line. Color maps to a Tailwind class pair (background + border). No edit UI in this phase — delete only (×  button on hover).
- `AddEventForm`: controlled form, calls `addEvent` on save, clears `addingForDay` on save/cancel.

---

## Wire-up

In `PersonalCanvasModal.tsx`, replace the Calendar `StubTab` with `<CalendarContent />`:

```tsx
{activeTab === 'calendar' && <CalendarContent />}
```

---

## Testing

**Backend (`system/tests/test_calendar.py`):**
- `CalendarStore`: create, read, update, delete; data persists to JSON file; update of nonexistent ID raises `KeyError`; delete of nonexistent raises `KeyError`
- Route tests via `TestClient`: POST creates and returns event with ID; GET returns list; PUT updates; DELETE returns `{"deleted": id}`; 404 on missing ID

**Frontend (`web/cortex/tests/personalAI/calendarClient.test.ts`):**
- Mock `fetch`. Assert correct URL, method, body for each client function.

**Frontend component (`web/cortex/tests/personalAI/CalendarContent.test.tsx`):**
- Renders week view with mocked `useCalendar` hook data
- Clicking a day column sets day view and shows correct events
- Clicking `+ Add` opens form; submit calls `addEvent`

---

## Out of Scope

- Google Calendar sync
- Event editing (only add + delete in this phase)
- Recurring events
- Time-grid layout (chosen layout is card columns, not time grid)
- Drag-to-reschedule
