#!/bin/bash
# Start the ARC backend API

echo "🚀 Starting ARC Backend API..."
echo ""

# Force kill any existing backend processes
echo "🔍 Checking for existing processes..."
EXISTING=$(lsof -ti:5000 2>/dev/null)
if [ -n "$EXISTING" ]; then
    echo "   Killing existing process: $EXISTING"
    kill -9 $EXISTING 2>/dev/null
    sleep 2
fi

# Also kill by process name
pkill -9 -f "dev-api" 2>/dev/null
sleep 1

# Verify port is free
if lsof -Pi :5000 -sTCP:LISTEN -t >/dev/null 2>&1 ; then
    echo "   ❌ Port 5000 still in use after kill"
    echo "   Try manually: sudo lsof -ti:5000 | xargs sudo kill -9"
    exit 1
fi

echo "   ✓ Port 5000 is free"
echo ""

# Start backend in foreground so we can see errors
echo "📦 Starting backend (you'll see logs below)..."
echo "   Press Ctrl+C to stop"
echo "   Or run in background: npm run dev:api > /tmp/arc-backend.log 2>&1 &"
echo ""
echo "=========================================="
echo ""

npm run dev:api
