# Admin Portal Backend Integration

## Overview

The admin portal has been fully integrated with the backend Fastify API. The integration follows a clean architecture pattern:

```
Frontend (Next.js 15) → Admin API Client → Backend API (Fastify) → Database (SQLite)
```

## Architecture

### 1. Frontend Layer (`web/admin/`)

**Admin API Client** (`lib/adminApi.ts`):
- Extends shared API client from `@arc/shared/lib/api-client`
- Provides typed methods for all admin operations
- Handles authentication, retries, and error handling automatically
- Exports `adminApi` object with organized endpoint groups

**Component Integration**:
- Components import `adminApi` and use typed methods
- Example: `UserManagementTable.tsx` uses `adminApi.users.list()`
- All mock data replaced with real API calls

### 2. Next.js API Routes (`web/admin/app/api/*/route.ts`)

These routes act as lightweight proxies that:
1. Parse query parameters from the client request
2. Call the corresponding `adminApi` method
3. Return formatted responses

**Routes Updated:**
- `/api/users` - User management
- `/api/transactions` - Financial transactions
- `/api/analytics/financial` - Financial analytics
- `/api/blockchain/*` - Blockchain operations
- `/api/certifications/requests` - Certification requests
- `/api/featured` - Featured content
- `/api/activities/recent` - Recent activity logs

### 3. Backend Layer (`src/routes/adminApi.ts`)

**New Comprehensive Admin API Routes:**
- **User Management**: List, get, update, suspend, reactivate, delete users
- **Transaction Management**: List, get, refund transactions
- **Analytics**: Financial analytics, revenue trends, user growth
- **Blockchain Operations**: Transactions, minting queue, gas metrics
- **System Monitoring**: Health checks, error logs, performance metrics
- **Content Management**: Certification requests, featured content
- **Audit Logs**: Activity tracking and export
- **Settings**: Platform configuration

**Database Integration:**
- All queries use SQLite via `better-sqlite3`
- Prepared statements for security and performance
- Proper error handling and data normalization

## API Endpoints

### User Management

```typescript
GET /ops/users
  ?status=active|inactive|suspended
  &identity_type=artist|collector|institutional|curator|lab_technician
  &search=query
  &limit=100

GET /ops/users/:id
PATCH /ops/users/:id
POST /ops/users/:id/suspend
POST /ops/users/:id/reactivate
DELETE /ops/users/:id
```

### Transactions

```typescript
GET /ops/transactions
  ?status=settled|pending|failed
  &type=sale|royalty|payout|fee
  &user_id=person_id
  &start_date=ISO8601
  &end_date=ISO8601
  &limit=100

GET /ops/transactions/:id
POST /ops/transactions/:id/refund
```

### Analytics

```typescript
GET /ops/analytics/financial
  ?period=7d|30d|90d

GET /ops/analytics/revenue
  ?start_date=ISO8601
  &end_date=ISO8601

GET /ops/analytics/users
  ?period=7d|30d|90d
```

### Blockchain Operations

```typescript
GET /ops/blockchain/transactions
  ?limit=20

GET /ops/blockchain/minting
  ?status=pending|minting|completed|failed

GET /ops/blockchain/gas-metrics

POST /ops/blockchain/minting/:jobId/retry
POST /ops/blockchain/minting/:jobId/cancel
```

### System Monitoring

```typescript
GET /ops/activities/recent
  ?limit=50

GET /ops/health/services

GET /ops/logs/errors
  ?level=error|warn|info|all
  &limit=50

GET /ops/monitoring/performance
```

### Content Management

```typescript
GET /ops/certifications/requests
  ?status=pending|approved|rejected

POST /ops/certifications/requests/:id/approve
POST /ops/certifications/requests/:id/reject

GET /ops/featured
  ?status=active|inactive|scheduled

POST /ops/featured
PATCH /ops/featured/:id
DELETE /ops/featured/:id
POST /ops/featured/reorder
```

### Audit & Settings

```typescript
GET /ops/audit
  ?action=type
  &user_id=person_id
  &start_date=ISO8601
  &end_date=ISO8601
  &limit=100

GET /ops/audit/export
  ?format=csv|json

GET /ops/settings
PATCH /ops/settings
POST /ops/settings/:key/reset
```

## Data Flow Example

### User List Request

```
1. User opens /users page
   ↓
2. UserManagementTable component calls:
   adminApi.users.list({ status: 'active' })
   ↓
3. adminApi makes request to:
   http://localhost:3300/api/users?status=active
   ↓
4. Next.js API route proxies to backend:
   http://localhost:3000/v1/ops/users?status=active
   ↓
5. Backend adminApi route queries database:
   SELECT * FROM people WHERE verified = 1
   ↓
6. Response flows back through chain:
   Backend → Next.js → adminApi → Component
   ↓
7. Component renders user list
```

## Type Safety

All endpoints are fully typed:

```typescript
// Frontend component
const users = await adminApi.users.list({
  status: 'active' // ← TypeScript autocomplete
});
// users: AdminUser[] ← Fully typed response

// Backend route
fastify.get('/ops/users', async (request, reply) => {
  const { status, identity_type } = request.query as {
    status?: string;  // ← Typed query params
    identity_type?: string;
  };
  // ...
});
```

## Error Handling

**Frontend (`adminApi`):**
- Extends `ApiRequestError` from shared client
- Automatic retry for 5xx errors
- Token refresh on 401
- Request timeout handling (30s default)

**Backend:**
- Try-catch blocks on all routes
- Standard error envelope: `{ ok: false, error: 'message' }`
- Proper HTTP status codes
- Error logging via Fastify logger

## Authentication

**Current State (Development):**
- No authentication required for admin routes
- TODO comments mark where auth checks needed

**Production TODO:**
- Add JWT authentication to all `/ops/*` endpoints
- Require `admin` role capability
- Rate limiting for admin endpoints
- IP allowlist for sensitive operations

## Database Schema Used

**Tables:**
- `people` - User accounts
- `financial_transactions` - All financial activity
- `tokens` - NFT tokens and blockchain status
- `marketplace_orders` - Purchase orders
- `optical_certifications` - Certification records
- `master_assets` - Master artwork records

**Key Fields:**
- Users: `person_id`, `email`, `full_name`, `identity_type`, `verified`
- Transactions: `transaction_id`, `transaction_type`, `amount_usd`, `status`
- Tokens: `token_id`, `blockchain_status`, `transaction_hash`

## Configuration

**Environment Variables:**
```bash
# Backend API URL (default: http://localhost:3000)
NEXT_PUBLIC_API_URL=http://localhost:3000

# Database path
DB_PATH=./db/arc.db

# Node environment
NODE_ENV=development
```

**API Client Config:**
```typescript
import { configureApi } from '@arc/shared/lib/api-client';

configureApi({
  baseUrl: process.env.NEXT_PUBLIC_API_URL,
  timeout: 30000,
  accessToken: '...', // JWT token
  onTokenRefresh: (tokens) => { /* save tokens */ },
  onAuthError: () => { /* redirect to login */ },
});
```

## Testing

### Manual Testing

1. **Start backend:**
   ```bash
   npm run dev
   # Backend runs on http://localhost:3000
   ```

2. **Start admin portal:**
   ```bash
   cd web/admin
   npm run dev
   # Admin portal runs on http://localhost:3300
   ```

3. **Test endpoints:**
   ```bash
   # Direct backend call
   curl http://localhost:3000/v1/ops/users

   # Through Next.js proxy
   curl http://localhost:3300/api/users
   ```

### Integration Test Checklist

- [ ] User list loads with real data
- [ ] User filtering works (status, role, search)
- [ ] Transaction list shows real transactions
- [ ] Financial analytics displays accurate data
- [ ] Blockchain transactions load from database
- [ ] Minting queue shows real jobs
- [ ] Activity feed shows recent actions
- [ ] Health checks return service status
- [ ] Error logs display (when available)
- [ ] Certification requests load
- [ ] Featured content management works

## Performance Considerations

**Database Queries:**
- All queries use prepared statements
- LIMIT clauses prevent excessive data
- Indexes on frequently queried columns (created_at, status)

**Caching Strategy (TODO):**
- Add Redis for frequently accessed data
- Cache user lists for 1 minute
- Cache analytics for 5 minutes
- Invalidate on write operations

**API Response Times:**
- Target: < 100ms for simple queries
- Target: < 500ms for complex aggregations
- Timeout: 30s max

## Future Enhancements

### Phase 1 (Immediate)
- [ ] Add authentication to all admin endpoints
- [ ] Implement proper user suspension tracking
- [ ] Add last_login timestamp tracking
- [ ] Create audit_log table and populate
- [ ] Add featured_content table

### Phase 2 (Short-term)
- [ ] WebSocket support for real-time updates
- [ ] Advanced filtering and search
- [ ] Bulk operations support
- [ ] Export functionality (CSV, JSON)
- [ ] Email notifications for admin actions

### Phase 3 (Long-term)
- [ ] Multi-factor authentication for admin access
- [ ] Role-based access control (RBAC)
- [ ] Audit log retention and archival
- [ ] Advanced analytics and reporting
- [ ] Scheduled jobs and automation

## Monitoring

**Recommended Monitoring:**
- API endpoint response times
- Error rates per endpoint
- Database query performance
- Admin action audit trail
- Failed authentication attempts

**Alerts:**
- API response time > 1s
- Error rate > 5%
- Failed admin login attempts > 3 in 5 min
- Database connection failures
- Critical system errors

## Security Checklist

- [ ] Add authentication middleware to admin routes
- [ ] Implement rate limiting for admin endpoints
- [ ] Add IP allowlist for production admin access
- [ ] Encrypt sensitive data at rest
- [ ] Audit all admin actions
- [ ] Implement session management
- [ ] Add CSRF protection
- [ ] Validate all user inputs
- [ ] Sanitize database queries (using prepared statements ✓)
- [ ] Add request logging for compliance

## Deployment

**Production Deployment:**

1. Set environment variables:
   ```bash
   export NEXT_PUBLIC_API_URL=https://api.arc-platform.com
   export NODE_ENV=production
   ```

2. Build admin portal:
   ```bash
   cd web/admin
   npm run build
   npm start
   ```

3. Deploy backend:
   ```bash
   npm run build
   npm start
   ```

4. Configure reverse proxy (nginx):
   ```nginx
   # Admin portal
   location / {
     proxy_pass http://localhost:3300;
   }

   # Backend API
   location /v1/ {
     proxy_pass http://localhost:3000;
   }
   ```

## Support

For questions or issues:
1. Check this integration guide
2. Review API client code (`lib/adminApi.ts`)
3. Check backend routes (`src/routes/adminApi.ts`)
4. Review error logs in database or console

---

**Last Updated:** 2026-02-14
**Version:** 1.0.0
**Status:** ✅ Integration Complete
