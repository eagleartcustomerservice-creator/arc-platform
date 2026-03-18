#!/bin/bash
# ARC API Client Library
# Reusable functions for interacting with the ARC Core API

set -euo pipefail

# Configuration
API_BASE_URL="${API_BASE_URL:-http://127.0.0.1:3000}"
AUTH_TOKEN=""
PERSON_ID=""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
  echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
  echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warn() {
  echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
  echo -e "${RED}[ERROR]${NC} $1"
}

# Extract JSON value using jq
json_get() {
  echo "$1" | jq -r "$2"
}

# Generate authentication token
api_auth_token() {
  local person_id="$1"
  local caps_json="$2"

  log_info "Generating auth token for person: $person_id"

  local response=$(curl -s -X POST "$API_BASE_URL/auth/token" \
    -H "Content-Type: application/json" \
    -d "{
      \"person_id\": \"$person_id\",
      \"capabilities\": $caps_json
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Auth failed: $(json_get "$response" ".error")"
    return 1
  fi

  AUTH_TOKEN=$(json_get "$response" ".data.token")
  PERSON_ID="$person_id"
  log_success "Auth token generated"
  echo "$AUTH_TOKEN"
}

# Upload media file
api_media_upload() {
  local file_path="$1"

  log_info "Uploading media file: $(basename "$file_path")"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/media/upload" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -F "file=@$file_path")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Upload failed: $(json_get "$response" ".error")"
    return 1
  fi

  local file_id=$(json_get "$response" ".data.file_id")
  log_success "File uploaded: $file_id"
  echo "$file_id"
}

# Create master asset
api_master_create() {
  local title="$1"
  local description="$2"
  local creator_id="$3"

  log_info "Creating master asset: $title"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/master-assets" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"creator_person_id\": \"$creator_id\",
      \"title\": \"$title\",
      \"description\": \"$description\",
      \"medium\": \"Photography\",
      \"dimensions\": \"24x36 inches\",
      \"year_created\": 2026,
      \"edition_size\": 100
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Master creation failed: $(json_get "$response" ".error")"
    return 1
  fi

  local master_id=$(json_get "$response" ".data.master_id")
  log_success "Master asset created: $master_id"
  echo "$master_id"
}

# Attach media to master asset
api_media_attach() {
  local master_id="$1"
  local file_id="$2"
  local role="${3:-primary}"

  log_info "Attaching media to master: $master_id"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/master-assets/$master_id/attach-media" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"file_id\": \"$file_id\",
      \"role\": \"$role\"
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Media attachment failed: $(json_get "$response" ".error")"
    return 1
  fi

  log_success "Media attached to master"
  echo "attached"
}

# Create certification
api_cert_create() {
  local master_id="$1"
  local verifier_id="$2"

  log_info "Creating optical certification"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/certifications" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"master_id\": \"$master_id\",
      \"certification_type\": \"optical\",
      \"verified_by_person_id\": \"$verifier_id\",
      \"verification_notes\": \"Closed-loop test certification\"
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Certification failed: $(json_get "$response" ".error")"
    return 1
  fi

  local cert_id=$(json_get "$response" ".data.cert_id")
  log_success "Certification created: $cert_id"
  echo "$cert_id"
}

# Mark master as certified
api_master_certify() {
  local master_id="$1"

  log_info "Marking master as certified"

  local response=$(curl -s -X PATCH "$API_BASE_URL/ops/master-assets/$master_id/certify" \
    -H "Authorization: Bearer $AUTH_TOKEN")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Master certify failed: $(json_get "$response" ".error")"
    return 1
  fi

  log_success "Master marked as certified"
  echo "certified"
}

# Generate AI metadata
api_metadata_generate() {
  local master_id="$1"

  log_info "Generating AI metadata"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/arc-meta/$master_id/generate" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"model\": \"gpt-4\",
      \"custom_prompt\": \"Generate metadata for closed-loop test\"
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Metadata generation failed: $(json_get "$response" ".error")"
    return 1
  fi

  log_success "AI metadata generated"
  echo "generated"
}

# Create tokens (batch)
api_tokens_create() {
  local master_id="$1"
  local count="${2:-1}"

  log_info "Creating $count tokens"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/tokens/batch" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"master_id\": \"$master_id\",
      \"count\": $count,
      \"tier\": \"standard\"
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Token creation failed: $(json_get "$response" ".error")"
    return 1
  fi

  local token_id=$(json_get "$response" ".data.tokens[0].token_id")
  log_success "Created $count tokens, first: $token_id"
  echo "$token_id"
}

# Create listing
api_listing_create() {
  local token_id="$1"
  local seller_id="$2"
  local price="$3"

  log_info "Creating listing for token: $token_id"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/listings" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"token_id\": \"$token_id\",
      \"seller_person_id\": \"$seller_id\",
      \"list_price_usd\": $price
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Listing creation failed: $(json_get "$response" ".error")"
    return 1
  fi

  local listing_id=$(json_get "$response" ".data.listing_id")
  log_success "Listing created: $listing_id"
  echo "$listing_id"
}

# Calculate content fingerprint
api_archive_fingerprint() {
  local master_id="$1"

  log_info "Calculating content fingerprint"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/master-assets/$master_id/calculate-fingerprint" \
    -H "Authorization: Bearer $AUTH_TOKEN")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Fingerprint calculation failed: $(json_get "$response" ".error")"
    return 1
  fi

  local fingerprint=$(json_get "$response" ".data.content_fingerprint")
  log_success "Fingerprint calculated: ${fingerprint:0:16}..."
  echo "$fingerprint"
}

# Archive and lock master asset
api_archive_lock() {
  local master_id="$1"

  log_info "Archiving and locking master asset (IMMUTABLE)"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/master-assets/$master_id/archive" \
    -H "Authorization: Bearer $AUTH_TOKEN")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Archive failed: $(json_get "$response" ".error")"
    return 1
  fi

  log_success "Master asset archived and locked (immutable)"
  echo "archived"
}

# Manual settlement (skip Stripe for testing)
api_manual_settle() {
  local listing_id="$1"
  local buyer_id="$2"

  log_info "Manually settling order (test mode)"

  local response=$(curl -s -X POST "$API_BASE_URL/ops/marketplace/manual-settle" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"listing_id\": \"$listing_id\",
      \"buyer_person_id\": \"$buyer_id\",
      \"shipping_address\": {
        \"name\": \"Test Buyer\",
        \"line1\": \"123 Test St\",
        \"city\": \"San Francisco\",
        \"state\": \"CA\",
        \"postal_code\": \"94102\",
        \"country\": \"US\"
      },
      \"payment_reference\": \"manual:test:$(date +%s)\"
    }")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Manual settlement failed: $(json_get "$response" ".error")"
    return 1
  fi

  local order_id=$(json_get "$response" ".data.order_id")
  log_success "Order settled: $order_id"
  echo "$order_id"
}

# Get lab queue
api_lab_queue() {
  log_info "Fetching lab queue"

  local response=$(curl -s -X GET "$API_BASE_URL/lab/queue" \
    -H "Authorization: Bearer $AUTH_TOKEN")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Queue fetch failed: $(json_get "$response" ".error")"
    return 1
  fi

  echo "$response"
}

# Lab workflow step
api_lab_action() {
  local queue_id="$1"
  local action="$2"

  log_info "Lab action: $action for queue $queue_id"

  local response=$(curl -s -X POST "$API_BASE_URL/lab/queue/$queue_id/$action" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{}")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Lab action failed: $(json_get "$response" ".error")"
    return 1
  fi

  log_success "Lab action completed: $action"
  echo "done"
}

# Get financial transactions
api_financials_transactions() {
  local order_id="${1:-}"

  log_info "Fetching financial transactions"

  local url="$API_BASE_URL/ops/financials/transactions"
  if [[ -n "$order_id" ]]; then
    url="$url?order_id=$order_id"
  fi

  local response=$(curl -s -X GET "$url" \
    -H "Authorization: Bearer $AUTH_TOKEN")

  local ok=$(json_get "$response" ".ok")
  if [[ "$ok" != "true" ]]; then
    log_error "Transactions fetch failed: $(json_get "$response" ".error")"
    return 1
  fi

  echo "$response"
}

# Health check
api_health() {
  local response=$(curl -s -X GET "$API_BASE_URL/health")
  local ok=$(json_get "$response" ".ok")

  if [[ "$ok" == "true" ]]; then
    log_success "Server is healthy"
    return 0
  else
    log_error "Server is unhealthy"
    return 1
  fi
}
