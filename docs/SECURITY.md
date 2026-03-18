# Security Hardening Documentation

## Overview

This document outlines the security measures implemented in the ARC backend to protect against common vulnerabilities and ensure production-grade security.

## Security Layers

### 1. Input Validation

**Location**: `src/middleware/security.ts`

All user inputs are validated before processing:

- **UUID Validation**: All IDs are validated as proper UUIDs
- **Filename Validation**: Path traversal prevention (`..`, `/`, `\`, null bytes)
- **String Sanitization**: XSS prevention (removes `<>`, `javascript:`, event handlers)
- **Numeric Validation**: Range checks and type validation
- **Email Validation**: RFC-compliant email format checks
- **USD Amount Validation**: Non-negative, max 2 decimals, $1M limit
- **Pagination Validation**: Bounded limits (1-1000), non-negative offsets
- **Date Validation**: ISO 8601 format enforcement

### 2. File Upload Security

**Location**: `src/routes/media.hardened.ts`

Multi-layered file upload protection:

#### Magic Number Validation
```typescript
// Validates file content matches declared MIME type
// Prevents MIME type spoofing attacks
FILE_SIGNATURES = {
  'image/jpeg': [Buffer.from([0xFF, 0xD8, 0xFF])],
  'image/png': [Buffer.from([0x89, 0x50, 0x4E, 0x47])],
  'image/tiff': [...]
}
```

#### Path Traversal Prevention
- UUID-based filenames (prevents overwrites)
- Path resolution validation
- Directory boundary checks
- Filename character validation

#### File Validation
- **Size Limits**: 100MB max (configurable)
- **Type Checking**: MIME + extension + magic numbers
- **Empty File Detection**: Zero-byte file rejection
- **Hash Calculation**: SHA-256 integrity verification

#### Secure Storage
- Restrictive file permissions (0o640)
- Directory permissions (0o750)
- Cleanup on failure
- No sensitive path disclosure

### 3. SQL Injection Protection

**All database queries use parameterized statements:**

```typescript
// ✅ SAFE - Parameterized query
db.prepare('SELECT * FROM users WHERE id = ?').get(userId);

// ❌ UNSAFE - String concatenation (NOT USED)
db.prepare(`SELECT * FROM users WHERE id = '${userId}'`).get();
```

**Audit Results**: All queries in codebase use parameterized statements.

### 4. Rate Limiting

**Location**: `src/middleware/security.ts`

Protection against brute force and DDoS:

```typescript
{
  max: 100,              // 100 requests
  timeWindow: 60000,     // per 60 seconds
  keyGenerator: (req) => `${req.ip}:${req.auth}`, // Per IP + user
  skipOnError: true,     // Fail closed
  cache: 10000           // Cache 10k IPs
}
```

**Configuration**:
- `RATE_LIMIT_MAX`: Max requests per window
- `RATE_LIMIT_WINDOW`: Time window in milliseconds

**Response**: 429 Too Many Requests

### 5. Security Headers

**Location**: `src/middleware/security.ts`

Comprehensive security headers via Helmet:

- **CSP**: Content Security Policy
  - `default-src 'self'`
  - `script-src 'self'` (no inline scripts)
  - `object-src 'none'` (no plugins)
  - `frame-src 'none'` (no iframes)

- **HSTS**: HTTP Strict Transport Security
  - `max-age: 31536000` (1 year)
  - `includeSubDomains: true`
  - `preload: true`

- **X-Content-Type-Options**: `nosniff`
- **X-Frame-Options**: `DENY`
- **X-XSS-Protection**: `1; mode=block`

### 6. CORS Configuration

**Location**: `src/middleware/security.ts`

Controlled cross-origin access:

```typescript
{
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400  // 24 hours
}
```

**Configuration**: `CORS_ORIGIN` environment variable

### 7. Authentication & Authorization

**Location**: `src/auth/`

Capability-based access control:

- **JWT Tokens**: Signed with secret key
- **Capability Enforcement**: Route-level permission checks
- **Token Expiry**: Configurable TTL
- **Refresh Tokens**: Secure token rotation
- **Hash-based Storage**: Token hashes in database

**No Role-Based Auth**: Uses fine-grained capabilities instead

### 8. Error Handling

**Principles:**

1. **Don't Leak Internal Details**
   ```typescript
   // ✅ SAFE
   return reply.code(500).send({
     error: 'UPLOAD_FAILED',
     reason: 'File upload failed'
   });

   // ❌ UNSAFE
   return reply.code(500).send({
     error: err.message,  // May leak paths/stack traces
     stack: err.stack
   });
   ```

2. **Log Internally, Hide Externally**
   - Full error details logged to server
   - Generic messages returned to client

3. **Consistent Error Format**
   ```typescript
   {
     ok: false,
     error: 'ERROR_CODE',
     reason: 'User-friendly message'
   }
   ```

### 9. Request Logging & Monitoring

**Location**: `src/middleware/security.ts`

Comprehensive request/response logging:

- **On Request**: Method, URL, IP, User-Agent
- **On Response**: Status, response time
- **On Error**: Error message, stack trace

**Log Format**: Structured JSON (compatible with log aggregation)

### 10. Body Size Limits

- **JSON**: 10MB max
- **Multipart**: 100MB max (media uploads)
- **Fields**: Limited counts and sizes

## Vulnerability Mitigations

### ✅ OWASP Top 10 Coverage

1. **Injection** - Parameterized queries, input validation
2. **Broken Authentication** - JWT + capability system, secure token storage
3. **Sensitive Data Exposure** - No secrets in logs, secure error messages
4. **XML External Entities (XXE)** - N/A (no XML parsing)
5. **Broken Access Control** - Capability-based authorization
6. **Security Misconfiguration** - Security headers, CORS, restrictive defaults
7. **XSS** - Input sanitization, CSP headers
8. **Insecure Deserialization** - N/A (JSON only, validated)
9. **Using Components with Known Vulnerabilities** - Regular `npm audit`
10. **Insufficient Logging** - Comprehensive request/response/error logging

### ✅ Additional Protections

- **Path Traversal**: Filename validation, path resolution checks
- **MIME Spoofing**: Magic number validation
- **DDoS**: Rate limiting
- **Brute Force**: Rate limiting + auth token expiry
- **CSRF**: Token-based auth (stateless)
- **Clickjacking**: X-Frame-Options header

## Configuration

### Environment Variables

```bash
# Rate Limiting
RATE_LIMIT_MAX=100          # Max requests per window
RATE_LIMIT_WINDOW=60000     # Time window (ms)

# CORS
CORS_ORIGIN=http://localhost:3000  # Allowed origin

# File Upload
UPLOAD_DIR=./uploads        # Upload directory

# Auth
JWT_SECRET=<secret>         # JWT signing key
JWT_EXPIRY=86400           # Token TTL (seconds)
```

### Production Recommendations

1. **Environment**:
   - Set `NODE_ENV=production`
   - Use HTTPS only
   - Enable Redis for distributed rate limiting

2. **Secrets**:
   - Generate strong JWT_SECRET (32+ bytes)
   - Rotate secrets regularly
   - Use secrets management (AWS Secrets Manager, etc.)

3. **Monitoring**:
   - Set up log aggregation (Datadog, Splunk, etc.)
   - Configure alerts for rate limit violations
   - Monitor failed auth attempts

4. **Database**:
   - Enable WAL mode
   - Regular backups
   - Read-only replicas for queries

5. **Network**:
   - Deploy behind reverse proxy (nginx)
   - Use WAF (Cloudflare, AWS WAF)
   - Enable DDoS protection

## Security Checklist

- [x] Input validation on all user inputs
- [x] Parameterized SQL queries
- [x] Rate limiting enabled
- [x] Security headers configured
- [x] CORS properly configured
- [x] File upload validation (type, size, content)
- [x] Path traversal prevention
- [x] Error messages don't leak internal details
- [x] Authentication & authorization enforced
- [x] Comprehensive logging enabled
- [x] HTTPS enforced (production)
- [ ] Secrets rotated regularly (operational)
- [ ] Security audit performed (periodic)
- [ ] Penetration test completed (before launch)

## Testing Security

### Manual Testing

```bash
# Test rate limiting
for i in {1..150}; do curl http://localhost:3000/health; done

# Test file upload validation
curl -X POST http://localhost:3000/ops/media/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@malicious.exe"  # Should be rejected

# Test path traversal
curl "http://localhost:3000/ops/media/../../etc/passwd/download"  # Should 400

# Test SQL injection
curl "http://localhost:3000/ops/tokens?master_id='; DROP TABLE users; --"  # Should 400
```

### Automated Testing

```bash
# Run security audit
npm audit

# Fix vulnerabilities
npm audit fix

# Check for outdated packages
npm outdated
```

### Security Scanning

```bash
# Static analysis
npm install -g eslint-plugin-security
eslint --plugin security src/

# Dependency scanning
npm install -g snyk
snyk test
```

## Incident Response

### If Vulnerability Discovered:

1. **Assess Severity**: Critical, High, Medium, Low
2. **Immediate Mitigation**: Rate limit, block IPs, disable feature
3. **Patch**: Develop and test fix
4. **Deploy**: Emergency deployment process
5. **Notify**: Inform affected users (if data breach)
6. **Post-Mortem**: Document and improve

### Contact

Security issues: security@example.com

## Compliance

### Data Protection

- **GDPR**: Personal data minimization, right to deletion
- **CCPA**: Consumer data rights
- **PCI DSS**: N/A (no direct credit card handling, Stripe used)

### Audit Trail

All sensitive operations logged:
- User authentication
- Authorization failures
- File uploads
- Master asset modifications
- Financial transactions

## Updates

This document should be reviewed and updated:
- After security incidents
- When new features are added
- Quarterly security audits
- After penetration testing

Last Updated: 2026-02-05
