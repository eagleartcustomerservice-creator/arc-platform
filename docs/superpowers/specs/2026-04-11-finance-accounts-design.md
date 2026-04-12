# Finance Accounts Integration Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Connect real financial accounts (banks, credit cards, Venmo) to the Finance tab via Plaid, replacing manual transaction entry with live synced data and adding a new overview page showing net worth, account cards, and a unified transaction feed.

**Architecture:** Plaid Python SDK handles account linking and transaction sync. A new `AccountStore` persists connected accounts and access tokens locally (JSON, same pattern as email). The existing `FinanceStore` gains an `account_id` field on transactions — synced transactions flow in there. A new Finance Overview component is the tab homepage; the existing Finance tab UI becomes the per-account drill-down view.

**Tech Stack:** `plaid-python` SDK (backend), `react-plaid-link` (frontend), FastAPI, Next.js App Router, TypeScript, existing FinanceStore/finance_endpoint patterns.

---

## Repositories

- **Backend (sidecar):** `/Users/marshallnorriscott/Desktop/Enterprise Fleet/system/`
- **Frontend:** `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex/`

---

## File Map

### New backend files
- `personal/plaid_provider.py` — PlaidProvider class wrapping plaid-python SDK
- `personal/account_store.py` — AccountStore: persists connected accounts + access tokens to `finance_accounts.json`
- `sidecar/accounts_endpoint.py` — FastAPI router at `/personal/finance/accounts`

### Modified backend files
- `personal/finance_store.py` — add optional `account_id` field to transactions; add `clear_transactions()` method
- `sidecar/server.py` — import and register accounts_endpoint router

### New frontend files
- `web/cortex/lib/personalAI/financeAccountsClient.ts` — typed API client for account endpoints
- `web/cortex/lib/personalAI/useFinanceAccounts.ts` — React hook: link flow, account list, sync state
- `web/cortex/components/FinanceOverview.tsx` — overview page: net worth header + account cards + unified date-grouped feed

### Modified frontend files
- `web/cortex/components/FinanceContent.tsx` (or equivalent Finance tab root) — show FinanceOverview by default; pass `accountId` prop when drilling into a single account

### New test files
- `tests/test_account_store.py`
- `tests/test_plaid_provider.py`
- `tests/test_accounts_endpoint.py`

---

## Data Models

### `finance_accounts.json`
```json
{
  "accounts": [
    {
      "id": "hex-uuid",
      "plaid_account_id": "plaid's account id",
      "access_token": "access-sandbox-...",
      "institution_name": "Chase",
      "account_name": "Total Checking",
      "account_type": "depository",
      "account_subtype": "checking",
      "mask": "3841",
      "last_synced": "2026-04-11T21:00:00Z"
    }
  ]
}
```

### Transaction schema addition
Each transaction in `finance.json` gains:
```json
{ "account_id": "hex-uuid-or-null" }
```
Existing transactions without `account_id` are treated as legacy and ignored in the new overview (they won't appear since we start fresh with Plaid data).

---

## Backend: PlaidProvider

```python
# personal/plaid_provider.py
class PlaidProvider:
    def __init__(self, client_id: str, secret: str, env: str = "sandbox") -> None: ...

    def create_link_token(self, user_id: str = "local") -> str:
        """Returns link_token for Plaid Link."""

    def exchange_token(self, public_token: str) -> str:
        """Exchanges public_token for access_token. Returns access_token."""

    def get_accounts(self, access_token: str) -> List[Dict[str, Any]]:
        """Returns list of accounts with current balances."""

    def get_transactions(
        self,
        access_token: str,
        start_date: str,      # "YYYY-MM-DD"
        end_date: str,
        account_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Returns transactions for the date range. Handles pagination internally."""
```

Environment is `"production"` when `PLAID_ENV=production` is set, otherwise `"sandbox"` for development/testing.

Required env vars:
- `PLAID_CLIENT_ID`
- `PLAID_SECRET`
- `PLAID_ENV` (optional, defaults to `"sandbox"`)

---

## Backend: AccountStore

```python
# personal/account_store.py
class AccountStore:
    def __init__(self, data_dir: str) -> None: ...

    def list_accounts(self) -> List[Dict[str, Any]]: ...
    def get_account(self, id: str) -> Dict[str, Any]: ...        # raises KeyError
    def add_account(self, plaid_account_id, access_token, institution_name,
                    account_name, account_type, account_subtype, mask) -> Dict[str, Any]: ...
    def update_last_synced(self, id: str, timestamp: str) -> None: ...
    def delete_account(self, id: str) -> None: ...               # raises KeyError
```

Uses atomic write (`.tmp` then `replace()`) same as email_signatures.py and contacts.

---

## Backend: Accounts Endpoint

Router prefix: `/personal/finance/accounts`

| Method | Path | Description |
|--------|------|-------------|
| GET | `/link-token` | Create and return a Plaid link_token |
| POST | `/exchange` | Exchange public_token, save account, sync 90 days |
| GET | `/` | List accounts with live balances from Plaid |
| POST | `/{id}/sync` | Sync recent transactions (since last_synced) |
| DELETE | `/{id}` | Disconnect account, remove its transactions from FinanceStore |

**POST /exchange request body:**
```json
{ "public_token": "public-sandbox-...", "account_id": "plaid-account-id" }
```

**GET / response:**
```json
[
  {
    "id": "hex-uuid",
    "institution_name": "Chase",
    "account_name": "Total Checking",
    "account_type": "depository",
    "mask": "3841",
    "balance": 4230.50,
    "last_synced": "2026-04-11T21:00:00Z"
  }
]
```

**Transaction sync logic (shared between /exchange and /{id}/sync):**
1. Call `PlaidProvider.get_transactions(access_token, start_date, end_date)`
2. Map each Plaid transaction to FinanceStore format:
   - `date` → Plaid `date`
   - `amount` → Plaid `amount` (Plaid uses positive for debits; negate for expenses, keep positive for credits)
   - `description` → Plaid `merchant_name` or `name`
   - `category` → Plaid `personal_finance_category.primary` (mapped to our category names)
   - `type` → `"expense"` if amount > 0 else `"income"`
   - `account_id` → our internal account UUID
3. On initial connect (`/exchange`): delete any existing transactions for this account, insert fresh batch
4. On re-sync (`/{id}/sync`): delete transactions since `last_synced`, insert fresh batch for that window
5. Update `last_synced` timestamp on the account

**Plaid category → FinanceStore category mapping:**
```python
CATEGORY_MAP = {
    "FOOD_AND_DRINK": "Food",
    "TRANSPORTATION": "Transport",
    "SHOPPING": "Shopping",
    "ENTERTAINMENT": "Entertainment",
    "MEDICAL": "Health",
    "RENT_AND_UTILITIES": "Utilities",
    "TRANSFER_IN": "Income",
    "TRANSFER_OUT": "Transfer",
    "LOAN_PAYMENTS": "Loans",
    "INCOME": "Income",
}
# Default for unmapped: "Other"
```

---

## Frontend: financeAccountsClient.ts

```typescript
export interface ConnectedAccount {
  id: string;
  institution_name: string;
  account_name: string;
  account_type: string;
  mask: string;
  balance: number;
  last_synced: string;
}

export const financeAccountsApi = {
  getLinkToken: () => req<{ link_token: string }>('/link-token'),
  exchangeToken: (public_token: string, account_id: string) =>
    req<ConnectedAccount>('/exchange', { method: 'POST', body: JSON.stringify({ public_token, account_id }) }),
  listAccounts: () => req<ConnectedAccount[]>('/'),
  syncAccount: (id: string) => req<{ synced: number }>(`/${id}/sync`, { method: 'POST' }),
  deleteAccount: (id: string) => req<{ deleted: string }>(`/${id}`, { method: 'DELETE' }),
};
```

Base path: `/api/personal/finance/accounts`

---

## Frontend: useFinanceAccounts.ts

State managed:
- `accounts: ConnectedAccount[]`
- `loading: boolean`
- `syncing: Set<string>` (account IDs currently syncing)
- `error: string | null`

Key methods:
- `openPlaidLink()` — fetches link_token, opens react-plaid-link, on success calls exchangeToken, then refreshes account list
- `syncAccount(id)` — calls sync endpoint, refreshes account list and transactions
- `deleteAccount(id)` — calls delete endpoint, removes from state

---

## Frontend: FinanceOverview.tsx

Layout (matching approved design B):

```
┌─────────────────────────────────────────────────┐
│  Net Worth: $3,442          + Connect Account   │
│  +$340 this month ↑                             │
├─────────────────────────────────────────────────┤
│  [Chase $4,230] [Amex -$1,100] [Venmo $312]    │  ← horizontal scroll
├─────────────────────────────────────────────────┤
│  Today                                          │
│  Whole Foods · Amex · Groceries       -$84      │
│                                                 │
│  Yesterday                                      │
│  Direct Deposit · Chase · Income    +$2,400     │
│  Netflix · Chase · Subscriptions      -$15      │
└─────────────────────────────────────────────────┘
```

**Net worth calculation:** sum of all account balances (negative for credit cards counts against total).

**Account cards:** clicking a card calls `onSelectAccount(id)` which switches the Finance tab to the per-account view (existing Finance tab UI filtered by `account_id`).

**Unified transaction feed:** calls existing `/api/personal/finance/transactions` with no account filter. Groups by date: "Today", "Yesterday", then `"Apr 9"`, `"Apr 8"` etc. Each row shows merchant name, account name + category, and amount (red for expense, cyan for income).

**Auto-sync on mount:** when FinanceOverview mounts, silently calls sync on each account in the background. No loading spinner — new transactions just appear when sync completes.

---

## Finance Tab Root Changes

The Finance tab root component gains two states:

1. **Overview** (`selectedAccountId === null`): renders `<FinanceOverview onSelectAccount={setSelectedAccountId} />`
2. **Account detail** (`selectedAccountId !== null`): renders existing Finance tab UI with an `accountId` prop that filters transactions. Back button sets `selectedAccountId` back to `null`.

The existing Finance tab component accepts an optional `accountId?: string` prop. When set, all transaction list/create/delete calls include `?account_id={accountId}` and the summary endpoint also filters by it.

---

## Environment Variables (backend)

```env
PLAID_CLIENT_ID=your-client-id
PLAID_SECRET=your-secret
PLAID_ENV=sandbox   # or "production"
```

These join `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the sidecar's `.env` file.

---

## Error Handling

- **Plaid credentials not set:** `/link-token` returns 503 (same pattern as email `/auth/url`)
- **Token expired:** Plaid access tokens don't expire, but if a Plaid error is returned, surface it as 502 with the Plaid error message
- **Sync failure:** log the error, return partial success count — don't block the UI
- **Account not found:** 404 on `/{id}/sync` and `/{id}` DELETE

---

## Testing

**test_account_store.py** (6 tests):
- add, list, get, update_last_synced, delete, delete_missing raises KeyError

**test_plaid_provider.py** (6 tests):
- create_link_token returns string, exchange_token returns access_token, get_accounts returns list with balance, get_transactions returns list with pagination, category mapping covers all keys, unmapped category defaults to "Other" — all using unittest.mock to stub the Plaid SDK

**test_accounts_endpoint.py** (8 tests):
- GET /link-token returns link_token, GET /link-token 503 when no credentials, POST /exchange saves account and syncs, GET / returns account list with balances, POST /{id}/sync updates last_synced, DELETE /{id} removes account and its transactions, DELETE /{id} 404 for unknown id, transaction amount sign conversion (Plaid positive → expense negative)
