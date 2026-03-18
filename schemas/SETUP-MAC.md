# ARC System Setup — macOS

**Quick setup guide for your Mac**

---

## Step 1: Install Python Dependency

The ARC system needs the `jsonschema` library. Install it:

```bash
pip3 install jsonschema
```

**If that doesn't work, try:**
```bash
python3 -m pip install jsonschema
```

**Or if you have homebrew:**
```bash
brew install python
python3 -m pip install jsonschema
```

---

## Step 2: Initialize the Data Lake

Navigate to the project folder:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
```

Create the data lake and ingest the example asset:
```bash
cd arc-lake
python3 ingest.py example-asset.json
```

Expected output:
```json
{
  "status": "ingested",
  "content_digest": "sha256:...",
  "storage_path": ".../arc-lake-data/raw/2026/02/01/arc-meta-....json",
  "ingested_at": "2026-02-01T...",
  "message": "Object successfully ingested into immutable storage"
}
```

---

## Step 3: Build Indexes

Still in the `arc-lake/` directory:
```bash
python3 index_builder.py
```

Expected output:
```
🔨 Building ARC Data Lake indexes...

✅ Indexing complete!
   Objects scanned: 1
   Objects indexed: 1

📊 Index files created:
   - assets.json (... bytes)
   - creators.json (... bytes)
   - licenses.json (... bytes)
   - keywords.json (... bytes)
```

---

## Step 4: Test Everything

### Test the Validator
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
python3 arc-portal/validator.py arc-lake/example-asset.json
```

**Expected:** ✅ VALIDATION PASSED

### Test Verification (Screen 2)
```bash
python3 arc-portal/operator_cli.py verify arc-lake/example-asset.json
```

**Shows:** Content digest, signature status, schema compliance

### Test Registry View (Screen 3)
```bash
python3 arc-portal/operator_cli.py registry arc:photo:2026:eagle:abstract-001
```

**Shows:** Provenance chain, rights, certification status

### Test Queries
```bash
cd arc-lake
python3 test_query.py
```

**Shows:** All query patterns and exit criteria verification

---

## ✅ Verification Checklist

After setup, you should be able to:

- [  ] Validate assets: `python3 arc-portal/validator.py arc-lake/example-asset.json`
- [  ] Verify integrity: `python3 arc-portal/operator_cli.py verify arc-lake/example-asset.json`
- [  ] View registry: `python3 arc-portal/operator_cli.py registry arc:photo:2026:eagle:abstract-001`
- [  ] Run queries: `cd arc-lake && python3 test_query.py`
- [  ] Check hash: `shasum -a 256 arc-meta-v1.c14n.json` → matches `6d15e232...`

---

## 🎯 Your First Workflow

### Ingest a New Asset

1. **Create your asset JSON** (use example-asset.json as template)
```bash
cp arc-lake/example-asset.json my-asset.json
open my-asset.json  # Edit with your data
```

2. **Validate it**
```bash
python3 arc-portal/validator.py my-asset.json
```

3. **Ingest if valid**
```bash
cd arc-lake
python3 ingest.py ../my-asset.json
```

4. **Rebuild indexes**
```bash
python3 index_builder.py
```

5. **View in registry**
```bash
cd ..
python3 arc-portal/operator_cli.py registry <your-asset-id>
```

---

## 📁 File Structure After Setup

```
schemas/
├── arc-lake/
│   ├── arc-lake-data/          # Created during setup
│   │   ├── raw/                # Immutable storage
│   │   │   └── 2026/02/01/
│   │   │       └── arc-meta-*.json
│   │   └── index/              # Queryable indexes
│   │       ├── assets.json
│   │       ├── creators.json
│   │       ├── licenses.json
│   │       ├── keywords.json
│   │       └── _stats.json
│   ├── ingest.py
│   ├── index_builder.py
│   ├── query_api.py
│   ├── test_query.py
│   └── example-asset.json
├── arc-portal/
│   ├── validator.py
│   └── operator_cli.py
└── arc-meta-v1.json
```

---

## 🔧 Troubleshooting

### "ModuleNotFoundError: No module named 'jsonschema'"

**Solution:**
```bash
pip3 install jsonschema
```

If that fails, you might need to use:
```bash
sudo pip3 install jsonschema
```

Or install to user directory:
```bash
pip3 install --user jsonschema
```

### "OSError: [Errno 30] Read-only file system"

This happens if the code tries to use VM paths. Make sure you're using the updated code files (which use relative paths).

**Solution:** The files should already be fixed. If you still see this, re-download the files.

### "No such file or directory: arc-meta-v1.json"

Make sure you're running commands from the correct directory:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
```

### Validator can't find schema

The validator looks for `arc-meta-v1.json` in the parent directory. Make sure you're running it from the project root:
```bash
# From schemas/ directory
python3 arc-portal/validator.py arc-lake/example-asset.json
```

---

## 🚀 You're Ready!

Once all checks pass, you have a fully operational ARC trust platform on your Mac!

**Next steps:**
- Read `outputs/ARC-SYSTEM-HARDENING-COMPLETE.md` for full system documentation
- Read `outputs/TOKEN-DEFERRAL-STRATEGY.md` for economic strategy
- Read `ARC-META-V1-SPEC.md` for schema specification

---

## 📞 Need Help?

Check these files:
- `QUICK-START.md` — Command reference
- `arc-lake/README.md` — Data lake documentation
- `arc-portal/README.md` — Operator portal guide
- `SCHEMA-GOVERNANCE.md` — Governance rules

---

**Constitutional Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`
