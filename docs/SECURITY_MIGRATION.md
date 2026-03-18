# Security Hardening Migration Guide

## Overview

This guide explains how to integrate the new security middleware and hardened routes into your ARC backend.

## Changes Made

1. **Security Middleware** (`src/middleware/security.ts`)
   - Rate limiting
   - Security headers (Helmet)
   - CORS configuration
   - Request/response logging
   - Input validation helpers

2. **Hardened Media Routes** (`src/routes/media.hardened.ts`)
   - Magic number validation
   - Enhanced path traversal prevention
   - File hash calculation
   - Improved error handling

3. **Security Documentation** (`docs/SECURITY.md`)
   - Comprehensive security guide
   - Vulnerability mitigations
   - Testing procedures

## Migration Steps

### Step 1: Install Dependencies

```bash
npm install @fastify/rate-limit @fastify/helmet @fastify/cors
```

✅ Already completed

### Step 2: Add Environment Variables

Add to your `.env` file:

```bash
# Security
RATE_LIMIT_MAX=100          # Max requests per window
RATE_LIMIT_WINDOW=60000     # Time window in milliseconds
CORS_ORIGIN=http://localhost:3000
UPLOAD_DIR=./uploads
```

### Step 3: Register Security Middleware

**File**: `src/server.ts`

Add import:
```typescript
import securityPlugin from './middleware/security.js';
```

Register BEFORE routes (after logger):
```typescript
export async function buildServer() {
  const db = migrate();
  const app = Fastify({ logger: true });

  app.decorate('db', db);

  // Register security middleware EARLY
  await app.register(securityPlugin);

  // Then register routes...
  await app.register(mediaRoutes);
  // ...
}
```

### Step 4: Switch to Hardened Media Routes

**Option A: Direct Replacement (Recommended)**

Replace `src/routes/media.ts` with hardened version:

```bash
# Backup original
mv src/routes/media.ts src/routes/media.original.ts

# Use hardened version
mv src/routes/media.hardened.ts src/routes/media.ts

# Update import
# In media.ts, change:
import { validators } from '../middleware/security.js';
```

**Option B: Gradual Migration**

Keep both, switch endpoints one by one:

```typescript
// src/server.ts
import mediaRoutes from './routes/media.js';  // Original
import mediaRoutesHardened from './routes/media.hardened.js';  // New

// Register new routes with prefix
await app.register(mediaRoutesHardened, { prefix: '/v2' });

// Old: /ops/media/upload
// New: /v2/ops/media/upload

// Switch clients gradually, then remove old routes
```

### Step 5: Update Client Code (if needed)

The hardened routes return additional fields:

```typescript
// Old response
{
  file_id: string,
  original_filename: string,
  ...
}

// New response (adds hash)
{
  file_id: string,
  original_filename: string,
  sha256_hash: string,  // NEW
  ...
}
```

Update clients to handle the new field (optional, backwards compatible).

### Step 6: Test Security Features

```bash
# Start server
npm start

# Terminal 2: Test rate limiting
for i in {1..150}; do
  curl http://localhost:3000/health
done
# Should see 429 after 100 requests

# Test file validation
curl -X POST http://localhost:3000/ops/media/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@test.exe"
# Should reject non-image files

# Test security headers
curl -I http://localhost:3000/health
# Should see X-Frame-Options, CSP, etc.
```

### Step 7: Run Closed-Loop Test

```bash
./scripts/closed-loop-test.sh
```

All 10 steps should still pass with enhanced security.

### Step 8: Update .env for Production

Generate secure secrets:

```bash
# JWT Secret (32 bytes)
openssl rand -hex 32

# Add to .env
JWT_SECRET=<generated-secret>

# Configure CORS for your domain
CORS_ORIGIN=https://yourdomain.com

# Adjust rate limits for production load
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW=60000
```

## Rollback Plan

If issues occur:

### Quick Rollback

```bash
# Restore original media routes
git checkout HEAD~1 src/routes/media.ts

# Rebuild
npm run build

# Restart
npm start
```

### Full Rollback

```bash
# Revert entire security commit
git revert HEAD

# Or reset to previous commit
git reset --hard HEAD~1

# Rebuild and restart
npm run build && npm start
```

## Verification Checklist

After migration:

- [ ] Server starts without errors
- [ ] `/health` endpoint returns 200
- [ ] Rate limiting works (429 after limit)
- [ ] File upload works (valid images)
- [ ] File upload rejects invalid types
- [ ] Security headers present (check with `curl -I`)
- [ ] CORS allows your origin
- [ ] Closed-loop test passes
- [ ] Frontend can still upload files (if applicable)
- [ ] Logs show request/response timing
- [ ] Error logs don't leak sensitive info

## Known Issues & Solutions

### Issue: Rate limit too aggressive

**Symptoms**: 429 errors in normal usage

**Solution**: Increase limits in `.env`
```bash
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW=60000
```

### Issue: CORS blocking frontend

**Symptoms**: CORS errors in browser console

**Solution**: Update CORS_ORIGIN
```bash
# Single origin
CORS_ORIGIN=https://yourdomain.com

# Multiple origins (not recommended)
# Configure in src/middleware/security.ts:
origin: ['https://domain1.com', 'https://domain2.com']
```

### Issue: File uploads failing

**Symptoms**: All uploads return 400/500

**Solution**:
1. Check upload directory permissions: `chmod 750 uploads/media`
2. Check disk space: `df -h`
3. Check logs for specific error
4. Verify file meets requirements (JPEG/PNG/TIFF, <100MB)

### Issue: Build errors

**Symptoms**: TypeScript compilation fails

**Solution**:
```bash
# Ensure dependencies installed
npm install

# Clean build
rm -rf dist-app
npm run build
```

## Performance Impact

Expected overhead from security features:

- **Rate Limiting**: <1ms per request
- **Security Headers**: <1ms per request
- **File Validation**: 10-50ms per upload (magic number check)
- **File Hashing**: 50-200ms per upload (SHA-256)
- **Logging**: <5ms per request

**Total**: ~5-10ms overhead for regular requests, 60-250ms for uploads.

Acceptable for production, negligible impact on user experience.

## Production Deployment

### Before Deploying:

1. Review security documentation: `docs/SECURITY.md`
2. Update all secrets in production `.env`
3. Enable HTTPS (required for security headers)
4. Configure log aggregation
5. Set up monitoring alerts
6. Run security audit: `npm audit`
7. Test in staging environment first

### Deployment Steps:

```bash
# 1. Pull latest code
git pull origin v1.2-auth-boundary

# 2. Install dependencies
npm ci --production

# 3. Build
npm run build

# 4. Update environment variables
# Edit .env with production values

# 5. Run migrations (if any)
# Migrations run automatically on startup

# 6. Start with process manager
pm2 start dist-app/server.js --name arc-backend

# 7. Verify health
curl https://yourdomain.com/health

# 8. Monitor logs
pm2 logs arc-backend
```

### Post-Deployment Verification:

- [ ] Health check returns 200
- [ ] Security headers present
- [ ] Rate limiting active
- [ ] File uploads work
- [ ] Error logs clean
- [ ] Metrics reporting
- [ ] Frontend functional

## Support

If you encounter issues:

1. Check logs: `pm2 logs` or `npm start` output
2. Review docs: `docs/SECURITY.md`
3. Test locally: `./scripts/closed-loop-test.sh`
4. Check environment variables
5. Verify dependencies installed

## Additional Resources

- Security documentation: `docs/SECURITY.md`
- Operator runbook: `docs/OPERATOR_RUNBOOK.md`
- API reference: `CLOSED_LOOP_API_REFERENCE.md`
- CLI testing: `scripts/README.md`

---

Last Updated: 2026-02-05
Version: 1.2.0
