# Contacts Tab Design

**Date:** 2026-04-11
**Status:** Approved

---

## Goal

Add a Contacts tab to the Personal Canvas modal. Users can manage contacts locally and import from Google Contacts via a one-way, merge-reviewed sync. No data is overwritten or deleted without user confirmation.

---

## Architecture

Same pattern as Finance and Calendar: `ContactStore` (JSON-backed) + FastAPI router + TypeScript client + React hook. Two additions: `GoogleContactsClient` handles OAuth token storage and Google People API calls; a sync preview/apply flow shows a categorized diff before any changes are committed.

---

## Data Model

### File: `system/personal/data/contacts.json`

```json
{
  "contacts": [
    {
      "id": "uuid-hex",
      "source": "local",
      "google_resource_name": null,
      "name": "Jane Doe",
      "emails": [{"value": "jane@acme.com", "type": "work"}],
      "phones": [{"value": "+1-555-0100", "type": "mobile"}],
      "company": "Acme Corp",
      "address": "123 Main St, Springfield",
      "birthday": "1990-04-15",
      "tags": ["work", "design"],
      "notes": "Met at conference 2024",
      "created_at": "2026-04-11T09:00:00",
      "updated_at": "2026-04-11T09:00:00"
    }
  ],
  "last_sync": null
}
```

**`source` values:**
- `"local"` — created manually in the app
- `"google"` — imported from Google, not locally modified
- `"merged"` — was a duplicate, merged from both sources

**`google_resource_name`** — stable Google People API ID (e.g. `"people/c1234567890"`). Used as the primary dedup key on import. `null` for local-only contacts.

### File: `system/personal/data/contacts_auth.json` (gitignored)

Stores the OAuth access + refresh token. Never committed.

### Google OAuth Setup (one-time, user-provided)

The user must supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as environment variables (e.g. via `.env` file loaded by the sidecar). These come from a Google Cloud project with the People API enabled and an OAuth 2.0 Desktop App credential. Redirect URI registered with Google: `http://localhost:8080/personal/contacts/auth/callback`.

---

## Backend

### File: `system/personal/contacts_store.py`

`ContactStore` class. Constructor: `data_dir: str`. Stores to `{data_dir}/contacts.json`. Atomic tmp-then-replace writes, consistent with `FinanceStore` and `AIStore`.

**Methods:**

```python
_load() -> dict                          # returns {"contacts": [], "last_sync": null}
_save(data: dict) -> None                # atomic write

list_contacts(query: str = None, tag: str = None) -> list[dict]
# query matches name, email, company (case-insensitive substring)
# tag filters by tags list

get_contact(id: str) -> dict             # raises KeyError if not found
create_contact(**kwargs) -> dict         # assigns id, created_at, updated_at, source="local"
update_contact(id: str, **kwargs) -> dict  # merges kwargs, updates updated_at
delete_contact(id: str) -> None          # raises KeyError if not found

find_duplicate(google_resource_name: str, emails: list[str]) -> dict | None
# emails is a flat list of email value strings (e.g. ["jane@acme.com", "jane@personal.com"])
# Returns existing contact if:
#   1. google_resource_name matches an existing contact's google_resource_name, OR
#   2. any email in emails matches any email.value in an existing contact
# Returns None if no match

set_last_sync(ts: str) -> None
get_last_sync() -> str | None
```

### File: `system/personal/google_contacts_client.py`

`GoogleContactsClient` class. Constructor: `data_dir: str` (for token storage), `client_id: str`, `client_secret: str`.

**Methods:**

```python
get_auth_url() -> str
# Returns Google OAuth 2.0 authorization URL with scope:
# https://www.googleapis.com/auth/contacts.readonly
# redirect_uri: http://localhost:8080/personal/contacts/auth/callback

exchange_code(code: str) -> None
# POST to Google token endpoint, store access_token + refresh_token to contacts_auth.json

is_authenticated() -> bool
# Returns True if contacts_auth.json exists with a valid token

_get_token() -> str
# Returns access_token, refreshing via refresh_token if expired

fetch_all() -> list[dict]
# GET https://people.googleapis.com/v1/people/me/connections
#   ?personFields=names,emailAddresses,phoneNumbers,organizations,addresses,birthdays,biographies
# Returns normalized list of contact dicts matching contacts.json schema
# Sets source="google", google_resource_name from resourceName field
```

### File: `system/sidecar/contacts_endpoint.py`

FastAPI router, `prefix="/personal/contacts"`, `tags=["contacts"]`.

**Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/personal/contacts` | List contacts (`?query=&tag=`) |
| POST | `/personal/contacts` | Create contact |
| GET | `/personal/contacts/{id}` | Get single contact |
| PUT | `/personal/contacts/{id}` | Update contact |
| DELETE | `/personal/contacts/{id}` | Delete contact |
| GET | `/personal/contacts/auth/url` | Returns `{ url: str }` |
| GET | `/personal/contacts/auth/callback` | OAuth callback — exchanges code, stores token, returns HTML success page |
| GET | `/personal/contacts/auth/status` | Returns `{ authenticated: bool, last_sync: str \| null }` |
| GET | `/personal/contacts/sync/preview` | Returns diff (see below) |
| POST | `/personal/contacts/sync/apply` | Applies selected changes (see below) |

**`GET /personal/contacts/sync/preview` — response:**
```json
{
  "new": [{ ...contact_fields, "google_resource_name": "..." }],
  "updated": [{
    "local": { ...existing_contact },
    "google": { ...google_contact },
    "diff": { "phones": {"local": [], "google": [{"value": "+1 555-9020"}]} }
  }],
  "duplicates": [{
    "local": { ...existing_contact },
    "google": { ...google_contact },
    "match_reason": "email"
  }],
  "unchanged_count": 12
}
```

Preview logic:
1. Call `GoogleContactsClient.fetch_all()`
2. For each Google contact, call `ContactStore.find_duplicate(resource_name, emails)`
3. If no match → `new`
4. If match by `resource_name` → compare fields → `updated` (if any field differs) or `unchanged`
5. If match by email only (resource_name not stored) → `duplicate`

**`POST /personal/contacts/sync/apply` — request:**
```json
{
  "import_new": true,
  "apply_updates": true,
  "merge_ids": [["local_contact_id", "google_resource_name"]]
}
```

Apply logic:
- `import_new: true` → create all contacts from `new` list with `source="google"`
- `apply_updates: true` → update matched contacts with Google field values, set `source="merged"`
- `merge_ids` → for each pair: update local contact with Google fields, set `google_resource_name`, set `source="merged"`
- Update `last_sync` timestamp
- Returns `{ imported: int, updated: int, merged: int }`

**`GoogleContactsClient` instantiation in endpoint:**
```python
def _google_client():
    client_id = os.environ.get("GOOGLE_CLIENT_ID", "")
    client_secret = os.environ.get("GOOGLE_CLIENT_SECRET", "")
    return GoogleContactsClient(data_dir=_data_dir(), client_id=client_id, client_secret=client_secret)
```

If `GOOGLE_CLIENT_ID` is not set, `GET /contacts/auth/url` returns HTTP 503 with detail `"Google credentials not configured"`.

### File: `system/sidecar/server.py` (modification)

```python
from sidecar.contacts_endpoint import router as contacts_router
app.include_router(contacts_router)
```

---

## Frontend

### File: `web/cortex/lib/personalAI/contactsClient.ts`

`const BASE = '/api/personal/contacts'`

Exports typed fetch wrappers for all 10 endpoints. Key types:

```ts
export interface ContactEmail { value: string; type: string; }
export interface ContactPhone { value: string; type: string; }

export interface Contact {
  id: string;
  source: 'local' | 'google' | 'merged';
  google_resource_name: string | null;
  name: string;
  emails: ContactEmail[];
  phones: ContactPhone[];
  company: string;
  address: string;
  birthday: string | null;
  tags: string[];
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SyncPreview {
  new: Contact[];
  updated: { local: Contact; google: Contact; diff: Record<string, { local: unknown; google: unknown }> }[];
  duplicates: { local: Contact; google: Contact; match_reason: string }[];
  unchanged_count: number;
}

export interface SyncApplyRequest {
  import_new: boolean;
  apply_updates: boolean;
  merge_ids: [string, string][];
}

export interface SyncApplyResult { imported: number; updated: number; merged: number; }
export interface AuthStatus { authenticated: boolean; last_sync: string | null; }
```

### File: `web/cortex/lib/personalAI/useContacts.ts`

`'use client'`

```ts
export interface UseContactsReturn {
  contacts: Contact[];
  loading: boolean;
  error: string | null;
  authStatus: AuthStatus | null;
  createContact: (data: Partial<Contact>) => Promise<void>;
  updateContact: (id: string, data: Partial<Contact>) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
  getAuthUrl: () => Promise<string>;
  getSyncPreview: () => Promise<SyncPreview>;
  applySync: (req: SyncApplyRequest) => Promise<SyncApplyResult>;
  search: (query: string) => void;
  filterByTag: (tag: string | null) => void;
}
```

- `contacts` is local state filtered by active `query` and `tag`
- All contacts fetched on mount, re-fetched after create/update/delete/applySync
- `authStatus` fetched on mount
- `search` and `filterByTag` update local filter state (no server round-trip)

### File: `web/cortex/components/ContactsContent.tsx`

`'use client'`

**Layout (split panel):**

```
┌─ ContactsContent ──────────────────────────────────────┐
│ Header: search input | tag chips | + Add  ↻ Sync       │  shrink-0
├────────────────────┬───────────────────────────────────┤
│ Contact list       │ Detail panel                       │
│ (scrollable)       │ (selected contact or empty state)  │
│                    │                                     │
│ [avatar] Name      │ [avatar] Jane Doe  [Edit] [Delete] │
│         company    │ ✉ jane@acme.com (work)             │
│                    │ 📱 +1 555-0100 (mobile)            │
│ [avatar] Name      │ 🏢 Acme Corp                       │
│         email      │ 🏷 work · design                   │
│                    │ 📝 Met at conference                │
│                    │                                     │
│                    │ [Email ↗]  (placeholder)            │
└────────────────────┴───────────────────────────────────┘
```

- Left panel: ~240px, `overflow-y-auto`
- Right panel: `flex-1`, shows empty state ("Select a contact") when none selected
- Avatar: colored circle with initials (color derived from name hash)
- Edit mode: fields become inline inputs, Save / Cancel buttons. Saving a `"google"` contact sets `source` to `"merged"` (it now has both local edits and Google origin).
- `+ Add` opens right panel in create mode (blank form)
- `↻ Sync` button: if not authenticated → opens Google auth URL in new tab + polls `auth/status` every 2s; if authenticated → opens `ContactsSyncModal`
- Source badge on detail panel: small `google` / `local` / `merged` label

### File: `web/cortex/components/ContactsSyncModal.tsx`

`'use client'`

**Layout (modal overlay):**

```
┌─ Sync with Google Contacts ──────────────────────────┐
│ Summary counts: [3 New] [2 Updated] [1 Duplicate] [12 No change] │
├──────────────────────────────────────────────────────┤
│ ○ Import new contacts          [ON/OFF toggle]        │
│ ○ Apply updates to existing    [ON/OFF toggle]        │
│ ○ Review duplicates manually   [1 pending →]          │
├──────────────────────────────────────────────────────┤
│ Duplicate review (if any):                            │
│ Local: Amy Lee · amy@lee.io                           │
│ Google: Amy L. · amy@lee.io        [Merge] [Skip]    │
├──────────────────────────────────────────────────────┤
│                              [Cancel]  [Apply]        │
└──────────────────────────────────────────────────────┘
```

- Calls `getSyncPreview()` on open
- `import_new` and `apply_updates` default to `true`
- Duplicate pairs each have Merge / Skip choice; unresolved duplicates block Apply
- Apply calls `applySync({ import_new, apply_updates, merge_ids })`, shows result toast, closes modal

### File: `web/cortex/components/PersonalCanvasModal.tsx` (modification)

Add `{ id: 'contacts', label: 'Contacts' }` to the TABS array and render `<ContactsContent />` for `activeTab === 'contacts'`.

---

## Out of Scope (Phase 2+)

- Write-back to Google Contacts (push local changes upstream)
- Contact profile photos
- Importing from other sources (iCloud, CSV)
- Contact → Email deep link (resolved when Emails tab is built)
- Contacts section in Cortex AI context snapshot
