# Security Policy

## Reporting a Vulnerability

**DO NOT** report security vulnerabilities through public GitHub issues.

### How to Report

**Email:** security@arccodex.example (TO BE DESIGNATED)

**PGP Key:** [TO BE PUBLISHED]

**Include in your report:**
1. Description of the vulnerability
2. Steps to reproduce
3. Potential impact (CVSS score if possible)
4. Affected versions
5. Suggested fix (optional)
6. Your contact information

### Response Timeline

| Stage | Timeframe |
|-------|-----------|
| Initial Response | 48 hours |
| Triage & Assessment | 5 business days |
| Fix Development | Depends on severity |
| Security Advisory | With or before fix release |

### Severity Classification

| Severity | Impact | Response Time |
|----------|--------|---------------|
| **Critical** | Schema hash modification, signing key compromise | Immediate (24h) |
| **High** | Authentication bypass, RCE, data tampering | 3-5 days |
| **Medium** | DoS, information disclosure | 1-2 weeks |
| **Low** | Minor security improvements | Next release |

---

## Supported Versions

| Version | Supported | End of Life |
|---------|-----------|-------------|
| 1.0.x   | ✅ Yes    | TBD (minimum 2028-01-31) |
| < 1.0   | ❌ No     | N/A |

**Note:** v1.0.0 is supported indefinitely due to schema freeze governance.

---

## Security Updates

### Distribution

Security patches are released through:
1. GitHub Security Advisories
2. Tagged releases (e.g., v1.0.1)
3. Email notification to registered users (if configured)

### Notification

Subscribe to security updates:
- Watch this repository (Releases only)
- GitHub Security Advisories feed
- [Mailing list TO BE ESTABLISHED]

---

## Security Features

### Implemented

✅ **Schema Hash Immutability** (INVARIANT 4)
- Canonical schema hash verified in CI
- Breaking changes require v2

✅ **Write-Once Storage** (INVARIANT 1)
- Filesystem permissions enforce immutability
- No mutation endpoints in API

✅ **Mandatory Validation** (INVARIANT 2)
- All objects validated before ingestion
- No bypass mechanisms

✅ **Deterministic Canonicalization** (INVARIANT 3)
- Content digests always reproducible
- Tested in CI

✅ **Secret Scanning** (INVARIANT 5)
- gitleaks runs on every commit
- Pre-commit hooks block secrets

✅ **Dependency Auditing**
- Python dependencies audited
- Automated security updates (Dependabot)

---

### Planned

⚠️ **Signed Releases** (INVARIANT 6) — Phase 5.4
- Cosign signatures on all releases
- SBOM generation
- Verification documentation

⚠️ **Multi-Factor Authentication** — Phase 6
- Required for all operators
- Hardware key support

⚠️ **Role-Based Access Control** — Phase 6
- Operator vs. Admin roles
- Least privilege enforcement

⚠️ **Rate Limiting** — Phase 5.5
- API endpoint throttling
- IP-based limits
- Abuse detection

⚠️ **Audit Logging** — Phase 5.5
- All state changes logged
- Tamper-evident log storage
- Log analysis tools

---

## Security Architecture

### Trust Model

ARC uses **cryptographic verification** rather than access control as primary security:

```
┌─────────────────────────────────────┐
│  Schema (Frozen Protocol)           │  ← Foundation of trust
├─────────────────────────────────────┤
│  Cryptographic Hashing              │  ← Tamper evidence
├─────────────────────────────────────┤
│  Validation (Mandatory)             │  ← Prevent bad data
├─────────────────────────────────────┤
│  Access Control (Operator Auth)     │  ← Limit who can act
├─────────────────────────────────────┤
│  Audit Logging (Monitoring)         │  ← Detect breaches
└─────────────────────────────────────┘
```

Even if an attacker bypasses authentication, they cannot:
- Modify ingested objects (immutability)
- Inject invalid objects (validation)
- Break the protocol (schema frozen)

### Threat Model

See [`THREAT-MODEL.md`](THREAT-MODEL.md) for detailed adversary analysis.

**Primary threats:**
1. Supply chain attacks (compromised dependencies)
2. Schema hash modification (trust collapse)
3. Credential compromise (operator accounts)
4. Fraudulent provenance claims (requires external verification)
5. DoS attacks (rate limiting mitigates)

---

## Security Invariants

These rules **MUST** always be true:

1. **Write-Once Immutability** — Objects never modified after ingestion
2. **Mandatory Validation** — All objects pass schema validation
3. **Deterministic Canonicalization** — Content digests reproducible
4. **Schema Hash Immutability** — Canonical hash never changes
5. **No Secrets in Repository** — Credentials never committed
6. **Signed Releases Only** — Production uses verified artifacts
7. **Audit Trail Completeness** — All state changes logged

**Violation of any invariant = CRITICAL security incident**

See [`SECURITY-MODEL.md`](SECURITY-MODEL.md) for enforcement details.

---

## Responsible Disclosure

We practice responsible disclosure:

### Our Commitments

- Acknowledge receipt within 48 hours
- Provide regular updates on fix progress
- Credit researchers in security advisory (if desired)
- Do not pursue legal action against good-faith researchers

### Your Responsibilities

- Give us reasonable time to fix (90 days for high/critical)
- Do not publicly disclose before fix is released
- Do not exploit the vulnerability beyond PoC
- Do not access/modify/delete user data
- Comply with applicable laws

---

## Bug Bounty

**Status:** Not yet established

We plan to launch a bug bounty program once:
- Production deployment is live
- Budget is allocated
- Scope is clearly defined

In the meantime, we appreciate responsible disclosure and will acknowledge contributors in our security advisories.

---

## Security Contacts

**Primary Contact:** security@arccodex.example (TO BE DESIGNATED)

**Backup Contact:** [TO BE DESIGNATED]

**PGP Key Fingerprint:** [TO BE PUBLISHED]

**Response Hours:** Monday-Friday, 9am-5pm UTC (emergencies handled 24/7)

---

## Incident Response

### If You Detect a Security Issue

1. **Stop** — Do not continue the activity that discovered it
2. **Preserve** — Keep evidence (logs, screenshots, commands)
3. **Report** — Email security contact immediately
4. **Wait** — Do not disclose publicly until fix is released

### Our Response Process

```
Report Received
    ↓
Acknowledge (48h)
    ↓
Triage & Assess (5 days)
    ↓
Develop Fix
    ↓
Security Advisory (draft)
    ↓
Release Fix
    ↓
Publish Advisory
    ↓
Post-Mortem (internal)
```

---

## Security Testing

### Regular Testing

- **CI Security Gates:** Every commit
- **Dependency Audits:** Weekly (automated)
- **Penetration Testing:** Annually (external)
- **Code Review:** All PRs (required)

### Scope

**In Scope:**
- Ingestion API
- Query API
- Operator portal
- CI/CD pipeline
- Release artifacts

**Out of Scope:**
- Physical security
- Social engineering
- Third-party services (GitHub, etc.)
- DoS attacks (rate limits handle this)

---

## Compliance

ARC is designed to comply with:

- **GDPR** — Data minimization, right to erasure (via metadata marking)
- **SOC 2** — Audit logging, access controls, monitoring
- **NIST 800-53** — Security control framework
- **ISO 27001** — Information security management

Full compliance documentation: [TO BE PUBLISHED]

---

## Security Changelog

### 2026-02-01 — Security Model Established

- ✅ 7 security invariants defined
- ✅ Threat model documented
- ✅ CI security gates implemented
- ✅ Secret scanning enabled
- ✅ Dependency auditing enabled

### Future Updates

Security updates will be documented here and in `CHANGELOG.md`.

---

## Questions?

**General Security Questions:** security@arccodex.example

**Vulnerability Reports:** Use reporting process above

**Documentation:** See [`SECURITY-MODEL.md`](SECURITY-MODEL.md) and [`THREAT-MODEL.md`](THREAT-MODEL.md)

---

**Last Updated:** 2026-02-01
**Next Review:** 2026-03-01 (or after security incident)

**This policy is part of ARC's constitutional security framework.**
