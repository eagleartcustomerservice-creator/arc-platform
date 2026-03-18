# ARC Error Taxonomy (Locked)

Status: ACTIVE  
Effective date: 2026-02-11

## Envelope Contract
All API errors must use:

```json
{
  "ok": false,
  "error": "MACHINE_CODE",
  "reason": "human-readable reason",
  "details": { "optional": "context" }
}
```

Canonical implementation:
- `src/utils/response.ts`
- global handler registration: `src/server.ts`

## Status to Code Mapping
- `400`: `INVALID_REQUEST`, `VALIDATION_FAILED`, `INVALID_FORMAT`, `MISSING_FIELD`
- `401`: `AUTH_REQUIRED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`
- `403`: `FORBIDDEN`, `INSUFFICIENT_CAPABILITIES`
- `404`: `NOT_FOUND`, route-scoped variants (for example `REVISION_NOT_FOUND`)
- `409`: `CONFLICT`, `INVALID_STATE`, route-scoped conflict variants (for example `REVISION_ALREADY_CERTIFIED`)
- `429`: `RATE_LIMIT_EXCEEDED`
- `5xx`: `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`

## Behavioral Rules
1. Business miss must never be `5xx`.
2. Capability denial must always be `403 FORBIDDEN`.
3. Missing auth must always be `401 AUTH_REQUIRED`.
4. Validation failures must be `400`.
5. `5xx` is reserved for unexpected infrastructure/service faults.

## Enforcement
- Gate: `scripts/gate-authz-sweep.mjs` (no valid-token `5xx`)
- Tests: `tests/utils/response.test.ts`, route-level tests
- Global fallback: `errorHandler` in `src/utils/response.ts`

## Exception Process
Any new error code must:
1. Be documented in this file.
2. Be covered by at least one route test.
3. Preserve `ok:false/error/reason` envelope.
