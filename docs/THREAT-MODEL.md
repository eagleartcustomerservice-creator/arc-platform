# ARC THREAT MODEL

**Adversary Analysis & Attack Mitigation Map**

---

## Quick Reference

**Purpose:** Tactical threat analysis for ARC trust platform
**Audience:** Security engineers, operators, auditors
**Status:** Active as of 2026-02-01

**Related Documents:**
- `SECURITY-MODEL.md` — Comprehensive security framework
- `SCHEMA-GOVERNANCE.md` — Protocol immutability rules
- `VERSION-POLICY.md` — Breaking change procedures

---

## Threat Matrix

| Threat Actor | Primary Motivation | Attack Vector | Impact | Mitigation Status |
|--------------|-------------------|---------------|---------|-------------------|
| Malicious Submitter | Inject fraud | Invalid objects | Medium | ✅ Schema validation |
| Compromised Operator | Lateral movement | Mass spam ingestion | High | ⚠️ Rate limiting needed |
| Insider Threat | Sabotage | Attempt deletion | Critical | ✅ Immutability enforced |
| Supply Chain Attacker | Code injection | Trojanized deps | Critical | ⚠️ CI gates needed |
| API Scraper | Data harvesting | Bulk queries | Low | ⚠️ Rate limits needed |

---

## Attack Trees

### Attack Goal 1: Inject Fraudulent Provenance

```
[Inject False Ownership Claim]
    ↓
    ├─ Bypass Schema Validation
    │   ├─ Submit malformed JSON
    │   │   └─ ✅ BLOCKED: Parser rejects
    │   ├─ Omit required fields
    │   │   └─ ✅ BLOCKED: Validator rejects
    │   └─ Use invalid enum values
    │       └─ ✅ BLOCKED: Validator rejects
    │
    ├─ Submit Valid but Fraudulent Object
    │   ├─ Claim ownership of others' work
    │   │   └─ ⚠️ POSSIBLE: Requires operator review
    │   ├─ Fabricate chain of custody
    │   │   └─ ⚠️ POSSIBLE: Requires cross-reference verification
    │   └─ Forge signature (if signed: true)
    │       └─ ⚠️ POSSIBLE: Signature verification not implemented
    │
    └─ Compromise Operator Credentials
        └─ Ingest objects on behalf of operator
            └─ ⚠️ POSSIBLE: MFA not yet required
```

**Risk Level:** HIGH
**Priority Mitigations:**
1. Implement cryptographic signature verification (Phase 6)
2. Add MFA for operators (Phase 6)
3. Operator review workflow for high-value assets (Phase 6)

---

### Attack Goal 2: Modify Ingested Object (Break Immutability)

```
[Modify Stored Object]
    ↓
    ├─ Direct Filesystem Modification
    │   ├─ chmod +w on file
    │   │   └─ ✅ BLOCKED: Requires root access
    │   ├─ Edit via sudo
    │   │   └─ ⚠️ POSSIBLE: If attacker has sudo
    │   └─ Ransomware encryption
    │       └─ ⚠️ POSSIBLE: Backup required
    │
    ├─ API Mutation Endpoint
    │   ├─ PUT /assets/{id}
    │   │   └─ ✅ BLOCKED: No mutation endpoints exist
    │   ├─ DELETE /assets/{id}
    │   │   └─ ✅ BLOCKED: No delete endpoints exist
    │   └─ PATCH /assets/{id}
    │       └─ ✅ BLOCKED: No mutation endpoints exist
    │
    ├─ Database Modification (future)
    │   └─ Direct SQL UPDATE
    │       └─ ⚠️ RISK: If DB used, needs WORM enforcement
    │
    └─ Replace Object Store Backend
        └─ Swap storage layer with tampered version
            └─ ⚠️ POSSIBLE: Requires infrastructure access
```

**Risk Level:** CRITICAL
**Priority Mitigations:**
1. ✅ Filesystem immutability (444 permissions)
2. ⚠️ WORM-enabled object storage for cloud deployments
3. ⚠️ Intrusion detection on storage layer
4. ⚠️ Regular integrity audits (digest verification)

---

### Attack Goal 3: Break Schema Trust (Modify Canonical Hash)

```
[Modify Schema Hash]
    ↓
    ├─ Edit arc-meta-v1.sha256 in Repo
    │   ├─ Direct commit to main
    │   │   └─ ⚠️ POSSIBLE: Branch protection not enabled
    │   ├─ Merge malicious PR
    │   │   └─ ⚠️ POSSIBLE: No required reviews
    │   └─ Compromise maintainer account
    │       └─ ⚠️ POSSIBLE: MFA not enforced
    │
    ├─ Modify CI Artifacts
    │   ├─ Tamper with release builds
    │   │   └─ ⚠️ POSSIBLE: Unsigned releases
    │   └─ Inject backdoor in CI workflow
    │       └─ ⚠️ POSSIBLE: No workflow protection
    │
    └─ Social Engineering
        └─ Convince maintainers to "fix" the hash
            └─ ⚠️ POSSIBLE: Governance process prevents
```

**Risk Level:** CRITICAL
**Priority Mitigations:**
1. ⚠️ Enable branch protection (Phase 5.2)
2. ⚠️ Require PR reviews (Phase 5.2)
3. ⚠️ CI gate: Verify schema hash on every build (Phase 5.3)
4. ⚠️ Signed releases (Phase 5.4)
5. ✅ Governance process documented

---

### Attack Goal 4: Exfiltrate Entire Registry

```
[Mass Data Exfiltration]
    ↓
    ├─ API Scraping
    │   ├─ Query all assets sequentially
    │   │   └─ ⚠️ POSSIBLE: No rate limiting
    │   ├─ Parallel queries from distributed IPs
    │   │   └─ ⚠️ POSSIBLE: No IP-based throttling
    │   └─ Exploit pagination to download all
    │       └─ ⚠️ POSSIBLE: Pagination exists but unlimited
    │
    ├─ Compromise Operator Account
    │   └─ Bulk download via authenticated access
    │       └─ ⚠️ POSSIBLE: No download limits
    │
    ├─ Direct Storage Access
    │   ├─ Copy /arc-lake-data/raw/ directory
    │   │   └─ ⚠️ POSSIBLE: If infrastructure compromised
    │   └─ S3 bucket enumeration
    │       └─ ⚠️ POSSIBLE: If bucket policy misconfigured
    │
    └─ Insider Exfiltration
        └─ Legitimate operator exports data
            └─ ⚠️ POSSIBLE: Audit log captures but doesn't prevent
```

**Risk Level:** MEDIUM
**Rationale:** Data is intended to be queryable; exfiltration isn't catastrophic
**Priority Mitigations:**
1. ⚠️ Rate limiting on API (Phase 5.5)
2. ⚠️ Audit logging of bulk queries (Phase 5.5)
3. ⚠️ Monitor for abnormal query patterns (Phase 6)
4. ⚠️ S3 bucket policy review (deployment)

---

### Attack Goal 5: Denial of Service

```
[DoS Attack]
    ↓
    ├─ Ingestion DoS
    │   ├─ Submit massive objects
    │   │   └─ ⚠️ POSSIBLE: No file size limit
    │   ├─ Submit high frequency
    │   │   └─ ⚠️ POSSIBLE: No rate limiting
    │   └─ Exhaust storage
    │       └─ ⚠️ POSSIBLE: No quota enforcement
    │
    ├─ Query DoS
    │   ├─ Expensive filter queries
    │   │   └─ ⚠️ POSSIBLE: No query complexity limits
    │   ├─ High-frequency requests
    │   │   └─ ⚠️ POSSIBLE: No rate limiting
    │   └─ Request massive result sets
    │       └─ ⚠️ POSSIBLE: Pagination helps but not enforced
    │
    └─ Infrastructure DoS
        └─ DDoS at network layer
            └─ ⚠️ POSSIBLE: Requires CDN/WAF (deployment)
```

**Risk Level:** MEDIUM
**Priority Mitigations:**
1. ⚠️ File size limits on ingestion (Phase 5.5)
2. ⚠️ Rate limiting (ingestion + queries) (Phase 5.5)
3. ⚠️ Storage quotas (deployment)
4. ⚠️ CDN/WAF for production (deployment)

---

## Threat Scenarios

### Scenario 1: Compromised Operator Laptop

**Setup:**
- Operator "Alice" uses her laptop to ingest assets
- Laptop infected with malware via phishing email
- Malware captures session tokens and credentials

**Attack Sequence:**
1. Malware exfiltrates Alice's credentials
2. Attacker authenticates as Alice from remote IP
3. Attacker ingests 10,000 spam objects
4. Attacker attempts to delete existing objects (fails - no delete endpoint)
5. Attacker downloads entire registry via API queries

**Impact:**
- ❌ Spam objects ingested (degrades data quality)
- ✅ No objects deleted (immutability holds)
- ❌ Registry exfiltrated (privacy breach)

**Detection:**
- Audit log shows bulk ingestion from unusual IP
- Alert triggered on ingestion rate anomaly

**Response:**
1. Revoke Alice's credentials immediately
2. Review ingested objects (manual or automated QA)
3. Mark spam objects in registry (don't delete)
4. Forensic analysis of malware
5. Reset Alice's account with MFA

**Mitigation Gaps:**
- ⚠️ No MFA (allows credential theft)
- ⚠️ No rate limiting (allows bulk ingestion)
- ⚠️ No IP whitelisting (allows remote access)

---

### Scenario 2: Supply Chain Attack via npm Package

**Setup:**
- ARC system uses `example-dep` npm package
- Attacker compromises `example-dep` maintainer account
- Malicious version 2.0.1 published with backdoor

**Attack Sequence:**
1. Dependabot creates PR to update `example-dep` to 2.0.1
2. CI runs (no security scanning)
3. Maintainer merges PR (unaware of backdoor)
4. Backdoored code executes in production
5. Exfiltrates signing keys (if present)
6. Injects malicious commit to modify schema hash

**Impact:**
- ❌ Signing keys stolen (if stored in code)
- ❌ Schema hash modified (trust collapse)
- ❌ Malicious code in production

**Detection:**
- `npm audit` would flag malicious package (if enabled)
- Unusual network traffic from server
- Schema hash mismatch in CI

**Response:**
1. Rollback to previous version immediately
2. Rotate signing keys
3. Forensic analysis of compromised package
4. Public security advisory

**Mitigation Gaps:**
- ⚠️ No npm audit in CI
- ⚠️ No dependency pinning enforcement
- ⚠️ No CI gate for schema hash verification

---

### Scenario 3: Insider Threat - Malicious Operator

**Setup:**
- Operator "Bob" is disgruntled
- Bob has legitimate operator credentials
- Bob wants to sabotage the registry

**Attack Sequence:**
1. Bob ingests fabricated objects claiming ownership of famous artworks
2. Bob attempts to delete legitimate objects (fails - no delete)
3. Bob attempts to modify schema hash (fails - governance)
4. Bob exfiltrates registry and shares with competitor

**Impact:**
- ❌ Fraudulent objects ingested
- ✅ No deletion possible (immutability)
- ✅ No schema modification (governance)
- ❌ Data exfiltrated (audit trail exists)

**Detection:**
- Audit log shows Bob's actions
- Fraudulent objects detected during review
- Unusual download patterns flagged

**Response:**
1. Revoke Bob's credentials
2. Review all objects Bob ingested
3. Mark fraudulent objects as "disputed"
4. Legal action if appropriate

**Mitigation Gaps:**
- ⚠️ No review workflow for high-value objects
- ⚠️ No separation of duties (Bob can ingest + approve)
- ⚠️ No real-time fraud detection

---

## Risk Assessment

### Current Risk Posture

| Risk Category | Likelihood | Impact | Overall Risk | Status |
|---------------|-----------|--------|--------------|---------|
| Invalid Object Injection | Low | Medium | **LOW** | ✅ Mitigated |
| Object Tampering | Low | Critical | **MEDIUM** | ✅ Mostly mitigated |
| Schema Hash Modification | Medium | Critical | **HIGH** | ⚠️ Needs CI gates |
| Credential Compromise | Medium | High | **HIGH** | ⚠️ Needs MFA |
| Supply Chain Attack | Medium | Critical | **HIGH** | ⚠️ Needs scanning |
| DoS Attack | Medium | Medium | **MEDIUM** | ⚠️ Needs rate limits |
| Data Exfiltration | High | Low | **MEDIUM** | ⚠️ Acceptable (public data) |

### Highest Priority Risks

**RISK 1: Supply Chain Attack (HIGH)**
- Likelihood: Medium
- Impact: Critical
- Mitigation: Phase 5.3 (CI gates) + Phase 5.4 (signed releases)

**RISK 2: Schema Hash Modification (HIGH)**
- Likelihood: Medium
- Impact: Critical
- Mitigation: Phase 5.2 (branch protection) + Phase 5.3 (CI verification)

**RISK 3: Credential Compromise (HIGH)**
- Likelihood: Medium
- Impact: High
- Mitigation: Phase 6 (MFA + RBAC)

---

## Mitigation Roadmap

### Immediate (Phase 5.2 - This Week)
- [ ] Enable GitHub branch protection
- [ ] Add `SECURITY.md` file
- [ ] Update `.gitignore` for secrets
- [ ] Add `gitleaks` configuration

### Short Term (Phase 5.3 - Next 2 Weeks)
- [ ] CI gate: Schema hash verification
- [ ] CI gate: `npm audit`
- [ ] CI gate: `gitleaks` secret scanning
- [ ] CI gate: Unit tests for validation

### Medium Term (Phase 5.4 - Next Month)
- [ ] Sign release artifacts
- [ ] Generate SBOM
- [ ] Publish checksums
- [ ] Document verification

### Long Term (Phase 5.5-6 - Next Quarter)
- [ ] Dockerize service
- [ ] Add rate limiting
- [ ] Implement MFA
- [ ] Build operator portal web UI
- [ ] RBAC implementation

---

## Residual Risks (Accepted)

### Risk: Data Exfiltration via API

**Rationale:** Registry data is intended to be queryable. Mass download isn't a security failure - it's expected use.

**Mitigation:** Rate limiting prevents abuse, but determined actors can still download over time.

**Acceptance Criteria:** Audit logging captures bulk queries; monitor for commercial scraping.

---

### Risk: Fraudulent Provenance Claims

**Rationale:** ARC cannot verify off-chain ownership. Bad actors can submit schema-valid but false claims.

**Mitigation:** Operator review workflow + community reporting + external verification.

**Acceptance Criteria:** Fraud detection is a process problem, not a technical one.

---

### Risk: Regulatory Takedown Requires "Deletion"

**Rationale:** GDPR/DMCA may require removing objects, but immutability prevents true deletion.

**Mitigation:** Mark objects as "deleted" or "disputed" in metadata; don't actually delete files.

**Acceptance Criteria:** Legal process documented; users informed of immutability.

---

## Security Testing Plan

### Penetration Testing Scope

**In Scope:**
- Ingestion API input validation
- Query API injection attacks
- Authentication bypass attempts
- Rate limiting effectiveness
- Filesystem access controls

**Out of Scope:**
- Physical security
- Social engineering
- Client-side vulnerabilities (browser)
- Third-party services (S3, etc.)

**Frequency:** Annually for major releases

---

## Compliance Mapping

| Requirement | Source | Status | Evidence |
|-------------|--------|--------|----------|
| Data Immutability | Internal | ✅ | Filesystem permissions, WORM |
| Access Logging | SOC 2 | ⚠️ | TO DO: Phase 5.5 |
| Encryption at Rest | PCI DSS | ⚠️ | TO DO: Deployment |
| Encryption in Transit | PCI DSS | ⚠️ | TO DO: HTTPS enforced |
| MFA Required | NIST 800-63 | ⚠️ | TO DO: Phase 6 |
| Signed Releases | Supply Chain | ⚠️ | TO DO: Phase 5.4 |

---

## Review & Updates

**Last Updated:** 2026-02-01
**Next Review:** 2026-03-01 (or after security incident)
**Owner:** Security Team

**Changelog:**
- 2026-02-01: Initial threat model created

---

## Quick Reference: Threat Response

| Alert | Severity | Response |
|-------|----------|----------|
| Schema hash mismatch | P0 | Immediate shutdown, rollback |
| Bulk ingestion detected | P1 | Revoke credentials, review objects |
| Invalid object submission | P3 | Log, monitor trends |
| Rate limit exceeded | P2 | Block IP, investigate |
| Unusual query pattern | P2 | Monitor, alert ops |

---

**This threat model informs all security decisions and testing priorities.**
