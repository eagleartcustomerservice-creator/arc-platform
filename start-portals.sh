#!/bin/bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$ROOT_DIR/web"
LOG_DIR="/tmp/arc-portals"
mkdir -p "$LOG_DIR"

PORTALS=(
  "marketplace|ARC Marketplace|3100"
  "artist-portal|ARC Creator|3200"
  "arc-portal|ARC Platform|3300"
  "public-portal|ARC Trust Portal|3400"
  "chroma-portal|Chroma Dashboard|3500"
  "admin|ARC Admin|3600"
  "eagle-portal|Eagle Portal|3700"
  "eagle-customer|Eagle Customer Portal|3800"
  "chroma|Chroma Studio|3900"
  "eagle-public|Eagle Public Portal|4000"
  "developer-portal|ARC Developer Portal|4100"
  "licensing-portal|ARC Licensing Portal|4200"
)

join_ports() {
  local first=true
  local list=""
  for entry in "${PORTALS[@]}"; do
    IFS='|' read -r _ _ port <<< "$entry"
    if [ "$first" = true ]; then
      list="$port"
      first=false
    else
      list="$list,$port"
    fi
  done
  echo "$list"
}

wait_for_port() {
  local port="$1"
  local retries="${2:-40}"
  while [ "$retries" -gt 0 ]; do
    if curl -s "http://localhost:$port" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
    retries=$((retries - 1))
  done
  return 1
}

echo "Starting ARC portal suite..."

echo "Stopping any existing processes on portal ports..."
PORT_LIST="$(join_ports)"
if pids=$(lsof -tiTCP:"$PORT_LIST" -sTCP:LISTEN 2>/dev/null); then
  if [ -n "$pids" ]; then
    kill $pids 2>/dev/null || true
    sleep 1
    if pids_left=$(lsof -tiTCP:"$PORT_LIST" -sTCP:LISTEN 2>/dev/null); then
      [ -n "$pids_left" ] && kill -9 $pids_left 2>/dev/null || true
    fi
  fi
fi

declare -a STARTED=()

echo "Launching portals..."
for entry in "${PORTALS[@]}"; do
  IFS='|' read -r dir label port <<< "$entry"
  log_file="$LOG_DIR/${dir}.log"

  echo "- $label on :$port"
  (
    cd "$WEB_DIR/$dir"
    npm run dev > "$log_file" 2>&1
  ) &

  STARTED+=("$dir|$label|$port|$!|$log_file")
done

echo "Waiting for readiness..."

echo
printf "%-24s %-8s %-10s %s\n" "Portal" "Port" "Status" "URL"
printf "%-24s %-8s %-10s %s\n" "------------------------" "--------" "----------" "--------------------------------"

for entry in "${STARTED[@]}"; do
  IFS='|' read -r dir label port pid log_file <<< "$entry"
  if wait_for_port "$port" 45; then
    printf "%-24s %-8s %-10s %s\n" "$label" "$port" "ready" "http://localhost:$port"
  else
    printf "%-24s %-8s %-10s %s\n" "$label" "$port" "pending" "http://localhost:$port"
  fi

done

echo
echo "Logs:"
for entry in "${STARTED[@]}"; do
  IFS='|' read -r dir label _ _ log_file <<< "$entry"
  printf "- %-24s tail -f %s\n" "$label" "$log_file"
done

echo
echo "To stop all running portal dev servers:"
echo "  lsof -tiTCP:$(join_ports) -sTCP:LISTEN | xargs kill"
