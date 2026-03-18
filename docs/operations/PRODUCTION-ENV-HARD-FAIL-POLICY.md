# Production Environment Hard-Fail Policy

Status: ACTIVE  
Effective date: 2026-02-11

## Purpose
Production must fail fast on unsafe/missing configuration. Startup must stop instead of running in degraded trust mode.

## Enforcement Point
- `src/config/validate.ts`
- Invoked during server boot via `ensureValidEnvironment()` in `src/server.ts`

## Hard-Fail Requirements (Production)
- `JWT_SECRET` present and >= 32 chars
- `DB_PATH` required when `DATABASE_PROVIDER` is not `postgres`
- `POSTGRES_URL` required when `DATABASE_PROVIDER=postgres`
- `MEDIA_SIGNING_SECRET` present and >= 32 chars
- `FRONTEND_URL` present and valid URL
- `CORS_ORIGIN` present, all origins valid URLs, wildcard `*` forbidden
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` required when `STRIPE_ENABLED=true`
- `PLATFORM_WALLET_PRIVATE_KEY` required when `BLOCKCHAIN_ENABLED=true`
- `AUTH_BOOTSTRAP_SECRET` forbidden unless `AUTH_BOOTSTRAP_SECRET_ALLOW_IN_PROD=true`

## Operational Rules
1. No production deployment without zero validation errors.
2. Bootstrap secret use in production is break-glass only and time-boxed.
3. CORS must be explicit allow-list only.
4. Media trust boundary must use dedicated signing secret, never implicit fallback.

## Verification
- Unit tests: `tests/config/validate.test.ts`
- Boot behavior validated through CI backend job (`.github/workflows/ci.yml`)
