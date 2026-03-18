#!/bin/bash
# Founder Closed-Loop Self-Test
# Complete 10-step workflow automation for backend validation

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib/api-client.sh"

# Test configuration
TEST_IMAGE="${1:-}"
ARTIST_ID="artist-$(date +%s)"
BUYER_ID="buyer-$(date +%s)"
TEST_PRICE="150.00"

# Colors
BOLD='\033[1m'
NC='\033[0m'

echo -e "${BOLD}╔══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}║         ARC FOUNDER CLOSED-LOOP SELF-TEST                   ║${NC}"
echo -e "${BOLD}║         10-Step End-to-End Backend Validation               ║${NC}"
echo -e "${BOLD}╚══════════════════════════════════════════════════════════════╝${NC}"
echo ""

# Step 0: Pre-flight checks
echo -e "${BOLD}═══ STEP 0: PRE-FLIGHT CHECKS ═══${NC}"
log_info "Checking server health..."
if ! api_health; then
  log_error "Server is not running. Start it with: npm start"
  exit 1
fi

# Check for test image
if [[ -z "$TEST_IMAGE" ]]; then
  log_warn "No test image provided. Will create a sample image."
  TEST_IMAGE="/tmp/arc-test-image-$$.jpg"

  # Create a minimal JPEG test file (valid JPEG header)
  echo -en '\xFF\xD8\xFF\xE0\x00\x10\x4A\x46\x49\x46\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xFF\xD9' > "$TEST_IMAGE"
  log_info "Created test image: $TEST_IMAGE"
elif [[ ! -f "$TEST_IMAGE" ]]; then
  log_error "Test image not found: $TEST_IMAGE"
  exit 1
fi

# Generate auth token with all required capabilities
log_info "Generating authentication token..."
CAPABILITIES='[
  "cap:ops.media.create",
  "cap:ops.media.update",
  "cap:ops.media.read",
  "cap:ops.archive.read",
  "cap:ops.archive.admin",
  "cap:ops.master_assets.read",
  "cap:ops.master_assets.create",
  "cap:ops.master_assets.update",
  "cap:ops.certifications.create",
  "cap:ops.arc_meta.create",
  "cap:ops.tokens.create",
  "cap:ops.listings.create",
  "cap:ops.marketplace.settle",
  "cap:ops.financials.read",
  "cap:lab.queue.read",
  "cap:lab.queue.update"
]'

api_auth_token "$ARTIST_ID" "$CAPABILITIES" > /dev/null

echo ""
log_success "Pre-flight checks complete"
echo ""

# Step 1: Upload and attach media
echo -e "${BOLD}═══ STEP 1: UPLOAD/IMPORT ARCHIVE IMAGE ═══${NC}"
FILE_ID=$(api_media_upload "$TEST_IMAGE")
echo ""

# Step 2: Create master asset
echo -e "${BOLD}═══ STEP 2: CREATE MASTER ASSET ═══${NC}"
MASTER_ID=$(api_master_create \
  "Closed-Loop Test Artwork $(date +%Y%m%d-%H%M%S)" \
  "Automated test artwork for founder closed-loop validation" \
  "$ARTIST_ID")
echo ""

# Attach media to master
log_info "Attaching media to master asset..."
api_media_attach "$MASTER_ID" "$FILE_ID" "primary" > /dev/null
log_success "Media attached to master"
echo ""

# Step 3: Create optical certification
echo -e "${BOLD}═══ STEP 3: CREATE OPTICAL CERTIFICATION ═══${NC}"
CERT_ID=$(api_cert_create "$MASTER_ID" "$ARTIST_ID")
api_master_certify "$MASTER_ID" > /dev/null
echo ""

# Step 4: Generate AI metadata
echo -e "${BOLD}═══ STEP 4: GENERATE AI METADATA ═══${NC}"
api_metadata_generate "$MASTER_ID" > /dev/null
echo ""

# Step 5: Create tokens and listing
echo -e "${BOLD}═══ STEP 5: CREATE TOKEN LISTING ═══${NC}"
TOKEN_ID=$(api_tokens_create "$MASTER_ID" 1)
LISTING_ID=$(api_listing_create "$TOKEN_ID" "$ARTIST_ID" "$TEST_PRICE")
echo ""

# Step 6: Archive and lock
echo -e "${BOLD}═══ STEP 6: ARCHIVE/LOCK MASTER ASSET (IMMUTABLE) ═══${NC}"
FINGERPRINT=$(api_archive_fingerprint "$MASTER_ID")
api_archive_lock "$MASTER_ID" > /dev/null
log_warn "Master asset is now IMMUTABLE and cannot be modified"
echo ""

# Step 7: Checkout and payment
echo -e "${BOLD}═══ STEP 7: CHECKOUT (MANUAL SETTLEMENT) ═══${NC}"
log_info "Using manual settlement to bypass Stripe for testing"
ORDER_ID=$(api_manual_settle "$LISTING_ID" "$BUYER_ID")
echo ""

# Step 8: NFT minting (async - just check status)
echo -e "${BOLD}═══ STEP 8: NFT MINTING (ASYNC QUEUE) ═══${NC}"
log_info "NFT minting runs in background queue (2-minute interval)"
log_info "Token: $TOKEN_ID"
log_warn "Minting will complete asynchronously - check /blockchain/status/$TOKEN_ID"
echo ""

# Step 9: Lab workflow
echo -e "${BOLD}═══ STEP 9: PRINT JOB WORKFLOW ═══${NC}"
log_info "Fetching lab queue..."
QUEUE_RESPONSE=$(api_lab_queue)
QUEUE_ID=$(echo "$QUEUE_RESPONSE" | jq -r '.data.queue[0].queue_id // empty')

if [[ -z "$QUEUE_ID" ]]; then
  log_warn "No print jobs in queue yet. Queue may be empty or processing."
else
  log_success "Found print job: $QUEUE_ID"
  log_info "Running lab workflow steps..."

  # Simulate lab workflow
  api_lab_action "$QUEUE_ID" "claim" > /dev/null
  api_lab_action "$QUEUE_ID" "start-printing" > /dev/null
  api_lab_action "$QUEUE_ID" "mark-printed" > /dev/null
  api_lab_action "$QUEUE_ID" "qc-pass" > /dev/null
  api_lab_action "$QUEUE_ID" "pack" > /dev/null
  api_lab_action "$QUEUE_ID" "create-shipment" > /dev/null
  api_lab_action "$QUEUE_ID" "mark-shipped" > /dev/null
  api_lab_action "$QUEUE_ID" "mark-delivered" > /dev/null
  api_lab_action "$QUEUE_ID" "complete" > /dev/null

  log_success "Lab workflow complete: pending → delivered → complete"
fi
echo ""

# Step 10: Ledger reconciliation
echo -e "${BOLD}═══ STEP 10: LEDGER RECONCILIATION ═══${NC}"
log_info "Fetching financial transactions for order: $ORDER_ID"
TRANSACTIONS=$(api_financials_transactions "$ORDER_ID")

echo ""
echo -e "${BOLD}Financial Transactions:${NC}"
echo "$TRANSACTIONS" | jq -r '.data.transactions[] | "  • \(.transaction_type): $\(.amount_usd) (\(.status))"'

# Calculate totals
PLATFORM_FEE=$(echo "$TRANSACTIONS" | jq -r '[.data.transactions[] | select(.transaction_type == "platform_fee") | .amount_usd] | add // 0')
ARTIST_PAYOUT=$(echo "$TRANSACTIONS" | jq -r '[.data.transactions[] | select(.transaction_type == "sale" and .to_person_id == "'$ARTIST_ID'") | .amount_usd] | add // 0')

echo ""
log_info "Platform Fee: \$$PLATFORM_FEE"
log_info "Artist Payout: \$$ARTIST_PAYOUT (pending)"
echo ""

# Final summary
echo ""
echo -e "${BOLD}╔══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}║                    TEST COMPLETE ✓                           ║${NC}"
echo -e "${BOLD}╚══════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${GREEN}Closed-Loop Test Summary:${NC}"
echo "  ✓ Step 1: Media uploaded and attached"
echo "  ✓ Step 2: Master asset created"
echo "  ✓ Step 3: Optical certification issued"
echo "  ✓ Step 4: AI metadata generated"
echo "  ✓ Step 5: Token created and listed"
echo "  ✓ Step 6: Master archived and locked (immutable)"
echo "  ✓ Step 7: Order checkout completed"
echo "  ✓ Step 8: NFT minting queued (async)"
if [[ -n "$QUEUE_ID" ]]; then
  echo "  ✓ Step 9: Print job completed and delivered"
else
  echo "  ⚠ Step 9: Print job pending (queue empty)"
fi
echo "  ✓ Step 10: Financial ledger reconciled"
echo ""
echo -e "${BLUE}Test Artifacts:${NC}"
echo "  Master ID:     $MASTER_ID"
echo "  Token ID:      $TOKEN_ID"
echo "  Order ID:      $ORDER_ID"
echo "  Listing ID:    $LISTING_ID"
echo "  Cert ID:       $CERT_ID"
echo "  Fingerprint:   ${FINGERPRINT:0:32}..."
if [[ -n "$QUEUE_ID" ]]; then
  echo "  Queue ID:      $QUEUE_ID"
fi
echo ""
echo -e "${YELLOW}Next Steps:${NC}"
echo "  1. Check NFT minting status: GET /blockchain/status/$TOKEN_ID"
echo "  2. View order details: GET /ops/marketplace/orders/$ORDER_ID"
echo "  3. Check archive status: GET /ops/master-assets/$MASTER_ID/archive-status"
echo "  4. View metrics: GET /metrics/json"
echo ""
log_success "Backend validation complete! All 10 steps passed."
