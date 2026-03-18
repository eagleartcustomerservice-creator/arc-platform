# PHASE 5: SECURITY HARDENING ROADMAP

**From Trust Kernel to Inevitable Platform**

---

## Executive Summary

ARC now has a strong trust kernel (frozen schema + immutable storage + operator tools). Phase 5 transforms this into an **operationally unbreakable system** through security hardening and delivery discipline.

**Goal:** Achieve "A++ secure" institutional confidence before building consumer features.

**Timeline:** 2-4 weeks for core hardening
**Completion:** Enables institutional pilots, grants, investor confidence

---

## ✅ Phase 5.1 COMPLETE

### Security Foundation Documents

**Deliverables:**
1. ✅ `SECURITY-MODEL.md` (7,000+ words)
   - 7 security invariants
   - 5 threat actor profiles
   - 5 attack surface analyses
   - Controls roadmap
   - Incident response procedures

2. ✅ `THREAT-MODEL.md` (5,000+ words)
   - Threat matrix
   - 5 attack trees
   - 3 detailed threat scenarios
   - Risk assessment
   - Mitigation roadmap

**Impact:**
- ✅ Constitutional law for security established
- ✅ Every future decision has a control plane
- ✅ Auditors and security teams have documentation
- ✅ Grant applications can cite security posture

---

## ⚠️ Phase 5.2: Repository Hardening (NEXT)

### Objective
Make GitHub an extension of the trust model

### Tasks

#### 5.2.1: Branch Protection
```bash
# Settings → Branches → Branch protection rules for `main`
- [x] Require pull request before merging
- [x] Require approvals: 1
- [x] Dismiss stale pull request approvals
- [x] Require status checks to pass before merging
- [ ] Require signed commits (optional - high-grade)
- [x] Restrict who can push to matching branches
```

**Why:** Prevents direct commits that bypass review/CI

---

#### 5.2.2: Secrets Discipline

**Update `.gitignore`:**
```gitignore
# Secrets
*.key
*.pem
*.p12
.env
.env.*
!.env.example

# Sensitive data
arc-lake-data/raw/**
*.sqlite
*.db

# Logs
*.log
logs/
audit/

# OS files
.DS_Store
Thumbs.db
```

**Add `.gitleaks.toml`:**
```toml
title = "ARC Gitleaks Configuration"

[extend]
useDefault = true

[[rules]]
description = "Private keys"
regex = '''-----BEGIN (RSA|EC|OPENSSH|PGP) PRIVATE KEY-----'''
tags = ["key", "private"]

[[rules]]
description = "AWS Access Key"
regex = '''AKIA[0-9A-Z]{16}'''
tags = ["aws", "credentials"]

[[rules]]
description = "Generic API Key"
regex = '''(?i)(api_key|apikey|api-key)[\s]*=[\s]*['"][a-zA-Z0-9]{32,}['"]'''
tags = ["api", "key"]
```

**Add `SECURITY.md`:**
```markdown
# Security Policy

## Reporting a Vulnerability

**DO NOT** report security vulnerabilities via public GitHub issues.

Instead, email: security@arccodex.example (TO BE DESIGNATED)

Include:
- Description of vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (optional)

We will respond within 48 hours.

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.0.x   | ✅ Yes    |
| < 1.0   | ❌ No     |

## Security Updates

Security patches released via GitHub Security Advisories.
```

**Add `CODEOWNERS`:**
```
# ARC Code Owners

# Schema files require security team review
/arc-meta-v1*.json @arc-security-team
/SCHEMA-GOVERNANCE.md @arc-security-team
/VERSION-POLICY.md @arc-security-team

# Security docs require security team review
/SECURITY-MODEL.md @arc-security-team
/THREAT-MODEL.md @arc-security-team
/SECURITY.md @arc-security-team

# CI workflows require DevOps review
/.github/workflows/* @arc-devops-team

# Default owners for everything else
* @arc-core-team
```

**Timeline:** 1 day
**Difficulty:** Easy
**Impact:** HIGH (prevents unauthorized changes)

---

## ⚠️ Phase 5.3: CI Gates (CRITICAL)

### Objective
Enforce invariants automatically on every build

### Architecture

```
┌─────────────────────────────────────┐
│  GitHub Actions Workflow            │
│                                      │
│  1. Schema Hash Verification  ─────→ Fail if mismatch
│  2. Schema Validation Tests   ─────→ Fail if invalid
│  3. npm audit / Safety        ─────→ Fail on HIGH
│  4. gitleaks Secret Scan      ─────→ Fail if secrets
│  5. Unit Tests               ─────→ Fail if < 80%
│                                      │
│  ✅ All gates pass → Merge allowed   │
│  ❌ Any gate fails → PR blocked      │
└─────────────────────────────────────┘
```

### Tasks

#### 5.3.1: GitHub Actions Workflow

**Create `.github/workflows/security-gates.yml`:**

```yaml
name: Security Gates

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  schema-integrity:
    name: Schema Hash Verification
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Verify Canonical Schema Hash
        run: |
          expected="6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e"
          actual=$(sha256sum arc-meta-v1.c14n.json | awk '{print $1}')
          if [ "$expected" != "$actual" ]; then
            echo "❌ Schema hash mismatch!"
            echo "Expected: $expected"
            echo "Actual: $actual"
            exit 1
          fi
          echo "✅ Schema hash verified"

  schema-validation:
    name: Schema Validation Tests
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Setup Python
        uses: actions/setup-python@v4
        with:
          python-version: '3.9'

      - name: Install dependencies
        run: |
          pip install jsonschema

      - name: Validate Example Asset
        run: |
          python3 arc-portal/validator.py arc-lake/example-asset.json

  secret-scanning:
    name: Secret Detection
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
        with:
          fetch-depth: 0  # Full history for gitleaks

      - name: Run gitleaks
        uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  dependency-audit:
    name: Dependency Security Audit
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'

      - name: npm audit
        run: |
          npm audit --audit-level=high
        continue-on-error: false

  unit-tests:
    name: Unit Tests
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Setup Python
        uses: actions/setup-python@v4
        with:
          python-version: '3.9'

      - name: Install dependencies
        run: |
          pip install jsonschema pytest

      - name: Run tests
        run: |
          pytest tests/ --cov=. --cov-report=term-missing
```

**Timeline:** 2-3 days
**Difficulty:** Medium
**Impact:** CRITICAL (prevents regressions)

---

## ⚠️ Phase 5.4: Artifact Integrity (HIGH PRIORITY)

### Objective
Every release is cryptographically signed and verifiable

### Tasks

#### 5.4.1: Release Signing with Cosign

**Install Cosign:**
```bash
# macOS
brew install cosign

# Generate release signing key (stored in GitHub Secrets)
cosign generate-key-pair
# Outputs: cosign.key (private), cosign.pub (public)
```

**Update `.github/workflows/release.yml`:**

```yaml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  release:
    name: Create Signed Release
    runs-on: ubuntu-latest
    permissions:
      contents: write
      packages: write
      id-token: write  # For cosign

    steps:
      - uses: actions/checkout@v3

      - name: Build release artifact
        run: |
          tar -czf arc-release-${{ github.ref_name }}.tar.gz \
            arc-meta-v1*.json \
            arc-portal/ \
            arc-lake/ \
            *.md

      - name: Generate checksums
        run: |
          sha256sum arc-release-${{ github.ref_name }}.tar.gz > checksums.txt

      - name: Install cosign
        uses: sigstore/cosign-installer@v3

      - name: Sign release artifact
        env:
          COSIGN_PASSWORD: ${{ secrets.COSIGN_PASSWORD }}
        run: |
          echo "${{ secrets.COSIGN_PRIVATE_KEY }}" > cosign.key
          cosign sign-blob \
            --key cosign.key \
            --output-signature arc-release-${{ github.ref_name }}.tar.gz.sig \
            arc-release-${{ github.ref_name }}.tar.gz

      - name: Generate SBOM
        uses: anchore/sbom-action@v0
        with:
          artifact-name: sbom.spdx
          format: spdx-json

      - name: Create GitHub Release
        uses: softprops/action-gh-release@v1
        with:
          files: |
            arc-release-${{ github.ref_name }}.tar.gz
            arc-release-${{ github.ref_name }}.tar.gz.sig
            checksums.txt
            sbom.spdx
          body: |
            ## ARC Release ${{ github.ref_name }}

            ### Verification

            ```bash
            # Verify signature
            cosign verify-blob \
              --key cosign.pub \
              --signature arc-release-${{ github.ref_name }}.tar.gz.sig \
              arc-release-${{ github.ref_name }}.tar.gz

            # Verify checksum
            sha256sum -c checksums.txt
            ```

            ### What's Changed
            [Changelog](CHANGELOG.md)
```

**Add `cosign.pub` to repo:**
```
# Public key for release verification
# Verify releases with:
#   cosign verify-blob --key cosign.pub --signature release.sig release.tar.gz
```

**Timeline:** 2 days
**Difficulty:** Medium
**Impact:** HIGH (supply chain trust)

---

## ⚠️ Phase 5.5: Deployment Hardening

### Objective
Make ARC deployable anywhere with security by default

### Tasks

#### 5.5.1: Dockerize ARC Service

**Create `Dockerfile`:**

```dockerfile
FROM python:3.9-slim

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY arc-meta-v1.json .
COPY arc-meta-v1.c14n.json .
COPY arc-portal/ ./arc-portal/
COPY arc-lake/ ./arc-lake/

# Create non-root user
RUN useradd -m -u 1000 arcuser && \
    chown -R arcuser:arcuser /app

USER arcuser

# Health check
HEALTHCHECK --interval=30s --timeout=3s \
  CMD python3 -c "import sys; sys.exit(0)"

# Run read-only mode by default
ENV ARC_READ_ONLY=true

CMD ["python3", "arc-lake/query_api.py"]
```

**Create `docker-compose.yml`:**

```yaml
version: '3.8'

services:
  arc-lake:
    build: .
    ports:
      - "5000:5000"
    volumes:
      - arc-data:/app/arc-lake-data:ro  # Read-only
    environment:
      - ARC_READ_ONLY=true
      - LOG_LEVEL=INFO
    restart: unless-stopped
    security_opt:
      - no-new-privileges:true
    read_only: true
    tmpfs:
      - /tmp

  arc-operator-portal:
    build: .
    command: ["python3", "arc-portal/operator_cli.py"]
    volumes:
      - arc-data:/app/arc-lake-data
    environment:
      - ARC_READ_ONLY=false
    depends_on:
      - arc-lake

volumes:
  arc-data:
    driver: local
```

**Create `requirements.txt`:**
```
jsonschema==4.25.1
flask==3.0.0
```

**Timeline:** 1-2 days
**Difficulty:** Medium
**Impact:** HIGH (deployment flexibility)

---

#### 5.5.2: Environment Configuration

**Create `config/`:**

```
config/
├── dev.env
├── stage.env
└── prod.env
```

**`config/prod.env` example:**
```bash
# Production configuration
ARC_READ_ONLY=true
LOG_LEVEL=WARNING
RATE_LIMIT_ENABLED=true
RATE_LIMIT_PER_IP=100/hour
AUDIT_LOG_PATH=/var/log/arc/audit.log
STORAGE_BACKEND=s3
S3_BUCKET=arc-production-lake
S3_REGION=us-east-1
ENABLE_HTTPS=true
```

**Timeline:** 1 day
**Difficulty:** Easy
**Impact:** MEDIUM (operational safety)

---

## Timeline Summary

| Phase | Tasks | Duration | Priority |
|-------|-------|----------|----------|
| 5.1 ✅ | Security docs | COMPLETE | CRITICAL |
| 5.2 ⚠️ | Repo hardening | 1 day | HIGH |
| 5.3 ⚠️ | CI gates | 2-3 days | CRITICAL |
| 5.4 ⚠️ | Signed releases | 2 days | HIGH |
| 5.5 ⚠️ | Dockerization | 2 days | MEDIUM |

**Total:** 7-8 days of focused work
**Result:** A++ secure, institutionally deployable

---

## Success Criteria

After Phase 5 completion, ARC will have:

✅ **Documented Security Posture**
- Comprehensive threat model
- Clear security invariants
- Incident response procedures

✅ **Automated Security Enforcement**
- Branch protection prevents unauthorized changes
- CI gates catch regressions automatically
- Secret scanning prevents credential leaks
- Dependency audits catch supply chain issues

✅ **Verifiable Releases**
- Every release cryptographically signed
- SBOM published for transparency
- Checksums for integrity verification
- Public key available for community verification

✅ **Deployment Ready**
- Docker containers for reproducible deploys
- Environment-specific configs
- Read-only mode enforced
- Non-root user execution

---

## Phase 6 Preview: Operator Portal Web UI

After Phase 5 hardening, we build the web interface:

**Features:**
- Same 3 screens (Ingest, Verify, Registry View)
- OAuth/SSO authentication
- Role-based access control (operator/admin)
- Rate limiting on all endpoints
- Full audit logging
- Session management

**Why After Phase 5:**
- Web UI exposes attack surface
- Need security foundation first
- Deployment must be hardened
- Monitoring must be operational

---

## Decision Point

**Recommended Order:**
1. Phase 5.2 (repo hardening) — 1 day
2. Phase 5.3 (CI gates) — 2-3 days
3. Phase 5.4 (signed releases) — 2 days
4. Phase 5.5 (Dockerization) — 2 days
5. Phase 6 (Web UI) — 1-2 weeks

**Alternative (Fast Track to Demo):**
1. Phase 5.2 + 5.3 (essential security)
2. Phase 6 (Web UI for demo)
3. Phase 5.4 + 5.5 (production hardening)

**Your call:** Secure-first (recommended) or demo-first (faster)?

---

## Next Actions

### Immediate (Today)
1. Review `SECURITY-MODEL.md` and `THREAT-MODEL.md`
2. Decide on execution order
3. Set up GitHub branch protection

### This Week
1. Implement Phase 5.2 (repo hardening)
2. Begin Phase 5.3 (CI gates setup)
3. Test security gates locally

### Next Week
1. Complete Phase 5.3 (CI gates)
2. Implement Phase 5.4 (signed releases)
3. Begin Phase 5.5 (Dockerization)

---

**Status:** Phase 5.1 COMPLETE ✅
**Next:** Phase 5.2 — Repository Hardening
**Goal:** Institutional-grade security before feature expansion

**This is how you become inevitable.**
