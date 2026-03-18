# ARC Testing Scripts

CLI tools for testing the ARC backend API and running the Founder Closed-Loop validation.

## Prerequisites

- **Server Running**: `npm start` (default: http://127.0.0.1:3000)
- **Dependencies**: `jq`, `curl`, `bash`
- **Database**: Migrations applied (auto-runs on server start)

Install jq if needed:
```bash
# macOS
brew install jq

# Ubuntu/Debian
sudo apt-get install jq
```

## Quick Start

### Run Complete Closed-Loop Test

```bash
# Run with auto-generated test image
./scripts/closed-loop-test.sh

# Run with your own image
./scripts/closed-loop-test.sh /path/to/image.jpg
```

This script executes all 10 steps of the Founder Closed-Loop test:

1. ✅ Upload/Import archive image
2. ✅ Create master asset
3. ✅ Create optical certification
4. ✅ Generate AI metadata
5. ✅ Create token listing
6. ✅ Archive/lock master asset (immutable)
7. ✅ Checkout and payment (manual settlement)
8. ✅ NFT minting (async queue)
9. ✅ Print job workflow
10. ✅ Ledger reconciliation

**Expected Runtime**: ~30 seconds (excluding async minting)

## API Client Library

The `lib/api-client.sh` provides reusable functions for interacting with the ARC API.

### Usage Example

```bash
source scripts/lib/api-client.sh

# Set API base URL (optional, defaults to localhost:3000)
export API_BASE_URL="http://127.0.0.1:3000"

# Authenticate
ARTIST_ID="artist-123"
CAPABILITIES='["cap:ops.master_assets.create", "cap:ops.media.create"]'
api_auth_token "$ARTIST_ID" "$CAPABILITIES"

# Upload media
FILE_ID=$(api_media_upload "/path/to/image.jpg")

# Create master asset
MASTER_ID=$(api_master_create "Title" "Description" "$ARTIST_ID")

# Attach media
api_media_attach "$MASTER_ID" "$FILE_ID" "primary"
```

### Available Functions

**Authentication:**
- `api_auth_token <person_id> <capabilities_json>` - Generate auth token

**Media:**
- `api_media_upload <file_path>` - Upload media file
- `api_media_attach <master_id> <file_id> [role]` - Attach to master

**Master Assets:**
- `api_master_create <title> <description> <creator_id>` - Create master
- `api_master_certify <master_id>` - Mark as certified

**Certifications:**
- `api_cert_create <master_id> <verifier_id>` - Create certification

**Metadata:**
- `api_metadata_generate <master_id>` - Generate AI metadata

**Tokens & Listings:**
- `api_tokens_create <master_id> [count]` - Create tokens
- `api_listing_create <token_id> <seller_id> <price>` - Create listing

**Archive:**
- `api_archive_fingerprint <master_id>` - Calculate fingerprint
- `api_archive_lock <master_id>` - Lock (immutable)

**Marketplace:**
- `api_manual_settle <listing_id> <buyer_id>` - Manual settlement

**Lab:**
- `api_lab_queue` - Get print queue
- `api_lab_action <queue_id> <action>` - Execute lab step

**Financials:**
- `api_financials_transactions [order_id]` - Get transactions

**Utilities:**
- `api_health` - Health check
- `log_info <message>` - Info logging
- `log_success <message>` - Success logging
- `log_warn <message>` - Warning logging
- `log_error <message>` - Error logging
- `json_get <json> <jq_path>` - Extract JSON values

## Example: Custom Test Script

```bash
#!/bin/bash
source scripts/lib/api-client.sh

# Setup
ARTIST="artist-custom"
api_auth_token "$ARTIST" '[
  "cap:ops.master_assets.create",
  "cap:ops.media.create"
]'

# Upload and create
FILE_ID=$(api_media_upload "artwork.jpg")
MASTER_ID=$(api_master_create "My Artwork" "Test" "$ARTIST")
api_media_attach "$MASTER_ID" "$FILE_ID"

log_success "Created master: $MASTER_ID"
```

## Troubleshooting

### Server Not Running
```
[ERROR] Server is unhealthy
```
**Solution**: Start the server with `npm start`

### Authentication Failed
```
[ERROR] Auth failed: INVALID_PERSON_ID
```
**Solution**: Ensure person_id exists in database or use test IDs

### Permission Denied
```
[ERROR] Upload failed: FORBIDDEN
```
**Solution**: Add required capability to auth token

### jq Not Found
```
command not found: jq
```
**Solution**: Install jq (see Prerequisites)

### Database Not Initialized
```
[ERROR] Master creation failed: SQLITE_ERROR
```
**Solution**: Migrations run automatically on server start. Restart server.

## Environment Variables

- `API_BASE_URL` - API base URL (default: http://127.0.0.1:3000)

Example:
```bash
export API_BASE_URL="https://api.example.com"
./scripts/closed-loop-test.sh
```

## Testing in CI/CD

```bash
#!/bin/bash
set -e

# Start server in background
npm start &
SERVER_PID=$!

# Wait for health check
sleep 5

# Run tests
./scripts/closed-loop-test.sh

# Cleanup
kill $SERVER_PID
```

## Next Steps

After validating the backend with these scripts:

1. **Build Frontend** - Create UI for each workflow step
2. **Add E2E Tests** - Convert scripts to automated test suite
3. **Document APIs** - Generate OpenAPI spec
4. **Production Deploy** - Configure for production environment

## Support

For issues or questions:
1. Check server logs: `npm start`
2. Verify health endpoint: `curl http://127.0.0.1:3000/health`
3. Review API reference: `CLOSED_LOOP_API_REFERENCE.md`
