# ARC SECURITY MODEL

**Constitutional Framework for Trust Platform Security**

---

## Executive Summary

The ARC system is a **trust platform** for digital asset provenance. Its security posture must reflect the fact that it stores immutable claims about ownership, authenticity, and rights. A security failure isn't just a technical issue - it's a **trust collapse**.

This document establishes the security invariants, threat model, and control framework that govern all ARC operations.

**Status:** Active as of 2026-02-01
**Applies to:** All ARC components (schema, lake, operator portal, API)

---

## Security Philosophy

### Core Principle

**"Trust through verifiable immutability, not through access control."**

ARC's security model assumes:
- Adversaries will attempt to inject malicious data
- Operators may be compromised
- Infrastructure may be breached
- The schema and validation logic are the final defense

### Defense-in-Depth Layers

```
┌─────────────────────────────────────────┐
│  Layer 5: Audit & Monitoring            │  ← Detect breaches
├─────────────────────────────────────────┤
│  Layer 4: Access Control & Auth         │  ← Limit who can act
├─────────────────────────────────────────┤
│  Layer 3: Validation & Verification     │  ← Prevent bad data
├─────────────────────────────────────────┤
│  Layer 2: Immutability & Cryptography   │  ← Tamper evidence
├─────────────────────────────────────────┤
│  Layer 1: Schema & Protocol Freeze      │  ← Foundation of trust
└─────────────────────────────────────────┘
```

If an attacker bypasses Layer 4 (auth), they still can't:
- Modify ingested objects (Layer 2: immutability)
- Inject invalid objects (Layer 3: validation)
- Break the schema contract (Layer 1: frozen protocol)

---

## Security Invariants

### INVARIANT 1: Write-Once Immutability

**Rule:** Once an object is ingested, it MUST NOT be modifiable.

**Enforcement:**
- Filesystem permissions set to read-only (444)
- No update or delete endpoints in API
- Object store configured for WORM (Write-Once-Read-Many) mode
- Audit logs capture all access attempts

**Violation Impact:** CRITICAL (trust collapse)

**Test:**
```bash
# Attempt to modify an ingested object
chmod +w arc-lake-data/raw/2026/02/01/arc-meta-*.json
# Should fail or trigger alerts
```

---

### INVARIANT 2: Mandatory Validation

**Rule:** All objects MUST pass schema validation before ingestion.

**Enforcement:**
- `validator.py` executed before every `ingest.py` call
- API rejects invalid objects with 400 Bad Request
- CI gates prevent schema-breaking changes
- No "force" or "skip validation" flags exist

**Violation Impact:** CRITICAL (invalid data in lake)

**Test:**
```bash
# Attempt to ingest invalid object
python3 ingest.py invalid-object.json
# Should reject with clear error message
```

---

### INVARIANT 3: Deterministic Canonicalization

**Rule:** Content digest computation MUST be deterministic and reproducible.

**Enforcement:**
- JSON canonicalization uses sorted keys, no whitespace
- UTF-8 encoding enforced
- No locale-dependent operations
- Test suite verifies digest stability

**Violation Impact:** HIGH (digest mismatches break verification)

**Test:**
```bash
# Compute digest twice, compare
digest1=$(python3 -c "from ingest import ARCLakeIngestion; import json; obj=json.load(open('example-asset.json')); print(ARCLakeIngestion().compute_content_digest(obj))")
digest2=$(python3 -c "from ingest import ARCLakeIngestion; import json; obj=json.load(open('example-asset.json')); print(ARCLakeIngestion().compute_content_digest(obj))")
[[ "$digest1" == "$digest2" ]] || echo "FAIL: Non-deterministic digest"
```

---

### INVARIANT 4: Schema Hash Immutability

**Rule:** The canonical schema hash MUST NOT change once frozen.

**Enforcement:**
- `arc-meta-v1.sha256` committed to repo
- CI gate verifies hash matches on every build
- Governance process requires v2 for breaking changes
- Release artifacts include hash verification

**Violation Impact:** CRITICAL (protocol trust collapse)

**Test:**
```bash
# Verify canonical hash
expected="6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e"
actual=$(shasum -a 256 arc-meta-v1.c14n.json | awk '{print $1}')
[[ "$expected" == "$actual" ]] || echo "FAIL: Schema hash changed"
```

---

### INVARIANT 5: No Secrets in Repository

**Rule:** Cryptographic keys, API tokens, passwords MUST NOT be committed.

**Enforcement:**
- `.gitignore` blocks common secret patterns
- `gitleaks` scans every commit
- Pre-commit hooks reject secret patterns
- GitHub secret scanning enabled

**Violation Impact:** CRITICAL (credential exposure)

**Test:**
```bash
# Scan for secrets
gitleaks detect --source . --verbose
# Should find zero secrets
```

---

### INVARIANT 6: Signed Releases Only

**Rule:** Production deployments MUST use cryptographically signed releases.

**Enforcement:**
- GitHub Actions signs release artifacts
- Deployment scripts verify signatures
- Unsigned releases rejected by production
- Release keys stored in HSM or secure vault

**Violation Impact:** HIGH (supply chain attack)

**Test:**
```bash
# Verify release signature
cosign verify --key release-key.pub arc-release-v1.0.0.tar.gz
# Should verify successfully
```

---

### INVARIANT 7: Audit Trail Completeness

**Rule:** All state-changing operations MUST be logged.

**Enforcement:**
- Ingestion events logged with timestamp, operator, digest
- Query access logged (rate-limited to prevent log spam)
- Authentication events logged
- Log tampering detected via append-only store

**Violation Impact:** MEDIUM (forensic capability lost)

**Test:**
```bash
# Check audit log for ingestion event
grep "ingested" audit.log | grep "sha256:abc123..."
# Should find entry
```

---

## Assets to Protect

### Critical Assets (P0 - Loss = Trust Collapse)

1. **Schema Canonical Hash**
   - Location: `arc-meta-v1.sha256`, CI artifacts
   - Threat: Modification breaks all future validation
   - Control: Git immutability, CI verification, governance

2. **Ingested Objects**
   - Location: `arc-lake-data/raw/**/*.json`
   - Threat: Modification destroys provenance integrity
   - Control: Filesystem immutability, WORM storage, access logs

3. **Signing Keys (when implemented)**
   - Location: HSM, secure vault
   - Threat: Key compromise enables forgery
   - Control: HSM storage, key rotation, access audit

### High-Value Assets (P1 - Loss = Operational Impact)

4. **Index Data**
   - Location: `arc-lake-data/index/*.json`
   - Threat: Corruption breaks queries (but can rebuild)
   - Control: Regular rebuilds, integrity checks

5. **Operator Credentials**
   - Location: Authentication system
   - Threat: Unauthorized ingestion or deletion attempts
   - Control: MFA, session timeouts, IP whitelisting

6. **API Endpoints**
   - Location: Query API, ingestion API
   - Threat: DoS, data exfiltration, injection
   - Control: Rate limiting, input validation, WAF

### Medium-Value Assets (P2 - Loss = Inconvenience)

7. **Audit Logs**
   - Location: Centralized logging system
   - Threat: Tampering hides malicious activity
   - Control: Append-only storage, external backup

8. **Documentation**
   - Location: GitHub repo, published docs
   - Threat: Defacement, misinformation
   - Control: Branch protection, review process

---

## Threat Actors & Capabilities

### Actor 1: Malicious Submitter

**Motivation:** Inject fraudulent provenance claims

**Capabilities:**
- Can submit ARC objects to ingestion API
- May have basic programming skills
- No privileged access

**Attack Vectors:**
- Submit schema-valid but fraudulent objects
- Attempt to inject SQL/XSS in metadata fields
- Submit extremely large objects (DoS)
- Submit objects with malicious content digests

**Mitigations:**
- ✅ Mandatory schema validation (INVARIANT 2)
- ✅ Input sanitization
- ✅ File size limits
- ⚠️ Rate limiting (TO DO: Phase 5.3)
- ⚠️ Operator review workflow (TO DO: Phase 6)

---

### Actor 2: Compromised Operator Laptop

**Motivation:** Lateral movement to ARC infrastructure

**Capabilities:**
- Operator credentials and session tokens
- Can ingest objects
- May have local copies of lake data
- Potential malware on endpoint

**Attack Vectors:**
- Mass ingestion of spam objects
- Exfiltration of lake data
- Credential theft for persistence
- Ransomware targeting lake storage

**Mitigations:**
- ✅ Immutability prevents modification (INVARIANT 1)
- ✅ Validation prevents invalid objects (INVARIANT 2)
- ⚠️ MFA for authentication (TO DO: Phase 6)
- ⚠️ IP whitelisting (TO DO: deployment)
- ⚠️ Audit logging of all actions (TO DO: Phase 5.5)

---

### Actor 3: Insider Threat

**Motivation:** Sabotage, fraud, or competitive advantage

**Capabilities:**
- Legitimate operator access
- Knowledge of system architecture
- May have elevated privileges
- Trust relationship with organization

**Attack Vectors:**
- Ingest backdated or fabricated objects
- Attempt to delete objects (should fail)
- Exfiltrate sensitive metadata
- Collude with external actors

**Mitigations:**
- ✅ Immutability prevents deletion (INVARIANT 1)
- ✅ Audit trail captures all actions (INVARIANT 7)
- ✅ No delete operations exist
- ⚠️ Separation of duties (TO DO: RBAC in Phase 6)
- ⚠️ Mandatory review for high-value objects (TO DO)

---

### Actor 4: Supply Chain Attacker

**Motivation:** Inject malicious code into ARC system

**Capabilities:**
- Can compromise npm packages
- May compromise CI/CD pipeline
- Can submit malicious PRs
- May compromise developer machines

**Attack Vectors:**
- Trojanized dependencies
- Backdoored release artifacts
- Malicious commits merged to main
- Compromised signing keys

**Mitigations:**
- ✅ Lockfile integrity enforced
- ⚠️ npm audit in CI (TO DO: Phase 5.3)
- ⚠️ Dependency scanning (Dependabot)
- ⚠️ Branch protection + required reviews (TO DO: Phase 5.2)
- ⚠️ Signed commits (TO DO: optional hardening)
- ⚠️ Signed releases (TO DO: Phase 5.4)

---

### Actor 5: API Scraper / Data Harvester

**Motivation:** Mass-download registry data

**Capabilities:**
- Can query public API endpoints
- Scripted/automated access
- May use distributed IPs
- Not necessarily malicious (could be research)

**Attack Vectors:**
- Exhaust API rate limits (DoS)
- Exfiltrate all metadata
- Competitive intelligence gathering
- Bulk download for mirror sites

**Mitigations:**
- ✅ Read-only API (no mutation)
- ⚠️ Rate limiting per IP (TO DO: Phase 5.5)
- ⚠️ API authentication (TO DO: Phase 6)
- ⚠️ Query result pagination (exists, needs hardening)
- ⚠️ Monitoring for abnormal patterns (TO DO)

---

## Attack Surfaces

### Surface 1: Ingestion Endpoint

**Entry Points:**
- `ingest.py` CLI
- Future: Ingestion API endpoint
- Future: Batch upload UI

**Risks:**
- Invalid object injection
- Large file DoS
- Path traversal in filenames
- Malformed JSON crashes

**Controls:**
- ✅ Schema validation before ingestion
- ✅ Content digest verification
- ⚠️ File size limits (TO DO)
- ⚠️ Filename sanitization (TO DO)
- ⚠️ Rate limiting (TO DO)

---

### Surface 2: Query API

**Entry Points:**
- REST API endpoints (11 total)
- Future: GraphQL endpoint

**Risks:**
- SQL injection (not applicable - no SQL)
- NoSQL injection via filter params
- DoS via expensive queries
- Data exfiltration

**Controls:**
- ✅ Read-only operations only
- ✅ Parameterized queries (JSON files, not DB)
- ⚠️ Input validation on filters (TO DO)
- ⚠️ Query result limits (exists, needs audit)
- ⚠️ Rate limiting (TO DO)

---

### Surface 3: Filesystem / Object Storage

**Entry Points:**
- Direct filesystem access (local deployment)
- S3 API (cloud deployment)

**Risks:**
- Unauthorized read access
- Modification of ingested objects
- Deletion of objects
- Ransomware encryption

**Controls:**
- ✅ Read-only file permissions (444)
- ⚠️ WORM-enabled object storage (TO DO: cloud)
- ⚠️ Access logging (TO DO)
- ⚠️ Immutable backups (TO DO)

---

### Surface 4: CI/CD Pipeline

**Entry Points:**
- GitHub Actions workflows
- Dependency installation (npm, pip)
- Build artifacts

**Risks:**
- Malicious workflow injection
- Compromised dependencies
- Backdoored release artifacts
- Secret exfiltration from CI

**Controls:**
- ⚠️ Branch protection (TO DO: Phase 5.2)
- ⚠️ Required PR reviews (TO DO)
- ⚠️ Dependency pinning + audit (TO DO: Phase 5.3)
- ⚠️ Secret scanning (gitleaks) (TO DO: Phase 5.3)
- ⚠️ Signed releases (TO DO: Phase 5.4)

---

### Surface 5: Release Artifacts

**Entry Points:**
- GitHub releases
- Docker images
- npm packages (if published)

**Risks:**
- Unsigned releases (no integrity)
- Trojanized downloads
- Mirror site attacks
- Version confusion

**Controls:**
- ⚠️ Cryptographic signatures (TO DO: Phase 5.4)
- ⚠️ SBOM generation (TO DO: Phase 5.4)
- ⚠️ Checksum verification (TO DO)
- ⚠️ Secure distribution channel (TO DO)

---

## Security Controls Roadmap

### Phase 5.2: Repository Hardening ⚠️ IN PROGRESS

- [ ] Enable branch protection on `main`
- [ ] Require PR reviews (minimum 1)
- [ ] Add `SECURITY.md` and `CODEOWNERS`
- [ ] Update `.gitignore` for secrets patterns
- [ ] Add `gitleaks` pre-commit hook

### Phase 5.3: CI Gates ⚠️ IN PROGRESS

- [ ] GitHub Actions: Schema hash verification
- [ ] GitHub Actions: Schema validation tests
- [ ] GitHub Actions: `npm audit` / dependency checks
- [ ] GitHub Actions: `gitleaks` secret scanning
- [ ] Fail builds on any gate failure

### Phase 5.4: Artifact Integrity ⚠️ PLANNED

- [ ] Sign release artifacts (cosign or minisign)
- [ ] Generate SBOM for each release
- [ ] Publish checksums (SHA-256)
- [ ] Document verification process

### Phase 5.5: Deployment Hardening ⚠️ PLANNED

- [ ] Dockerize ARC kernel service
- [ ] Add `docker-compose.yml` for local dev
- [ ] Environment-based config (dev/stage/prod)
- [ ] Read-only mode enforcement in runtime
- [ ] Audit logging to external system

### Phase 6: Operator Portal Web UI ⚠️ PLANNED

- [ ] Authentication (OAuth/SSO)
- [ ] Role-based access control (operator/admin)
- [ ] Rate limiting on all endpoints
- [ ] Full audit log of actions
- [ ] Session management + timeouts

---

## Incident Response

### Security Incident Severity Levels

**P0 (Critical):**
- Schema hash modified
- Ingested object tampered
- Signing key compromised
- Mass unauthorized access

**Response:** Immediate shutdown, forensic investigation, public disclosure

**P1 (High):**
- Operator credentials compromised
- CI pipeline breach
- DoS attack ongoing
- Data exfiltration detected

**Response:** Revoke credentials, isolate systems, investigate, notify users

**P2 (Medium):**
- Failed ingestion attacks
- Rate limit violations
- Suspicious query patterns

**Response:** Monitor, block IPs, review logs, adjust controls

**P3 (Low):**
- Invalid object submission
- Failed authentication attempts
- Benign scanning activity

**Response:** Log, monitor trends, no immediate action

---

## Compliance & Legal

### Data Protection

**Personal Data:** ARC objects MAY contain personal data (creator names, locations, etc.)

**GDPR Implications:**
- Right to erasure conflicts with immutability
- Mitigation: Pseudonymization at ingestion
- Documentation: Privacy policy required

**CCPA Implications:**
- Data access requests supported via query API
- Deletion requests handled by marking objects (not deleting)

### Copyright & DMCA

**Takedown Requests:**
- ARC stores metadata, not content
- DMCA applies if objects contain copyrighted data
- Process: Mark object as "disputed" in metadata

### Export Control

**Cryptographic Code:**
- ARC uses SHA-256 and ECDSA (non-export-restricted)
- No strong encryption implemented yet
- Future: Review export restrictions if adding encryption

---

## Security Contacts

**Report Security Issues:**
- Email: [TO BE DESIGNATED]
- PGP Key: [TO BE PUBLISHED]
- Bug Bounty: [TO BE ESTABLISHED]

**Do NOT report security issues via public GitHub issues.**

---

## Review & Updates

**Review Frequency:** Quarterly
**Last Reviewed:** 2026-02-01
**Next Review:** 2026-05-01
**Owner:** ARC Core Team

**Trigger for Emergency Review:**
- Critical vulnerability discovered
- Major architecture change
- Regulatory requirement change
- Security incident (P0/P1)

---

## Appendix: Security Testing Checklist

### Pre-Release Security Checklist

- [ ] Schema hash verification passed
- [ ] Validation tests passed (100% coverage)
- [ ] No secrets in commits (gitleaks scan)
- [ ] Dependencies audited (`npm audit`)
- [ ] Release artifact signed
- [ ] SBOM generated
- [ ] Security advisory reviewed
- [ ] Penetration test completed (for major releases)

---

**Status:** Active
**Version:** 1.0.0
**Effective:** 2026-02-01

**This document is the control plane for all ARC security decisions.**
