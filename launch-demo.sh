#!/bin/bash
# ARC Platform - Full Production Demo Launcher

set -e

echo "🚀 ARC Platform - Production Demo Launcher"
echo "=========================================="
echo ""

# Check if backend is already running
if lsof -Pi :5000 -sTCP:LISTEN -t >/dev/null 2>&1 ; then
    echo "⚠️  Backend already running on port 5000"
else
    echo "📦 Starting backend API..."
    npm start > /tmp/arc-backend.log 2>&1 &
    BACKEND_PID=$!
    echo "   Backend PID: $BACKEND_PID"
    echo "   Waiting for backend to start..."
    sleep 5
fi

# Check if backend is responding
if curl -s http://localhost:5000/health > /dev/null 2>&1; then
    echo "   ✓ Backend API ready"
else
    echo "   ⚠️  Backend not responding - check /tmp/arc-backend.log"
fi

echo ""
echo "🌱 Creating demo users..."
bash scripts/register-demo-users.sh

echo ""
echo "🎨 Launching portals..."
echo ""

# Kill any existing portal processes
lsof -ti:3500,3300,3600,3100 2>/dev/null | xargs kill -9 2>/dev/null || true

# Start CHROMA Portal (Artist) - Port 3500
echo "  → CHROMA Portal (Artists) starting on port 3500..."
cd web/chroma-portal && npm run dev > /tmp/arc-chroma.log 2>&1 &
CHROMA_PID=$!
cd ../..

# Start ARC Portal (Collectors) - Port 3300
echo "  → ARC Portal (Collectors) starting on port 3300..."
cd web/arc-portal && npm run dev > /tmp/arc-arc.log 2>&1 &
ARC_PID=$!
cd ../..

# Start EAGLE Portal (Lab) - Port 3600
echo "  → EAGLE Portal (Lab) starting on port 3600..."
cd web/eagle-portal && npm run dev > /tmp/arc-eagle.log 2>&1 &
EAGLE_PID=$!
cd ../..

# Start Marketplace Portal - Port 3100
echo "  → Marketplace Portal starting on port 3100..."
cd web/marketplace && npm run dev > /tmp/arc-marketplace.log 2>&1 &
MARKETPLACE_PID=$!
cd ../..

# Wait for Next.js to compile
echo ""
echo "⏳ Waiting for portals to compile (15 seconds)..."
sleep 15

echo ""
echo "=========================================="
echo "✅ All services launched!"
echo "=========================================="
echo ""
echo "🌐 Portal URLs:"
echo "  • Backend API:              http://localhost:5000"
echo "  • CHROMA (Artists):         http://localhost:3500 ✨"
echo "  • ARC (Collectors):         http://localhost:3300 ✨"  
echo "  • EAGLE (Lab):              http://localhost:3600 ✨"
echo "  • Marketplace (Public):     http://localhost:3100"
echo ""
echo "🔑 Demo Login Credentials:"
echo "  • artist@demo.com / Demo123!"
echo "  • collector@demo.com / Demo123!"
echo "  • lab@demo.com / Demo123!"
echo "  • admin@demo.com / Demo123!"
echo ""
echo "📝 Next Steps:"
echo "  1. Visit portal URLs above"
echo "  2. Login with credentials"
echo "  3. See PORTAL_URLS.md for feature guide"
echo ""
echo "📋 If portals show 404:"
echo "  - Wait 10 more seconds for Next.js compilation"
echo "  - Check logs: tail -f /tmp/arc-*.log"
echo "  - Refresh browser"
echo ""
echo "Press Ctrl+C to stop all services"
echo "=========================================="
echo ""

# Trap Ctrl+C and cleanup
cleanup() {
    echo ""
    echo "🛑 Stopping all services..."
    kill $BACKEND_PID $CHROMA_PID $ARC_PID $EAGLE_PID $MARKETPLACE_PID 2>/dev/null || true
    lsof -ti:3500,3300,3600,3100,5000 2>/dev/null | xargs kill -9 2>/dev/null || true
    echo "✓ All services stopped"
    exit 0
}

trap cleanup INT

# Wait for all background jobs
wait
