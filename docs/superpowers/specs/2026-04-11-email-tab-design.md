# Email Tab Design

**Date:** 2026-04-11
**Status:** Approved

---

## Goal

Add an Email tab to the Personal Canvas modal. Users can connect a Gmail account, read their inbox, browse labels, open threads, reply, compose new emails, forward, archive, trash, and manage signatures. Architecture is provider-agnostic so Outlook and iCloud can be added later without touching the router or frontend.

---

## Architecture

Same pattern as Contacts but with an abstraction layer: `MailProvider` is an abstract base class; `GmailProvider` implements it. `SignatureStore` is a local JSON store for user-defined signatures (Gmail has no signature API). A FastAPI router normalizes all calls behind a consistent REST API. No local email caching — threads are fetched fresh from the Gmail API on demand.

**Tech stack:** Python stdlib `urllib.request` (no new backend dependencies), Tiptap for rich text editing (new frontend npm dependency: `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-link`), FastAPI, React/TypeScript.

---

## Files

### New backend files (`system/`)

| File | Responsibility |
|---|---|
| `personal/mail_provider.py` | Abstract `MailProvider` base class |
| `personal/gmail_provider.py` | `GmailProvider(MailProvider)` — Gmail OAuth + REST API |
| `personal/email_signatures.py` | `SignatureStore` — local JSON CRUD for signatures |
| `sidecar/email_endpoint.py` | FastAPI router, prefix `/personal/email` |
| `tests/test_gmail_provider.py` | Unit tests for normalization + API calls (urllib mocked) |
| `tests/test_email_endpoint.py` | FastAPI endpoint tests |
| `tests/test_signature_store.py` | SignatureStore CRUD tests |

### Modified backend files

| File | Change |
|---|---|
| `sidecar/server.py` | `app.include_router(email_router)` |

### New frontend files (`arc-core/`)

| File | Responsibility |
|---|---|
| `web/cortex/lib/personalAI/emailClient.ts` | Typed fetch wrappers for all 15 endpoints |
| `web/cortex/lib/personalAI/useEmail.ts` | React hook — state, actions, auth |
| `web/cortex/components/EmailContent.tsx` | Three-pane layout (labels / thread list / thread detail) |
| `web/cortex/components/EmailComposeModal.tsx` | Compose new email overlay modal |

### Modified frontend files

| File | Change |
|---|---|
| `web/cortex/components/PersonalCanvasModal.tsx` | Add `'email'` tab |

---

## Data Model

### `email_auth.json` (gitignored)

Same structure as `contacts_auth.json`:
```json
{
  "access_token": "ya29...",
  "refresh_token": "1//...",
  "expires_in": 3599,
  "obtained_at": 1744329600.0
}
```

### `email_signatures.json`

```json
{
  "signatures": [
    {
      "id": "uuid-hex",
      "name": "Work",
      "html": "<p>Marshall Scott<br>Eagle Fine Art</p>",
      "is_default": true
    }
  ]
}
```

### Thread list item (API response)

```json
{
  "id": "thread-id",
  "subject": "Re: Project Update",
  "snippet": "Let me know if you need anything...",
  "from": { "name": "Jane Doe", "email": "jane@acme.com" },
  "date": "2026-04-11T09:00:00Z",
  "labels": ["INBOX", "UNREAD"],
  "unread": true,
  "message_count": 3
}
```

### Full thread (API response)

```json
{
  "id": "thread-id",
  "subject": "Re: Project Update",
  "labels": ["INBOX"],
  "messages": [
    {
      "id": "message-id",
      "thread_id": "thread-id",
      "from": { "name": "Jane Doe", "email": "jane@acme.com" },
      "to": [{ "name": "Marshall", "email": "marshall@example.com" }],
      "cc": [],
      "date": "2026-04-11T09:00:00Z",
      "body_html": "<html>...</html>",
      "body_plain": "Let me know...",
      "in_reply_to": "<prev-message-id@gmail.com>",
      "message_id_header": "<this-message-id@gmail.com>"
    }
  ]
}
```

### Label (API response)

```json
{ "id": "INBOX", "name": "Inbox", "type": "system" }
```

---

## Backend

### File: `personal/mail_provider.py`

Abstract base class. All providers must implement:

```python
from abc import ABC, abstractmethod

class MailProvider(ABC):
    @abstractmethod
    def get_auth_url(self) -> str: ...

    @abstractmethod
    def exchange_code(self, code: str) -> None: ...

    @abstractmethod
    def is_authenticated(self) -> bool: ...

    @abstractmethod
    def get_profile(self) -> dict: ...
    # Returns {"email": str, "name": str}

    @abstractmethod
    def list_labels(self) -> list[dict]: ...
    # Returns [{"id": str, "name": str, "type": "system"|"user"}]

    @abstractmethod
    def list_threads(
        self,
        label_id: str = "INBOX",
        query: str | None = None,
        page_token: str | None = None,
        max_results: int = 25,
    ) -> dict: ...
    # Returns {"threads": [ThreadListItem], "next_page_token": str | None}

    @abstractmethod
    def get_thread(self, thread_id: str) -> dict: ...
    # Returns full Thread with messages[]

    @abstractmethod
    def send(
        self,
        to: list[str],
        subject: str,
        body_html: str,
        cc: list[str] | None = None,
        bcc: list[str] | None = None,
        reply_to_message_id: str | None = None,
        thread_id: str | None = None,
    ) -> dict: ...
    # Returns {"id": message_id, "thread_id": str}

    @abstractmethod
    def forward(
        self,
        to: list[str],
        body_html: str,
        original_message_id: str,
    ) -> dict: ...

    @abstractmethod
    def modify_thread(
        self,
        thread_id: str,
        add_labels: list[str] | None = None,
        remove_labels: list[str] | None = None,
    ) -> dict: ...

    @abstractmethod
    def trash_thread(self, thread_id: str) -> None: ...
```

### File: `personal/gmail_provider.py`

`GmailProvider(MailProvider)`. Constructor: `data_dir: str, client_id: str, client_secret: str`.

Token storage: `{data_dir}/email_auth.json`. Atomic write (tmp-then-replace). Token refresh uses `refresh_token` when `elapsed > expires_in - 60`.

OAuth constants:
```python
_AUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth"
_TOKEN_URL = "https://oauth2.googleapis.com/token"
_SCOPE = "https://www.googleapis.com/auth/gmail.modify"
_REDIRECT_URI = "http://localhost:8080/personal/email/auth/callback"
_GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"
```

**`get_auth_url()`** — builds URL with `urllib.parse.urlencode`, params: `client_id`, `redirect_uri`, `response_type=code`, `scope`, `access_type=offline`, `prompt=consent`.

**`exchange_code(code)`** — POST to `_TOKEN_URL`, store `access_token`, `refresh_token`, `expires_in`, `obtained_at=time.time()`.

**`_get_token()`** — returns access token, refreshes if expired.

**`get_profile()`** — GET `{_GMAIL_BASE}/profile`, returns `{"email": emailAddress, "name": emailAddress}` (Gmail profile API returns `emailAddress`, `messagesTotal`; name not available without People API — use email address as name fallback).

**`list_labels()`** — GET `{_GMAIL_BASE}/labels`. Returns system labels first (`INBOX`, `SENT`, `DRAFTS`, `TRASH`, `SPAM`), then user labels alphabetically.

**`list_threads(label_id, query, page_token, max_results)`** — GET `{_GMAIL_BASE}/threads` with params. For each thread ID returned, calls `{_GMAIL_BASE}/threads/{id}?format=metadata&metadataHeaders=Subject,From,Date` to get snippet + headers. Normalizes into `ThreadListItem` shape.

**`get_thread(thread_id)`** — GET `{_GMAIL_BASE}/threads/{id}?format=full`. Normalizes each message: extracts `Subject/From/To/Cc/Date/Message-ID/In-Reply-To` from `payload.headers`, decodes body from `payload.parts` (walks the MIME tree to find `text/html` and `text/plain` parts, base64url-decodes content).

**`send(to, subject, body_html, cc, bcc, reply_to_message_id, thread_id)`** — constructs RFC 2822 message with `email.mime.multipart.MIMEMultipart('alternative')`, sets `In-Reply-To` and `References` headers when replying. Base64url-encodes with `base64.urlsafe_b64encode`. POST to `{_GMAIL_BASE}/messages/send` with `{"raw": encoded, "threadId": thread_id}`.

**`forward(to, body_html, original_message_id)`** — fetches original message, prepends forwarded header, sends as new message (no `threadId`).

**`modify_thread(thread_id, add_labels, remove_labels)`** — POST to `{_GMAIL_BASE}/threads/{thread_id}/modify`.

**`trash_thread(thread_id)`** — POST to `{_GMAIL_BASE}/threads/{thread_id}/trash`.

### File: `personal/email_signatures.py`

`SignatureStore`. Constructor: `data_dir: str`. Stores `{data_dir}/email_signatures.json`.

```python
_load() -> dict                   # {"signatures": []}
_save(data: dict) -> None         # atomic write

list_signatures() -> list[dict]
create_signature(name: str, html: str, is_default: bool = False) -> dict
    # assigns id (uuid hex), ensures only one is_default at a time
update_signature(id: str, **kwargs) -> dict
    # if is_default set to True, clears is_default on others
delete_signature(id: str) -> None  # raises KeyError if not found
```

### File: `sidecar/email_endpoint.py`

FastAPI router, `prefix="/personal/email"`, `tags=["email"]`.

Factory functions:
```python
def _data_dir() -> str:
    return os.path.join(os.environ.get("EF_BASE_PATH", ""), "personal", "data")

def _provider() -> GmailProvider:
    return GmailProvider(
        data_dir=_data_dir(),
        client_id=os.environ.get("GOOGLE_CLIENT_ID", ""),
        client_secret=os.environ.get("GOOGLE_CLIENT_SECRET", ""),
    )

def _sig_store() -> SignatureStore:
    return SignatureStore(data_dir=_data_dir())
```

**Endpoints:**

| Method | Path | Description |
|---|---|---|
| GET | `/auth/url` | Returns `{url: str}` — 503 if `GOOGLE_CLIENT_ID` not set |
| GET | `/auth/callback` | Exchanges code, stores token, returns HTML success page |
| GET | `/auth/status` | Returns `{authenticated: bool, email: str\|null, name: str\|null}` |
| GET | `/profile` | Returns `{email: str, name: str}` — 401 if not authenticated |
| GET | `/labels` | Returns `[{id, name, type}]` — 401 if not authenticated |
| GET | `/threads` | `?label_id=INBOX&query=&page_token=` — returns `{threads, next_page_token}` |
| GET | `/threads/{thread_id}` | Full thread — 404 if not found |
| POST | `/send` | Send new email |
| POST | `/threads/{thread_id}/reply` | Reply to thread |
| POST | `/threads/{thread_id}/forward` | Forward thread |
| PATCH | `/threads/{thread_id}` | `{add_labels, remove_labels}` |
| DELETE | `/threads/{thread_id}` | Trash thread — returns `{"trashed": thread_id}` with 200 |
| GET | `/signatures` | List signatures |
| POST | `/signatures` | Create signature |
| PUT | `/signatures/{sig_id}` | Update signature |
| DELETE | `/signatures/{sig_id}` | Delete signature — returns `{"deleted": sig_id}` with 200 |

Static sub-routes (`/auth/url`, `/auth/callback`, `/auth/status`, `/profile`, `/labels`, `/signatures`) registered before `/{thread_id}` to avoid routing conflicts.

`auth/status` returns `{authenticated: false, email: null, name: null}` when `GOOGLE_CLIENT_ID` is not set (no 503 — frontend polls this unconditionally on mount).

### File: `sidecar/server.py` (modification)

```python
from sidecar.email_endpoint import router as email_router
app.include_router(email_router)
```

---

## Frontend

### File: `web/cortex/lib/personalAI/emailClient.ts`

`const BASE = '/api/personal/email'`

Key TypeScript interfaces:

```ts
export interface EmailAddress { name: string; email: string; }

export interface ThreadListItem {
  id: string;
  subject: string;
  snippet: string;
  from: EmailAddress;
  date: string;
  labels: string[];
  unread: boolean;
  message_count: number;
}

export interface EmailMessage {
  id: string;
  thread_id: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  date: string;
  body_html: string;
  body_plain: string;
  in_reply_to: string | null;
  message_id_header: string | null;
}

export interface EmailThread {
  id: string;
  subject: string;
  labels: string[];
  messages: EmailMessage[];
}

export interface EmailLabel { id: string; name: string; type: 'system' | 'user'; }

export interface Signature {
  id: string;
  name: string;
  html: string;
  is_default: boolean;
}

export interface ThreadList {
  threads: ThreadListItem[];
  next_page_token: string | null;
}

export interface EmailAuthStatus {
  authenticated: boolean;
  email: string | null;
  name: string | null;
}

export interface SendRequest {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body_html: string;
}

export interface ReplyRequest {
  body_html: string;
  reply_to_message_id: string;
}

export interface ForwardRequest {
  to: string[];
  body_html: string;
  original_message_id: string;
}

export interface ModifyRequest {
  add_labels?: string[];
  remove_labels?: string[];
}
```

Exports `emailApi` object with typed fetch wrappers for all 15 endpoints.

### File: `web/cortex/lib/personalAI/useEmail.ts`

`'use client'`

```ts
export interface UseEmailReturn {
  threads: ThreadListItem[];
  selectedThread: EmailThread | null;
  labels: EmailLabel[];
  selectedLabelId: string;
  loading: boolean;
  threadLoading: boolean;
  error: string | null;
  authStatus: EmailAuthStatus | null;
  signatures: Signature[];
  nextPageToken: string | null;
  // Actions
  selectLabel: (labelId: string) => void;
  search: (query: string) => void;
  loadMore: () => Promise<void>;
  selectThread: (threadId: string) => Promise<void>;
  sendEmail: (req: SendRequest) => Promise<void>;
  replyToThread: (threadId: string, req: ReplyRequest) => Promise<void>;
  forwardThread: (threadId: string, req: ForwardRequest) => Promise<void>;
  modifyThread: (threadId: string, req: ModifyRequest) => Promise<void>;
  trashThread: (threadId: string) => Promise<void>;
  createSignature: (name: string, html: string, isDefault: boolean) => Promise<void>;
  updateSignature: (id: string, data: Partial<Signature>) => Promise<void>;
  deleteSignature: (id: string) => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
  getAuthUrl: () => Promise<string>;
}
```

- Fetches `authStatus`, `labels`, initial `threads` (label: `INBOX`) on mount
- `selectLabel(labelId)` resets thread list, fetches threads for that label
- `search(query)` re-fetches threads with `?query=` param (server-side Gmail search)
- `loadMore()` appends next page using `nextPageToken`
- `selectThread(id)` fetches full thread, sets `selectedThread`
- After send/reply/forward: re-fetches thread list for current label
- After trash/modify: removes or updates thread in local state without re-fetch

### File: `web/cortex/components/EmailContent.tsx`

`'use client'`

**Layout:**

```
┌─ EmailContent ─────────────────────────────────────────────────────────────┐
│ Header: [mail icon] user@gmail.com                [⚙ Settings] [✏ Compose] │  shrink-0
├──────────────────┬──────────────────────┬─────────────────────────────────┤
│ Labels sidebar   │ Thread list          │ Thread detail                   │
│ 160px, shrink-0  │ 260px, shrink-0      │ flex-1                          │
│ overflow-y-auto  │ overflow-y-auto      │ overflow-y-auto                 │
│                  │                      │                                 │
│ SYSTEM           │ [search input]       │ [subject line]                  │
│ • Inbox (active) │                      │                                 │
│   Sent           │ ● Jane Doe  9:04am   │ [msg 1 collapsed — click]       │
│   Drafts         │   Re: Project Update │ [msg 2 expanded]                │
│   Trash          │   Let me know if…   │   From: Jane Doe                │
│   Spam           │                      │   Body...                       │
│                  │ ○ Tom Park  Tue      │                                 │
│ USER LABELS      │   Invoice #2041      │ ┌─ Reply ──────────────────────┐│
│   Work           │                      │ │ [Tiptap editor]              ││
│   Personal       │ ○ Amy Lee  Mon       │ │ — signature html             ││
│                  │   Design feedback    │ │ [Send] [→ Fwd]  Sig: Work ▾  ││
│                  │                      │ └──────────────────────────────┘│
│                  │ [Load more]          │                                 │
└──────────────────┴──────────────────────┴─────────────────────────────────┘
```

- Thread list items: unread shown with colored dot + bold name, read with dimmed name
- Thread detail: messages stacked oldest-to-newest, all collapsed except the last. Click collapsed header to expand.
- Inline reply editor always visible at the bottom of the detail panel when a thread is selected. Tiptap configured with Bold, Italic, BulletList, Link extensions.
- Default signature auto-inserted in reply editor on thread open. Signature dropdown shows all signatures.
- Inline action buttons per message: Reply (scrolls to editor), Forward (opens inline forward form with To field), Archive (`remove_labels: ["INBOX"]`), Trash.
- Settings panel: toggle shown via gear icon. Shows signature list — create/edit/delete. Slides in over the detail panel.
- Auth not connected: shows centered connect prompt with "Connect Gmail" button (same poll pattern as Contacts).

### File: `web/cortex/components/EmailComposeModal.tsx`

`'use client'`

Overlay modal, `z-[60]`.

```
┌─ New Message ────────────────────────────────────────────┐
│                                                    [✕]   │
├──────────────────────────────────────────────────────────┤
│ To:      [chip input — multiple addresses]               │
│ CC:      [collapsed — click to expand]                   │
│ BCC:     [collapsed — click to expand]                   │
│ Subject: [text input]                                    │
├──────────────────────────────────────────────────────────┤
│ [Tiptap rich text editor — Bold / Italic / List / Link]  │
│                                                          │
│ — signature html (auto-inserted)                         │
├──────────────────────────────────────────────────────────┤
│ Sig: Work ▾                      [Cancel]  [Send]        │
└──────────────────────────────────────────────────────────┘
```

- To field: space or comma confirms a chip; chips are removable
- CC/BCC: hidden by default, "CC" and "BCC" labels are clickable to reveal
- Signature selector: dropdown populated from `signatures` state; changing selection swaps signature html in editor
- Send calls `sendEmail()`, shows loading state, closes on success
- Cancel confirms if body is non-empty

### File: `web/cortex/components/PersonalCanvasModal.tsx` (modification)

Add `'email'` to `Tab` type. Add `{ id: 'email', label: 'Email' }` to `TABS` array after `contacts`. Import `EmailContent`. Render `{activeTab === 'email' && <EmailContent />}`.

---

## Google OAuth Setup

Same as Contacts: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` env vars. Same Google Cloud project — add `https://www.googleapis.com/auth/gmail.modify` scope. Register redirect URI: `http://localhost:8080/personal/email/auth/callback`.

---

## Out of Scope (Phase 2+)

- AI Email Manager: draft generation, schedule extraction, action item detection, reply approval flow
- Attachment upload/download
- Multiple email accounts
- Offline caching
- Advanced search filters UI
- Drag-to-label
- Mark as spam action
- Outlook / iCloud providers (architecture supports it; implementation deferred)
