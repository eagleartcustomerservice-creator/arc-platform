# Admin Portal Security Review Checklist

**Version:** 1.0
**Last Updated:** 2026-02-15
**Purpose:** Comprehensive security checklist for admin portal deployment and ongoing maintenance

---

## 📋 Pre-Deployment Security Review

### 1. Authentication & Authorization

- [ ] **JWT Token Security**
  - [ ] JWT tokens use strong secret keys (256-bit minimum)
  - [ ] Tokens include `jti` claim for session tracking
  - [ ] Token expiration is set appropriately (8 hours max)
  - [ ] Refresh tokens are rotated on use
  - [ ] Token blacklist is functioning for revocation

- [ ] **Admin Capabilities**
  - [ ] All admin routes require `cap:ops.admin` capability
  - [ ] Capability checks are enforced via auth plugin
  - [ ] No capability bypass mechanisms exist
  - [ ] Admin roles are properly mapped to capabilities

- [ ] **Multi-Factor Authentication (MFA)**
  - [ ] MFA is enforced for all admin users
  - [ ] TOTP secrets are securely stored
  - [ ] MFA recovery codes are generated and secured
  - [ ] MFA bypass is disabled in production

### 2. Session Management

- [ ] **Session Timeout**
  - [ ] Idle timeout is configured (default: 30 minutes)
  - [ ] Absolute timeout is configured (default: 8 hours)
  - [ ] Session validation runs on every request
  - [ ] Expired sessions are automatically cleaned up

- [ ] **Concurrent Sessions**
  - [ ] Max concurrent sessions limit is enforced (default: 3)
  - [ ] Oldest sessions are terminated when limit exceeded
  - [ ] Users can view and terminate their own sessions
  - [ ] Session termination is logged to audit trail

- [ ] **Session Storage**
  - [ ] Sessions are stored in database (not in-memory only)
  - [ ] Session data includes IP address and user agent
  - [ ] Terminated sessions are soft-deleted (preserved for audit)
  - [ ] Session cleanup job runs periodically

### 3. IP Whitelisting

- [ ] **Whitelist Configuration**
  - [ ] IP whitelisting is enabled (`ADMIN_IP_WHITELIST_ENABLED=true`)
  - [ ] Whitelist bypass is disabled in production
  - [ ] Default allowed IPs are configured appropriately
  - [ ] Whitelist includes office/VPN IP ranges

- [ ] **Whitelist Management**
  - [ ] Admin users can add/remove IP addresses
  - [ ] CIDR notation is supported and tested
  - [ ] Whitelist entries have descriptions
  - [ ] Temporary access uses expiration dates
  - [ ] Whitelist cache is refreshed appropriately (1-minute TTL)

- [ ] **IP Detection**
  - [ ] Client IP extraction handles X-Forwarded-For correctly
  - [ ] Proxy/load balancer IP is not used as client IP
  - [ ] IPv4 and IPv6 are both supported
  - [ ] IP spoofing is prevented

### 4. Audit Logging

- [ ] **Audit Trail Coverage**
  - [ ] All admin actions are logged (user management, financial, content, etc.)
  - [ ] Audit logs capture actor, action, resource, before/after state
  - [ ] IP address and user agent are logged
  - [ ] Request IDs are logged for correlation

- [ ] **Audit Log Security**
  - [ ] Audit logs are immutable (no UPDATE/DELETE)
  - [ ] Sensitive data is marked appropriately
  - [ ] High-risk actions are flagged for review
  - [ ] Audit log access is restricted to authorized admins

- [ ] **Audit Log Retention**
  - [ ] Audit logs are retained for compliance period (90+ days)
  - [ ] Old audit logs are archived (not deleted)
  - [ ] Audit log backups are encrypted
  - [ ] Audit log export functionality is tested

### 5. Rate Limiting

- [ ] **Sensitive Operations**
  - [ ] User suspension/deletion has rate limits
  - [ ] Transaction refunds have rate limits
  - [ ] Blockchain operations have rate limits
  - [ ] Bulk operations have stricter limits

- [ ] **Rate Limit Configuration**
  - [ ] Rate limits are appropriate for admin use (not too restrictive)
  - [ ] Rate limit errors return clear messages
  - [ ] Rate limit headers are included in responses
  - [ ] Rate limit bypass is disabled in production

### 6. Data Protection

- [ ] **Sensitive Data Handling**
  - [ ] Credit card numbers are never logged or displayed
  - [ ] Social security numbers are redacted in UI
  - [ ] Passwords are never displayed (even hashed)
  - [ ] API keys are masked in UI (show last 4 chars only)

- [ ] **Data Encryption**
  - [ ] Database encryption at rest is enabled
  - [ ] TLS 1.3 is enforced for all connections
  - [ ] Sensitive fields use additional encryption
  - [ ] Encryption keys are rotated regularly

- [ ] **Data Access Controls**
  - [ ] Admins can only access data they're authorized for
  - [ ] Financial data requires additional capability
  - [ ] PII access is logged to audit trail
  - [ ] Data export is restricted and audited

### 7. Network Security

- [ ] **HTTPS/TLS**
  - [ ] Admin portal is only accessible over HTTPS
  - [ ] TLS 1.2+ is enforced (TLS 1.0/1.1 disabled)
  - [ ] Strong cipher suites are configured
  - [ ] HSTS header is set with long max-age

- [ ] **Firewall Rules**
  - [ ] Admin API is not publicly accessible
  - [ ] IP whitelist is enforced at firewall level
  - [ ] DDoS protection is enabled
  - [ ] Rate limiting is configured on load balancer

- [ ] **Network Isolation**
  - [ ] Admin portal is in separate network segment
  - [ ] Database access is restricted to application servers
  - [ ] Admin API does not share infrastructure with public API
  - [ ] Network traffic is monitored for anomalies

### 8. Error Handling & Logging

- [ ] **Error Messages**
  - [ ] Error messages don't leak sensitive information
  - [ ] Stack traces are never sent to client (production)
  - [ ] Generic error messages are used for auth failures
  - [ ] Detailed errors are logged server-side only

- [ ] **Security Logging**
  - [ ] Failed login attempts are logged
  - [ ] IP whitelist violations are logged
  - [ ] Session invalidation is logged
  - [ ] Capability check failures are logged
  - [ ] Suspicious activity is logged and alerted

### 9. Third-Party Dependencies

- [ ] **Dependency Security**
  - [ ] All npm packages are up-to-date
  - [ ] No packages with known vulnerabilities (run `npm audit`)
  - [ ] Dependencies are pinned to specific versions
  - [ ] Dependabot alerts are enabled and monitored

- [ ] **Supply Chain Security**
  - [ ] Package lock files are committed
  - [ ] npm audit is run in CI/CD pipeline
  - [ ] Vulnerability scanning is automated (Trivy)
  - [ ] Unused dependencies are removed

### 10. Monitoring & Alerting

- [ ] **Security Monitoring**
  - [ ] Failed login attempts trigger alerts (>5 in 5 minutes)
  - [ ] IP whitelist violations trigger alerts
  - [ ] Concurrent session limit exceeded triggers alert
  - [ ] Unusual admin activity patterns are detected

- [ ] **Prometheus Alerts**
  - [ ] AdminAPIHighErrorRate alert is configured
  - [ ] AdminAPIDown alert is configured
  - [ ] AdminAPISlowResponses alert is configured
  - [ ] AdminHighActivity alert is configured

- [ ] **Alert Routing**
  - [ ] Critical alerts go to PagerDuty + Slack
  - [ ] Warning alerts go to Slack only
  - [ ] Alerts include runbook links
  - [ ] Alert fatigue is minimized (no noisy alerts)

---

## 🔄 Ongoing Security Maintenance

### Weekly Tasks

- [ ] Review audit logs for suspicious activity
- [ ] Check for flagged audit entries requiring investigation
- [ ] Review active admin sessions (terminate orphaned sessions)
- [ ] Review IP whitelist (remove unused entries)
- [ ] Check security alerts and resolve issues

### Monthly Tasks

- [ ] Review and update IP whitelist
- [ ] Audit admin user list (remove inactive admins)
- [ ] Review session statistics for anomalies
- [ ] Update admin passwords (if not using SSO)
- [ ] Run security vulnerability scan

### Quarterly Tasks

- [ ] Full security audit of admin portal
- [ ] Review and update security policies
- [ ] Test disaster recovery procedures
- [ ] Review and rotate encryption keys
- [ ] Security training for admin users

### Annual Tasks

- [ ] External security audit/penetration test
- [ ] Review and update incident response plan
- [ ] Review compliance requirements (SOC 2, GDPR, etc.)
- [ ] Update security documentation
- [ ] Review and update access controls

---

## 🚨 Incident Response

### Security Incident Checklist

- [ ] **Detection**
  - [ ] Incident detected via monitoring/alerting
  - [ ] Incident details documented (what, when, who)
  - [ ] Severity assessed (critical/high/medium/low)

- [ ] **Containment**
  - [ ] Compromised admin accounts suspended immediately
  - [ ] Suspicious IP addresses blocked
  - [ ] Affected sessions terminated
  - [ ] Attack vector identified and blocked

- [ ] **Investigation**
  - [ ] Audit logs reviewed for full incident timeline
  - [ ] Scope of compromise determined
  - [ ] Affected data identified
  - [ ] Root cause analysis performed

- [ ] **Remediation**
  - [ ] Vulnerability patched
  - [ ] Passwords reset for affected accounts
  - [ ] MFA re-enrolled for compromised accounts
  - [ ] IP whitelist updated
  - [ ] Monitoring enhanced to prevent recurrence

- [ ] **Recovery**
  - [ ] Systems restored to normal operation
  - [ ] Users notified if required
  - [ ] Regulatory reporting completed if required
  - [ ] Post-incident review conducted

- [ ] **Documentation**
  - [ ] Incident report created
  - [ ] Lessons learned documented
  - [ ] Preventive measures implemented
  - [ ] Runbooks updated

---

## 📝 Configuration Checklist

### Environment Variables (Production)

```bash
# Admin Security
ADMIN_IP_WHITELIST_ENABLED=true
ADMIN_IP_WHITELIST_BYPASS=false  # NEVER true in production
ADMIN_IP_WHITELIST_DEFAULT=127.0.0.1,10.0.0.0/8,<office-ip-range>

# Session Management
ADMIN_SESSION_IDLE_TIMEOUT=30  # minutes
ADMIN_SESSION_ABSOLUTE_TIMEOUT=480  # minutes (8 hours)
ADMIN_MAX_CONCURRENT_SESSIONS=3

# JWT Configuration
JWT_SECRET=<strong-256-bit-secret>
JWT_EXPIRATION=8h
JWT_REFRESH_EXPIRATION=7d

# Rate Limiting
ADMIN_RATE_LIMIT_ENABLED=true
ADMIN_RATE_LIMIT_MAX=100  # requests per minute
ADMIN_SENSITIVE_OPERATION_LIMIT=10  # per hour

# Monitoring
PROMETHEUS_ENABLED=true
ALERTMANAGER_ENABLED=true
SLACK_WEBHOOK_URL=<slack-webhook-url>
PAGERDUTY_API_KEY=<pagerduty-key>
```

### Database Migrations Required

- [ ] `066_admin_audit_log.sql` - Audit logging table
- [ ] `067_admin_ip_whitelist.sql` - IP whitelist table
- [ ] `068_admin_sessions.sql` - Session management table

### Firewall Rules Required

```
# Allow admin access only from whitelisted IPs
Allow: TCP port 443 from <office-ip-range>
Allow: TCP port 443 from <vpn-ip-range>
Deny: All other traffic to /ops/* endpoints
```

---

## ✅ Sign-Off

### Pre-Production Review

- [ ] Security checklist completed by: _________________ Date: _________
- [ ] Security reviewed by: _________________ Date: _________
- [ ] Approved for production by: _________________ Date: _________

### Production Deployment

- [ ] All security features enabled
- [ ] Monitoring and alerting verified
- [ ] Incident response plan in place
- [ ] Admin users trained on security features

---

## 📚 References

- [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md) - Deployment procedures
- [ADMIN_USER_GUIDE.md](./ADMIN_USER_GUIDE.md) - User documentation
- [ADMIN_SECURITY_HARDENING.md](./ADMIN_SECURITY_HARDENING.md) - Technical implementation details

---

**This checklist is a living document. Update it as security requirements evolve.**
