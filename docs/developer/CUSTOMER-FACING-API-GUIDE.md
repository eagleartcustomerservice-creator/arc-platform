# Customer-Facing API Guide

Status: READY FOR PILOT  
Version: v1

## Base URL and Versioning
- Base path: `/v1`
- OpenAPI JSON: `/v1/docs/json`
- Interactive docs: `/v1/docs`

## Authentication
- Bearer JWT in `Authorization: Bearer <token>`
- Common auth errors:
  - `401 AUTH_REQUIRED`
  - `401 INVALID_TOKEN`
  - `403 FORBIDDEN`

## Response Contract
- Success: `{ "ok": true, "data": ... }`
- Error: `{ "ok": false, "error": "...", "reason": "..." }`
- Pagination: `pagination.total/limit/offset/has_more`

## Stability Guarantees
1. `/v1` routes are backward-compatible for additive changes.
2. Breaking changes require new version path.
3. Business-miss scenarios return `4xx`, not `5xx`.

## Integration Checklist
1. Use idempotency-safe retry strategy for transient failures.
2. Treat `429 RATE_LIMIT_EXCEEDED` with exponential backoff.
3. Log `x-request-id` for support escalation.
4. Validate against OpenAPI before production rollout.

## Support Escalation Payload
When opening a support ticket, include:
- UTC timestamp
- Endpoint + method
- `x-request-id`
- HTTP status
- Error envelope payload
