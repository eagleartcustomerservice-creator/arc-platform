#!/bin/bash

# ARC Platform Control Script
# Manages the entire platform: backend + 5 portals

set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Log files
LOG_DIR="$ROOT_DIR/logs"
mkdir -p "$LOG_DIR"

BACKEND_LOG="$LOG_DIR/backend.log"
CHROMA_LOG="$LOG_DIR/chroma-portal.log"
ARC_LOG="$LOG_DIR/arc-portal.log"
EAGLE_LOG="$LOG_DIR/eagle-portal.log"
MARKETPLACE_LOG="$LOG_DIR/marketplace.log"
ARTIST_LOG="$LOG_DIR/artist-portal.log"

# PID files
PID_DIR="$ROOT_DIR/pids"
mkdir -p "$PID_DIR"

BACKEND_PID="$PID_DIR/backend.pid"
CHROMA_PID="$PID_DIR/chroma.pid"
ARC_PID="$PID_DIR/arc.pid"
EAGLE_PID="$PID_DIR/eagle.pid"
MARKETPLACE_PID="$PID_DIR/marketplace.pid"
ARTIST_PID="$PID_DIR/artist.pid"

# Functions
log_info() {
    echo -e "${BLUE}ℹ${NC}  $1"
}

log_success() {
    echo -e "${GREEN}✓${NC}  $1"
}

log_error() {
    echo -e "${RED}✗${NC}  $1"
}

log_warning() {
    echo -e "${YELLOW}⚠${NC}  $1"
}

# Stop function
stop_service() {
    local name=$1
    local pid_file=$2

    if [ -f "$pid_file" ]; then
        local pid=$(cat "$pid_file")
        if ps -p "$pid" > /dev/null 2>&1; then
            log_info "Stopping $name (PID: $pid)..."
            kill "$pid" 2>/dev/null || true
            sleep 2

            # Force kill if still running
            if ps -p "$pid" > /dev/null 2>&1; then
                log_warning "Force killing $name..."
                kill -9 "$pid" 2>/dev/null || true
            fi

            log_success "$name stopped"
        fi
        rm -f "$pid_file"
    fi
}

# Stop all
stop_all() {
    log_info "Stopping ARC Platform..."
    echo ""

    stop_service "Backend API" "$BACKEND_PID"
    stop_service "CHROMA Portal" "$CHROMA_PID"
    stop_service "ARC Portal" "$ARC_PID"
    stop_service "EAGLE Portal" "$EAGLE_PID"
    stop_service "Marketplace" "$MARKETPLACE_PID"
    stop_service "Artist Portal" "$ARTIST_PID"

    # Clean up any remaining processes
    log_info "Cleaning up remaining processes..."
    pkill -f "node.*dist-app/server.js" 2>/dev/null || true
    pkill -f "next dev.*chroma-portal" 2>/dev/null || true
    pkill -f "next dev.*arc-portal" 2>/dev/null || true
    pkill -f "next dev.*eagle-portal" 2>/dev/null || true
    pkill -f "next dev.*marketplace" 2>/dev/null || true
    pkill -f "next dev.*artist-portal" 2>/dev/null || true

    sleep 2

    echo ""
    log_success "Platform stopped"
}

# Start backend
start_backend() {
    log_info "Starting Backend API..."

    # Build if needed
    if [ ! -d "dist-app" ]; then
        log_info "Building backend..."
        npm run build:app
    fi

    # Start backend
    PORT=3000 NODE_ENV=development node dist-app/server.js > "$BACKEND_LOG" 2>&1 &
    echo $! > "$BACKEND_PID"

    # Wait for health check
    log_info "Waiting for backend to be ready..."
    for i in {1..30}; do
        if curl -s http://localhost:3000/health > /dev/null 2>&1; then
            log_success "Backend API ready on port 3000"
            return 0
        fi
        sleep 1
    done

    log_error "Backend failed to start (check $BACKEND_LOG)"
    return 1
}

# Start portal
start_portal() {
    local name=$1
    local dir=$2
    local port=$3
    local pid_file=$4
    local log_file=$5

    log_info "Starting $name..."

    cd "web/$dir"
    npm run dev > "$log_file" 2>&1 &
    echo $! > "$pid_file"
    cd "$ROOT_DIR"

    # Wait for portal
    for i in {1..30}; do
        if curl -s "http://localhost:$port" > /dev/null 2>&1; then
            log_success "$name ready on port $port"
            return 0
        fi
        sleep 1
    done

    log_warning "$name may not be ready yet (port $port)"
}

# Start all
start_all() {
    log_info "Starting ARC Platform..."
    echo ""

    # Start backend first
    start_backend || exit 1

    echo ""
    log_info "Starting Frontend Portals..."
    echo ""

    # Start portals in parallel
    start_portal "CHROMA Portal" "chroma-portal" 3500 "$CHROMA_PID" "$CHROMA_LOG" &
    start_portal "ARC Portal" "arc-portal" 3300 "$ARC_PID" "$ARC_LOG" &
    start_portal "EAGLE Portal" "eagle-portal" 3600 "$EAGLE_PID" "$EAGLE_LOG" &
    start_portal "Marketplace" "marketplace" 3100 "$MARKETPLACE_PID" "$MARKETPLACE_LOG" &
    start_portal "Artist Portal" "artist-portal" 3200 "$ARTIST_PID" "$ARTIST_LOG" &

    # Wait for all portal starts to complete
    wait

    echo ""
    log_success "Platform started successfully!"
}

# Status check
status() {
    log_info "ARC Platform Status:"
    echo ""

    check_service() {
        local name=$1
        local port=$2
        local pid_file=$3

        if [ -f "$pid_file" ]; then
            local pid=$(cat "$pid_file")
            if ps -p "$pid" > /dev/null 2>&1; then
                if curl -s "http://localhost:$port" > /dev/null 2>&1; then
                    echo -e "${GREEN}✓${NC}  $name - Running (PID: $pid, Port: $port)"
                else
                    echo -e "${YELLOW}⚠${NC}  $name - Process running but port $port not responding"
                fi
            else
                echo -e "${RED}✗${NC}  $name - Not running (stale PID file)"
            fi
        else
            echo -e "${RED}✗${NC}  $name - Not running"
        fi
    }

    check_service "Backend API" 3000 "$BACKEND_PID"
    check_service "CHROMA Portal" 3500 "$CHROMA_PID"
    check_service "ARC Portal" 3300 "$ARC_PID"
    check_service "EAGLE Portal" 3600 "$EAGLE_PID"
    check_service "Marketplace" 3100 "$MARKETPLACE_PID"
    check_service "Artist Portal" 3200 "$ARTIST_PID"
}

# Restart
restart() {
    stop_all
    sleep 3
    start_all
}

# Logs
logs() {
    local service=$1

    case $service in
        backend)
            tail -f "$BACKEND_LOG"
            ;;
        chroma)
            tail -f "$CHROMA_LOG"
            ;;
        arc)
            tail -f "$ARC_LOG"
            ;;
        eagle)
            tail -f "$EAGLE_LOG"
            ;;
        marketplace)
            tail -f "$MARKETPLACE_LOG"
            ;;
        artist)
            tail -f "$ARTIST_LOG"
            ;;
        all)
            tail -f "$BACKEND_LOG" "$CHROMA_LOG" "$ARC_LOG" "$EAGLE_LOG" "$MARKETPLACE_LOG" "$ARTIST_LOG"
            ;;
        *)
            log_error "Unknown service: $service"
            echo "Available services: backend, chroma, arc, eagle, marketplace, artist, all"
            exit 1
            ;;
    esac
}

# URLs
urls() {
    echo ""
    log_info "ARC Platform URLs:"
    echo ""
    echo "  Backend API:     http://localhost:3000"
    echo "  API Docs:        http://localhost:3000/docs"
    echo "  Health Check:    http://localhost:3000/health"
    echo ""
    echo "  CHROMA Portal:   http://localhost:3500"
    echo "  ARC Portal:      http://localhost:3300"
    echo "  EAGLE Portal:    http://localhost:3600"
    echo "  Marketplace:     http://localhost:3100"
    echo "  Artist Portal:   http://localhost:3200"
    echo ""
}

# Main
case "${1:-}" in
    start)
        start_all
        urls
        ;;
    stop)
        stop_all
        ;;
    restart)
        restart
        urls
        ;;
    status)
        status
        ;;
    logs)
        logs "${2:-all}"
        ;;
    urls)
        urls
        ;;
    *)
        echo "ARC Platform Control"
        echo ""
        echo "Usage: $0 {start|stop|restart|status|logs|urls}"
        echo ""
        echo "Commands:"
        echo "  start    - Start all services (backend + 5 portals)"
        echo "  stop     - Stop all services"
        echo "  restart  - Restart all services"
        echo "  status   - Show status of all services"
        echo "  logs     - Tail logs (usage: logs [backend|chroma|arc|eagle|marketplace|artist|all])"
        echo "  urls     - Show all service URLs"
        echo ""
        exit 1
        ;;
esac
