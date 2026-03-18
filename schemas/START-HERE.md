# 🚀 START HERE

**Get ARC running in 30 seconds**

---

## Option 1: One-Command Setup (Recommended)

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
./install.sh
```

This will:
- ✅ Install `jsonschema`
- ✅ Create the data lake
- ✅ Ingest example asset
- ✅ Build indexes
- ✅ Validate everything

---

## Option 2: Manual Setup

### Step 1: Install jsonschema

```bash
pip3 install jsonschema
```

**If that fails, try:**
```bash
python3 -m pip install jsonschema
```

**Or:**
```bash
pip3 install --user jsonschema
```

### Step 2: Setup the data lake

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas/arc-lake
python3 ingest.py example-asset.json
python3 index_builder.py
```

### Step 3: Test it

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
python3 arc-portal/validator.py arc-lake/example-asset.json
```

**Expected output:**
```
✅ VALIDATION PASSED
```

---

## ✅ Quick Tests After Setup

**From the schemas directory:**

```bash
# Validate an asset
python3 arc-portal/validator.py arc-lake/example-asset.json

# Verify integrity (Screen 2)
python3 arc-portal/operator_cli.py verify arc-lake/example-asset.json

# View in registry (Screen 3)
python3 arc-portal/operator_cli.py registry arc:photo:2026:eagle:abstract-001

# Run full query demo
cd arc-lake && python3 test_query.py
```

---

## 🆘 Troubleshooting

### "jsonschema library not found"

Install it:
```bash
pip3 install jsonschema
```

### "Read-only file system: '/sessions'"

The files are already updated with correct paths. Make sure you have the latest version from the folder.

### "No such file or directory"

Make sure you're in the right directory:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/schemas
```

---

## 📖 Next Steps

Once everything is working:

1. **Read the docs:**
   - `QUICK-START.md` — Command reference
   - `ARC-META-V1-SPEC.md` — Schema specification
   - `outputs/ARC-SYSTEM-HARDENING-COMPLETE.md` — Full system report

2. **Try creating your own asset:**
   ```bash
   cp arc-lake/example-asset.json my-asset.json
   # Edit my-asset.json with your data
   python3 arc-portal/validator.py my-asset.json
   cd arc-lake && python3 ingest.py ../my-asset.json
   ```

3. **Explore the operator portal:**
   ```bash
   python3 arc-portal/operator_cli.py --help
   ```

---

## 🔒 Constitutional Hash

Verify the frozen schema:
```bash
shasum -a 256 arc-meta-v1.c14n.json
```

**Should output:**
```
6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

---

**That's it! You now have a fully operational ARC trust platform.** 🎉
