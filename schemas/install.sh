#!/bin/bash
# ARC System - One-Command Setup for macOS

echo "🚀 ARC System Setup"
echo "==================="
echo ""

# Step 1: Install jsonschema
echo "📦 Step 1: Installing jsonschema..."
if pip3 install jsonschema 2>/dev/null; then
    echo "✅ jsonschema installed successfully"
elif python3 -m pip install jsonschema 2>/dev/null; then
    echo "✅ jsonschema installed successfully"
elif pip3 install --user jsonschema 2>/dev/null; then
    echo "✅ jsonschema installed successfully (user directory)"
else
    echo "❌ Failed to install jsonschema automatically"
    echo "   Please run manually: pip3 install jsonschema"
    exit 1
fi
echo ""

# Step 2: Create data lake and ingest example
echo "📁 Step 2: Creating data lake..."
cd arc-lake
python3 ingest.py example-asset.json > /dev/null 2>&1
if [ $? -eq 0 ]; then
    echo "✅ Example asset ingested"
else
    echo "⚠️  Could not ingest example asset (may already exist)"
fi
echo ""

# Step 3: Build indexes
echo "🔨 Step 3: Building indexes..."
python3 index_builder.py > /dev/null 2>&1
if [ $? -eq 0 ]; then
    echo "✅ Indexes built successfully"
else
    echo "❌ Failed to build indexes"
    exit 1
fi
echo ""

# Step 4: Validate
echo "🔍 Step 4: Validating setup..."
cd ..
python3 arc-portal/validator.py arc-lake/example-asset.json > /dev/null 2>&1
if [ $? -eq 0 ]; then
    echo "✅ Validation passed"
else
    echo "❌ Validation failed"
    exit 1
fi
echo ""

# Success!
echo "=" * 50
echo "✅ ARC System is ready!"
echo "=" * 50
echo ""
echo "Quick test:"
echo "  python3 arc-portal/validator.py arc-lake/example-asset.json"
echo ""
echo "Full demo:"
echo "  cd arc-lake && python3 test_query.py"
echo ""
echo "Documentation:"
echo "  open QUICK-START.md"
echo ""
