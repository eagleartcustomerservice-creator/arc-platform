# Production Readiness Checklist

## ✅ Completed Items

### 1. Backend Integration
- [x] Admin API client created (`web/admin/lib/adminApi.ts`)
- [x] Backend routes implemented (`src/routes/adminApi.ts`)
- [x] 30+ admin endpoints functional
- [x] SQL queries optimized (COALESCE dual-join)
- [x] TypeScript type safety throughout
- [x] Routes registered in Fastify

### 2. Performance Optimizations
- [x] HTTP compression enabled (gzip/brotli)
  - **Fixed**: Changed from dynamic to static import
  - Threshold: 1KB minimum
  - Encodings: Brotli > gzip > deflate
- [x] SQL query optimization (no OR in JOIN)
- [x] Database maintenance (hourly WAL checkpoint, daily ANALYZE)
- [x] Request logger with hourly rollup

### 3. Security
- [x] Authentication enabled (JWT + CBAC)
- [x] Rate limiting configured (8 tiers)
- [x] IP blocklist service
- [x] Token blacklist for revocation
- [x] CORS, Helmet, security middleware
- [x] SQL injection protection (prepared statements)

---

## 🔧 Configuration Requirements

### Environment Variables

**Required for Production:**
```bash
# Authentication
JWT_SECRET=<64-character-minimum-secure-random-string>
JWT_ALGORITHM=HS256
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Database
DB_PATH=./db/arc.sqlite
DATABASE_PROVIDER=sqlite

# Security
METRICS_SCRAPE_TOKEN=<secure-random-token>
MEDIA_SIGNING_SECRET=<secure-random-string>

# External Services
STRIPE_SECRET_KEY=<stripe-secret-key>
STRIPE_WEBHOOK_SECRET=<stripe-webhook-secret>
OPENAI_API_KEY=<openai-api-key>

# Monitoring (optional but recommended)
SENTRY_DSN=<sentry-dsn-url>
ALERT_WEBHOOK_URL=<slack-webhook-url-for-alerts>
```

**Generate Secrets:**
```bash
# JWT Secret (64 chars minimum)
openssl rand -hex 32

# Other secrets
openssl rand -base64 32
```

### Node.js Version
- **Required**: Node 20 LTS
- **Current**: v22.10.0 (works but not officially supported)
- **Action**: Update `.nvmrc` if staying on v22, or downgrade to v20

```bash
# Switch to Node 20 LTS
nvm install 20
nvm use 20

# Or update .nvmrc
echo "22.10.0" > .nvmrc
```

---

## ⚠️ Known Issues & Workarounds

### 1. @fastify/compress Import Hanging
- **Issue**: Dynamic import of `@fastify/compress` caused server hang
- **Solution**: Changed to static import (FIXED ✅)
- **File**: `src/server.ts` line 5

### 2. Node Version Mismatch
- **Issue**: Memory file specifies Node 20, but v22.10.0 installed
- **Impact**: Minor - works but not tested in CI
- **Action**: Align versions before production deployment

### 3. Database Path Configuration
- **Issue**: `.env` had wrong DB_PATH
- **Solution**: Updated to `./db/arc.sqlite` (FIXED ✅)

---

## 📋 Pre-Deployment Checklist

### Code Quality
- [x] TypeScript compilation successful (0 errors)
- [x] ESLint passing (0 errors, 0 warnings)
- [ ] All tests passing (run `npm test`)
- [ ] Integration tests for admin API
- [ ] E2E tests for admin portal

### Security Review
- [x] All routes use prepared statements
- [x] Authentication middleware active
- [x] Rate limiting configured
- [ ] Security audit of admin endpoints
- [ ] Penetration testing
- [ ] OWASP Top 10 compliance check

### Performance
- [x] SQL queries optimized
- [x] Database indexes verified
- [x] Compression enabled
- [ ] Load testing completed
- [ ] Performance benchmarks established
- [ ] Query performance monitoring

### Monitoring & Logging
- [x] Request logger active
- [x] Error tracking (Sentry optional)
- [x] Database maintenance scheduled
- [ ] Application performance monitoring (APM)
- [ ] Log aggregation configured
- [ ] Alert webhooks tested

### Infrastructure
- [ ] Database backups automated
- [ ] Disaster recovery plan tested
- [ ] SSL/TLS certificates configured
- [ ] Load balancer setup (if needed)
- [ ] CDN configured for static assets
- [ ] Health check endpoints verified

---

## 🚀 Deployment Steps

### 1. Build for Production
```bash
# Install dependencies
npm ci --omit=dev

# Build TypeScript
npm run build:app

# Verify build
node --check dist-app/server.js
```

### 2. Environment Setup
```bash
# Copy and configure environment
cp .env.example .env.production
nano .env.production

# Set all required variables
# Verify configuration
node scripts/gate-cd-secrets.mjs
```

### 3. Database Migration
```bash
# Backup current database
cp db/arc.sqlite db/arc.sqlite.backup

# Run migrations
NODE_ENV=production node dist-app/server.js
# Server will run migrations on startup
```

### 4. Start Services
```bash
# Using systemd (recommended)
sudo systemctl start arc-backend
sudo systemctl enable arc-backend

# Or using PM2
pm2 start dist-app/server.js --name arc-backend
pm2 save
pm2 startup

# Or direct
NODE_ENV=production PORT=3000 node dist-app/server.js
```

### 5. Verify Deployment
```bash
# Health check
curl https://your-domain.com/v1/health

# Admin API (requires auth)
curl -H "Authorization: Bearer <token>" https://your-domain.com/v1/ops/users?limit=1

# Check logs
pm2 logs arc-backend
# or
journalctl -u arc-backend -f
```

---

## 📊 Monitoring

### Health Endpoints
- `/v1/health` - Basic health check
- `/metrics` - Prometheus metrics (requires `METRICS_SCRAPE_TOKEN`)

### Key Metrics to Monitor
1. **Response Times**
   - P50, P95, P99 latency
   - Target: <100ms for admin API

2. **Error Rates**
   - 4xx errors (client errors)
   - 5xx errors (server errors)
   - Target: <1% error rate

3. **Database Performance**
   - Query execution time
   - Connection pool usage
   - WAL checkpoint frequency

4. **System Resources**
   - CPU usage
   - Memory usage
   - Disk I/O
   - Database size

### Alerting Rules
Configure alerts for:
- Error rate > 1%
- Response time P95 > 500ms
- Database connection failures
- Disk usage > 80%
- Memory usage > 90%

---

## 🔒 Security Hardening

### 1. API Security
- [x] JWT authentication required
- [x] Capability-based access control (CBAC)
- [x] Rate limiting per user/IP
- [ ] API key rotation policy
- [ ] Request size limits enforced
- [ ] Input validation on all endpoints

### 2. Database Security
- [x] Prepared statements (SQL injection protection)
- [ ] Database encryption at rest
- [ ] Regular security patches
- [ ] Access control via application only
- [ ] Audit logging for sensitive operations

### 3. Network Security
- [ ] HTTPS only (TLS 1.2+)
- [ ] Firewall rules configured
- [ ] DDoS protection
- [ ] IP whitelisting for admin operations
- [ ] VPN access for sensitive endpoints

---

## 🧪 Testing Strategy

### Unit Tests
```bash
npm test
```

### Integration Tests
```bash
npm run test:integration
```

### E2E Tests
```bash
cd web/admin
npm run test:e2e
```

### Load Testing
```bash
# Example with k6
k6 run load-tests/admin-api.js
```

---

## 📖 Documentation

### API Documentation
- OpenAPI/Swagger: http://localhost:3000/docs
- 343 paths documented
- 50 tags organized

### Admin Portal Documentation
- See `ADMIN_INTEGRATION.md` for API reference
- See `BACKEND_INTEGRATION_COMPLETE.md` for architecture

---

## 🐛 Troubleshooting

### Server Won't Start
1. Check environment variables:
   ```bash
   node -e "require('dotenv').config(); console.log(process.env)"
   ```

2. Verify database file exists:
   ```bash
   ls -lah db/arc.sqlite
   ```

3. Check for port conflicts:
   ```bash
   lsof -i :3000
   ```

4. Review logs:
   ```bash
   tail -100 logs/backend.log
   ```

### Performance Issues
1. Check query performance:
   ```sql
   EXPLAIN QUERY PLAN SELECT ...
   ```

2. Monitor database:
   ```bash
   sqlite3 db/arc.sqlite "PRAGMA wal_checkpoint(PASSIVE);"
   ```

3. Review slow queries in logs

### Memory Leaks
1. Enable heap snapshots
2. Monitor with process managers
3. Review database connection usage
4. Check for unclosed resources

---

## 📦 Backup & Recovery

### Backup Strategy
```bash
# Automated backup script
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
cp db/arc.sqlite backups/arc.sqlite.$DATE
sqlite3 db/arc.sqlite ".backup backups/arc.sqlite.$DATE"
```

### Recovery Procedure
```bash
# Restore from backup
cp backups/arc.sqlite.20260215_000000 db/arc.sqlite

# Verify integrity
sqlite3 db/arc.sqlite "PRAGMA integrity_check;"
```

---

## ✅ Final Checklist

Before going to production:

- [ ] All environment variables configured
- [ ] Secrets rotated and secure
- [ ] Database backed up
- [ ] Tests passing (unit + integration + E2E)
- [ ] Performance benchmarks met
- [ ] Monitoring configured and tested
- [ ] Alerts configured and tested
- [ ] Documentation complete and reviewed
- [ ] Security audit completed
- [ ] Disaster recovery plan tested
- [ ] Rollback plan documented
- [ ] Team trained on new features
- [ ] Stakeholders informed

---

## 📞 Support & Escalation

### Production Issues
1. Check monitoring dashboards
2. Review error logs
3. Consult runbook (this document)
4. Escalate to on-call engineer

### Performance Degradation
1. Check database performance
2. Review query execution plans
3. Check for slow queries
4. Scale resources if needed

---

**Last Updated**: February 15, 2026
**Version**: v1.9.0
**Status**: Ready for staging deployment
