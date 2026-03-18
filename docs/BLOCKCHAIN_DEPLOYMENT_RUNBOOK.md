# ARC Smart Contracts - Production Deployment Runbook

**Version**: 1.0.0
**Last Updated**: 2026-02-16
**Network**: Polygon Mainnet (Chain ID: 137)

---

## 📋 Pre-Deployment Checklist

### 1. Environment Setup

**Required Environment Variables**:
```bash
# RPC Configuration (with failover)
export POLYGON_RPC_URL="https://your-primary-rpc-url"
export POLYGON_RPC_FALLBACK_URLS="https://polygon-rpc.com,https://rpc-mainnet.maticvigil.com"
export BLOCKCHAIN_NETWORK="polygon"

# Wallet Configuration
export OPERATOR_WALLET_PRIVATE_KEY="0x..."  # CRITICAL: Keep secure!
export OPERATOR_WALLET_ADDRESS="0x..."

# Treasury Addresses
export PLATFORM_TREASURY_ADDRESS="0x..."  # Platform royalty receiver
export ARTIST_ADDRESS="0x..."  # Artist for royalty splitter

# Blockchain Features
export BLOCKCHAIN_ENABLED="true"
export BLOCKCHAIN_EVENT_LISTENER_ENABLED="true"
export WALLET_BALANCE_MONITOR_ENABLED="true"

# Event Listener Configuration
export BLOCKCHAIN_EVENT_POLL_INTERVAL="15000"  # 15 seconds
export BLOCKCHAIN_EVENT_START_BLOCK="0"  # Or specific block number
export BLOCKCHAIN_EVENT_BATCH_SIZE="1000"

# Wallet Balance Monitoring
export WALLET_BALANCE_CHECK_INTERVAL="3600000"  # 1 hour
export WALLET_BALANCE_ALERT_THRESHOLD="0.5"  # 0.5 MATIC
export WALLET_BALANCE_CRITICAL_THRESHOLD="0.1"  # 0.1 MATIC
```

### 2. Funding Requirements

**Operator Wallet Minimum Balance**:
- **Recommended**: 5 MATIC ($4.50 @ $0.90/MATIC)
- **Minimum**: 1 MATIC ($0.90)
- **Critical Alert**: < 0.5 MATIC
- **Emergency Alert**: < 0.1 MATIC

**Estimated Gas Costs** (Polygon Mainnet):
- Contract Deployment: ~0.01-0.05 MATIC per contract
- NFT Mint: ~0.001-0.005 MATIC per mint
- Certificate Anchor: ~0.001-0.003 MATIC per anchor
- Certificate Revoke: ~0.001-0.003 MATIC per revoke

### 3. Prerequisites

- [ ] Node.js 20 LTS installed
- [ ] Hardhat dependencies installed (`npm install`)
- [ ] Private key secured (use hardware wallet or KMS in production)
- [ ] RPC endpoints tested and responsive
- [ ] Platform treasury wallet created and secured
- [ ] Operator wallet funded with MATIC
- [ ] Deployment addresses documented

---

## 🚀 Deployment Steps

### Step 1: Deploy Contracts to Polygon Mainnet

```bash
# Navigate to project root
cd /path/to/arc-core

# Install dependencies (if not already done)
npm install

# Compile contracts
npx hardhat compile

# Run deployment script
npx hardhat run chain/scripts/deploy.ts --network polygon
```

**Expected Output**:
```
================================================================================
ARC SMART CONTRACT DEPLOYMENT
================================================================================

Deploying to network: polygon (chainId: 137)
Deployer address: 0x...
Deployer balance: 5.0 ETH

Configuration:
  Name: EFA-ARC Masterworks
  Symbol: ARCMW
  Default Royalty: 10%
  Admin: 0x...
  Default Royalty Receiver: 0x...

Deploying ArcMasterworks...
✅ ArcMasterworks deployed: 0x...

Deploying ArcMinter...
✅ ArcMinter deployed: 0x...

Granting MINTER_ROLE to ArcMinter...
✅ MINTER_ROLE granted

Deploying RoyaltySplitter...
✅ RoyaltySplitter deployed: 0x...

Deploying CertificateRegistry...
✅ CertificateRegistry deployed: 0x...

Granting ISSUER_ROLE and REVOKER_ROLE to deployer...
✅ Roles granted to deployer

================================================================================
DEPLOYMENT COMPLETE
================================================================================

Deployment info saved to: chain/deployments/polygon-137.json

Contract Addresses:
  ArcMasterworks: 0x...
  ArcMinter: 0x...
  RoyaltySplitter: 0x...
  CertificateRegistry: 0x...
```

**Deployment Artifacts**:
- Deployment details saved to: `chain/deployments/polygon-137.json`
- Retain this file for contract addresses and verification

---

### Step 2: Verify Contracts on PolygonScan

```bash
# Verify ArcMasterworks
npx hardhat verify --network polygon <MASTERWORKS_ADDRESS> \
  "EFA-ARC Masterworks" \
  "ARCMW" \
  <ADMIN_ADDRESS> \
  <ROYALTY_RECEIVER> \
  1000

# Verify ArcMinter
npx hardhat verify --network polygon <MINTER_ADDRESS> \
  <ADMIN_ADDRESS> \
  <MASTERWORKS_ADDRESS>

# Verify RoyaltySplitter (if deployed)
npx hardhat verify --network polygon <SPLITTER_ADDRESS> \
  "[<ARTIST_ADDRESS>, <PLATFORM_ADDRESS>]" \
  "[70, 30]"

# Verify CertificateRegistry
npx hardhat verify --network polygon <REGISTRY_ADDRESS>
```

**Verification Checklist**:
- [ ] ArcMasterworks verified on PolygonScan
- [ ] ArcMinter verified on PolygonScan
- [ ] RoyaltySplitter verified on PolygonScan (if deployed)
- [ ] CertificateRegistry verified on PolygonScan
- [ ] Contract source code visible on block explorer
- [ ] Contract ABIs available for frontend integration

---

### Step 3: Configure Backend

Update backend environment variables with deployed contract addresses:

```bash
# Contract Addresses (from deployment output)
export ARC_MASTERWORKS_ADDRESS="0x..."
export ARC_MINTER_ADDRESS="0x..."
export CERTIFICATE_REGISTRY_ADDRESS="0x..."
export ROYALTY_SPLITTER_ADDRESS="0x..."  # Optional

# Update platform config table (optional for database-driven config)
sqlite3 arc.db <<EOF
UPDATE platform_config SET config_value = '0x...' WHERE config_key = 'arc_masterworks_address';
UPDATE platform_config SET config_value = '0x...' WHERE config_key = 'arc_minter_address';
UPDATE platform_config SET config_value = '0x...' WHERE config_key = 'certificate_registry_address';
EOF
```

---

### Step 4: Grant Production Roles

**Grant OPERATOR_ROLE to Backend Service**:

```bash
# Using Hardhat console
npx hardhat console --network polygon

# In console:
const minter = await ethers.getContractAt("ArcMinter", "<MINTER_ADDRESS>");
const OPERATOR_ROLE = await minter.OPERATOR_ROLE();
await minter.grantRole(OPERATOR_ROLE, "<BACKEND_OPERATOR_ADDRESS>");
```

**Grant ISSUER_ROLE to Backend Certification Service**:

```bash
# Using Hardhat console
npx hardhat console --network polygon

# In console:
const registry = await ethers.getContractAt("CertificateRegistry", "<REGISTRY_ADDRESS>");
const ISSUER_ROLE = await registry.ISSUER_ROLE();
const REVOKER_ROLE = await registry.REVOKER_ROLE();
await registry.grantRole(ISSUER_ROLE, "<BACKEND_OPERATOR_ADDRESS>");
await registry.grantRole(REVOKER_ROLE, "<BACKEND_OPERATOR_ADDRESS>");
```

**Role Grant Checklist**:
- [ ] OPERATOR_ROLE granted to backend for NFT minting
- [ ] ISSUER_ROLE granted to backend for certificate anchoring
- [ ] REVOKER_ROLE granted to backend for certificate revocation
- [ ] Roles verified via PolygonScan (Read Contract → hasRole)

---

### Step 5: Start Backend Services

```bash
# Start backend with blockchain services enabled
npm start

# Expected log output:
# ✓ Blockchain event listener started
# ✓ Wallet balance monitor started
# ✓ NFT minting queue started
```

**Service Health Checks**:

```bash
# Check blockchain config
curl http://localhost:3000/v1/blockchain/config

# Check wallet balance
curl http://localhost:3000/v1/blockchain/wallet/balance

# Check RPC health
curl http://localhost:3000/v1/blockchain/health/rpc

# Check event processing stats
curl http://localhost:3000/v1/blockchain/health/events

# Check gas prices
curl http://localhost:3000/v1/blockchain/health/gas
```

---

### Step 6: Test Minting Flow

**Test NFT Mint** (via backend API):

```bash
# Initiate mint for a token
curl -X POST http://localhost:3000/v1/blockchain/mint/<TOKEN_ID> \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  -H "Content-Type: application/json"

# Check mint status
curl http://localhost:3000/v1/blockchain/status/<TOKEN_ID>

# Expected response:
# {
#   "ok": true,
#   "data": {
#     "enabled": true,
#     "status": {
#       "queue_id": "...",
#       "token_id": "...",
#       "state": "completed",
#       "nft_token_id": "1",
#       "tx_hash": "0x...",
#       ...
#     }
#   }
# }
```

**Verify on PolygonScan**:
1. Navigate to ArcMasterworks contract on PolygonScan
2. Go to "Events" tab
3. Verify `MasterworkMinted` event emitted
4. Check transaction details for gas usage

---

### Step 7: Test Certificate Anchoring

**Issue Certificate** (via backend API):

```bash
# Issue optical precision certificate
curl -X POST http://localhost:3000/v1/ops/certifications \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  -H "Content-Type: application/json" \
  -d '{
    "master_id": "master-123",
    "precision_level": "museum",
    ...
  }'

# Certificate will auto-anchor to blockchain if blockchain is enabled
```

**Verify Certificate on Blockchain**:

```bash
# Check blockchain status
curl http://localhost:3000/v1/ops/certifications/<CERT_ID>/blockchain-status

# Expected response:
# {
#   "ok": true,
#   "data": {
#     "anchored": true,
#     "tx_hash": "0x...",
#     "network": "polygon",
#     "anchored_at": "2026-02-16T...",
#     "confirmed": true
#   }
# }
```

**Verify on PolygonScan**:
1. Navigate to CertificateRegistry contract
2. Go to "Events" tab
3. Verify `CertificateAnchored` event emitted

---

## 🔍 Post-Deployment Verification

### 1. Contract Verification Checklist

- [ ] All contracts deployed successfully
- [ ] All contracts verified on PolygonScan
- [ ] Contract ownership transferred (if applicable)
- [ ] Roles granted to backend service
- [ ] Test mint successful
- [ ] Test certificate anchoring successful
- [ ] Event listener syncing events correctly
- [ ] Wallet balance monitor running

### 2. Monitor Dashboard

**Access Blockchain Monitoring Dashboard**:
```
https://admin.arc-platform.com/blockchain
```

**Key Metrics to Monitor**:
- **RPC Health**: All endpoints healthy with < 500ms latency
- **Event Processing**: Lag < 15 seconds
- **Wallet Balance**: > 0.5 MATIC (green), < 0.5 MATIC (yellow), < 0.1 MATIC (red)
- **Gas Prices**: Base fee < 100 gwei (typical for Polygon)
- **Queue Depth**: Pending mints < 10

### 3. Alert Configuration

**Alert Channels** (configured in observability.ts):
- **Critical Alerts**: Slack #arc-alerts-critical
- **Warning Alerts**: Slack #arc-alerts
- **Email**: ops@arc-platform.com

**Alert Conditions**:
- **Wallet Balance < 0.5 MATIC**: Warning
- **Wallet Balance < 0.1 MATIC**: Critical
- **RPC All Endpoints Down**: Critical
- **Event Processing Lag > 15 minutes**: Warning
- **Mint Backlog > 50**: Warning

---

## 🚨 Troubleshooting

### Issue: Contract Deployment Fails

**Symptoms**:
```
Error: insufficient funds for intrinsic transaction cost
```

**Resolution**:
1. Check operator wallet balance: `npx hardhat run chain/scripts/checkBalance.ts --network polygon`
2. Fund wallet with MATIC
3. Retry deployment

---

### Issue: Event Listener Not Syncing

**Symptoms**:
- `GET /blockchain/health/events` shows lag > 5 minutes
- No events in `blockchain_contract_events` table

**Resolution**:
1. Check RPC connectivity:
   ```bash
   curl -X POST $POLYGON_RPC_URL \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
   ```
2. Check event listener logs: `grep "blockchainEventListener" logs/app.log`
3. Verify contract addresses in environment variables
4. Restart event listener: `pm2 restart arc-backend`

---

### Issue: Wallet Balance Alerts Not Firing

**Symptoms**:
- Wallet balance < threshold but no alerts

**Resolution**:
1. Check wallet monitor logs: `grep "walletBalanceMonitor" logs/app.log`
2. Verify `WALLET_BALANCE_MONITOR_ENABLED=true`
3. Check alert rate limiting: `fireAlert()` has 1 alert/category/minute limit
4. Verify Slack webhook configuration

---

### Issue: RPC Failover Not Working

**Symptoms**:
- Primary RPC down, requests failing instead of using fallback

**Resolution**:
1. Verify `POLYGON_RPC_FALLBACK_URLS` is set
2. Check circuit breaker state (may be open after failures)
3. Manually test fallback RPC:
   ```bash
   curl -X POST <FALLBACK_RPC_URL> \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
   ```
4. Restart backend to reset circuit breaker

---

## 📊 Operational Metrics

### KPIs to Track

| Metric | Target | Critical Threshold |
|--------|--------|-------------------|
| Mint Success Rate | > 99% | < 95% |
| Certificate Anchor Success Rate | > 99% | < 95% |
| Event Processing Lag | < 5 min | > 15 min |
| Wallet Balance | > 1 MATIC | < 0.1 MATIC |
| RPC Latency | < 200ms | > 1000ms |
| Gas Cost per Mint | < 0.005 MATIC | > 0.02 MATIC |

### Monthly Review Checklist

- [ ] Review total gas spend vs. budget
- [ ] Analyze failed transactions (if any)
- [ ] Review wallet refill frequency
- [ ] Check contract upgrade needs
- [ ] Review event processing performance
- [ ] Update RPC endpoints if needed

---

## 🔐 Security Considerations

### Private Key Management

**CRITICAL**: Never commit private keys to source control!

**Best Practices**:
1. Use hardware wallet (Ledger/Trezor) for production deployments
2. Store operator private key in AWS Secrets Manager or HashiCorp Vault
3. Rotate operator wallet quarterly
4. Use multi-sig for admin operations
5. Monitor all transactions via PolygonScan

### Contract Upgrades

**Upgrade Path** (for future upgrades):
1. Deploy new contract version
2. Grant roles to new contract
3. Update backend config with new address
4. Migrate data (if needed)
5. Revoke roles from old contract
6. Archive old contract

**Note**: Current contracts are NOT upgradeable (transparent proxy pattern not used). Upgrades require redeployment.

---

## 📞 Incident Response

### Severity Levels

**P0 - Critical**:
- Wallet balance < 0.1 MATIC (minting halted)
- All RPC endpoints down
- Smart contract vulnerability discovered

**P1 - High**:
- Event listener down > 1 hour
- Wallet balance < 0.5 MATIC
- Mint queue backlog > 100

**P2 - Medium**:
- Single RPC endpoint down
- Event processing lag > 15 minutes
- Gas prices spiked > 2x normal

### Escalation Path

1. **Automated Alerts** → Slack #arc-alerts-critical
2. **On-Call Engineer** → Investigate within 15 minutes
3. **Platform Lead** → Escalate if resolution time > 1 hour
4. **CTO** → Escalate for P0 incidents

---

## 📝 Change Log

| Date | Version | Changes |
|------|---------|---------|
| 2026-02-16 | 1.0.0 | Initial runbook created |

---

## ✅ Deployment Sign-Off

**Deployment Date**: _______________
**Deployed By**: _______________
**Reviewed By**: _______________
**Mainnet Addresses Verified**: [ ]
**Monitoring Dashboards Active**: [ ]
**Alerts Configured**: [ ]
**Incident Response Plan Reviewed**: [ ]

---

**For Questions or Issues**:
- **Slack**: #arc-blockchain-ops
- **Email**: blockchain@arc-platform.com
- **On-Call**: PagerDuty rotation
