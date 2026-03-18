# ARC SYSTEM — QUICK START GUIDE

**Working commands for your Mac**

---

## 📁 File Locations

All ARC files are now in:
```
/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas/
```

**Directory Structure:**
```
schemas/
├── arc-meta-v1.json              # Schema files
├── arc-meta-v1.c14n.json
├── arc-meta-v1.sha256
├── SCHEMA-GOVERNANCE.md
├── VERSION-POLICY.md
├── ARC-META-V1-SPEC.md
├── CHANGELOG.md
├── arc-lake/                      # Data infrastructure
│   ├── ingest.py
│   ├── index_builder.py
│   ├── query_api.py
│   ├── test_query.py
│   ├── example-asset.json
│   └── README.md
├── arc-portal/                    # Operator tools
│   ├── validator.py
│   ├── operator_cli.py
│   └── README.md
└── outputs/                       # Strategy docs
    ├── TOKEN-DEFERRAL-STRATEGY.md
    └── ARC-SYSTEM-HARDENING-COMPLETE.md
```

---

## 🚀 Test the System (Copy & Paste These Commands)

**Open Terminal and navigate to the folder:**
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
```

### 1. Validate the Example Asset

```bash
python3 arc-portal/validator.py arc-lake/example-asset.json
```

**Expected output:**
```
✅ VALIDATION PASSED
```

---

### 2. Verify Asset Integrity (Screen 2)

```bash
python3 arc-portal/operator_cli.py verify arc-lake/example-asset.json
```

**Shows:**
- Content digest verification
- Signature status
- Schema compliance
- Full validation report

---

### 3. View Asset in Registry (Screen 3)

```bash
python3 arc-portal/operator_cli.py registry arc:photo:2026:eagle:abstract-001
```

**Shows:**
- Asset summary
- Provenance chain
- Rights & licensing
- Commercial status
- Certification status

---

### 4. Run Full Query Demonstration

```bash
cd arc-lake
python3 test_query.py
```

**Demonstrates:**
- Query by creator
- Query by license state
- Query by keywords
- All exit criteria verification

---

## 🔧 Core Workflows

### Ingest a New Asset

```bash
# From the schemas directory
python3 arc-portal/operator_cli.py ingest path/to/your-asset.json
```

This will:
1. Validate against schema
2. Ingest to data lake (if valid)
3. Store with content-addressed filename

---

### Rebuild Indexes

```bash
python3 arc-portal/operator_cli.py rebuild-index
```

Run this after ingesting new assets to update queryable indexes.

---

### Query the Data Lake

```bash
cd arc-lake

# Test all query patterns
python3 test_query.py

# Or access indexes directly
cat index/assets.json        # All assets
cat index/creators.json      # Assets by creator
cat index/licenses.json      # Assets by license state
cat index/keywords.json      # Assets by keyword
```

---

## 📊 View Documentation

```bash
# Schema specification
open ARC-META-V1-SPEC.md

# Governance rules
open SCHEMA-GOVERNANCE.md

# Token strategy
open outputs/TOKEN-DEFERRAL-STRATEGY.md

# Full completion report
open outputs/ARC-SYSTEM-HARDENING-COMPLETE.md

# Data lake docs
open arc-lake/README.md

# Operator portal docs
open arc-portal/README.md
```

---

## 🔍 Verify Constitutional Hash

```bash
# Compute hash and compare
shasum -a 256 arc-meta-v1.c14n.json

# Should output:
# 6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

---

## 🎯 Common Tasks

### Create Your Own Asset

1. Copy the example:
```bash
cp arc-lake/example-asset.json my-asset.json
```

2. Edit with your data:
```bash
open my-asset.json
```

3. Validate:
```bash
python3 arc-portal/validator.py my-asset.json
```

4. Ingest (if valid):
```bash
python3 arc-portal/operator_cli.py ingest my-asset.json
```

5. Rebuild index:
```bash
python3 arc-portal/operator_cli.py rebuild-index
```

6. View in registry:
```bash
python3 arc-portal/operator_cli.py registry <your-asset-id>
```

---

## 🔒 Constitutional Hash

```
sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

**This hash is law. Objects validated against it will validate forever.**

---

## 📋 All Commands at a Glance

```bash
# Navigate to project
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas

# Validation
python3 arc-portal/validator.py <file.json>

# Operator CLI
python3 arc-portal/operator_cli.py ingest <file.json>
python3 arc-portal/operator_cli.py verify <file.json>
python3 arc-portal/operator_cli.py registry <asset-id>
python3 arc-portal/operator_cli.py rebuild-index

# Query demo
cd arc-lake && python3 test_query.py

# Verify hash
shasum -a 256 arc-meta-v1.c14n.json
```

---

## ✅ Quick Test (Run This to Verify Everything Works)

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas && \
python3 arc-portal/validator.py arc-lake/example-asset.json && \
echo "\n✅ All systems operational!"
```

If you see "✅ VALIDATION PASSED" followed by "✅ All systems operational!", everything is working correctly!

---

## 🆘 Troubleshooting

**If you get "No such file or directory":**
- Make sure you're in `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas`
- Run: `ls` to see if `arc-lake/` and `arc-portal/` folders are there

**If you get Python import errors:**
- The code uses only Python standard library (no pip installs needed)
- Except `jsonschema` which should already be installed
- If needed: `pip3 install jsonschema`

**If you get "permission denied":**
- Run: `chmod +x arc-portal/*.py arc-lake/*.py`

---

**All files are now in your working directory. No VM paths needed!**
