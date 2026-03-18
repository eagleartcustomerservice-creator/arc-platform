# Tier-2 Features - Quick Deployment Checklist

**Use this checklist to track your deployment progress.**

---

## 📋 Phase 1: External Account Setup

### Persona (KYC/AML)
- [ ] Sign up at [withpersona.com/signup](https://withpersona.com/signup)
- [ ] Complete account verification
- [ ] Get API credentials:
  - [ ] `PERSONA_API_KEY=per_live_xxx`
  - [ ] `PERSONA_TEMPLATE_ID=itmpl_xxx`
  - [ ] `PERSONA_WEBHOOK_SECRET=whsec_xxx`
- [ ] Configure webhook URL: `https://your-domain.com/v1/ops/kyc/webhooks/persona`
- [ ] Select events: `inquiry.completed`, `inquiry.approved`, `inquiry.declined`

### Alchemy (Blockchain RPC)
- [ ] Sign up at [alchemy.com](https://www.alchemy.com)
- [ ] Create app → Polygon Mainnet
- [ ] Get credentials:
  - [ ] `POLYGON_RPC_URL=https://polygon-mainnet.g.alchemy.com/v2/YOUR_KEY`
- [ ] Test RPC connection

### OpenAI (AI/ML)
- [ ] Sign up at [platform.openai.com/signup](https://platform.openai.com/signup)
- [ ] Add payment method
- [ ] Set monthly budget: $50-100
- [ ] Get credentials:
  - [ ] `OPENAI_API_KEY=sk-proj-xxx`

---

## 📋 Phase 2: Operator Wallet Setup

### Create Wallet
- [ ] Generate private key: `openssl rand -hex 32`
- [ ] Save as OPERATOR_PRIVATE_KEY (KEEP SECRET!)
- [ ] Get wallet address using ethers.js
- [ ] Save as OPERATOR_ADDRESS

### Fund Wallet
- [ ] Send 1-2 MATIC to operator address
- [ ] Verify on polygonscan.com
- [ ] Confirm balance ≥ 1 MATIC

---

## 📋 Phase 3: Backend Deployment

### Build & Deploy
- [ ] Build backend: `npm run build:app`
- [ ] Create `.env.production` with all variables
- [ ] Deploy to production server
- [ ] Start server: `NODE_ENV=production npm start`
- [ ] Health check: `curl https://your-domain.com/health`

---

## 📋 Phase 4: Smart Contract Deployment

### Deploy Contracts
- [ ] Navigate to chain directory
- [ ] Verify env vars set
- [ ] Deploy: `npx hardhat run scripts/deploy.ts --network polygon`
- [ ] Save contract addresses

### Verify Contracts
- [ ] Verify CertificateRegistry on PolygonScan
- [ ] Verify ArcMasterworks on PolygonScan
- [ ] Verify ArcMinter on PolygonScan
- [ ] Update backend with contract addresses

---

## 📋 Phase 5: Verification Tests

### KYC Integration Test
- [ ] Create test user
- [ ] Initiate verification
- [ ] Check limits (should show $500)
- [ ] Complete verification in Persona
- [ ] Verify webhook received
- [ ] Check limits again (should show $10,000)

### Blockchain Integration Test
- [ ] Issue test certificate
- [ ] Check blockchain status
- [ ] Verify transaction on PolygonScan
- [ ] Wait 2 minutes, check confirmation
- [ ] Test public verification

### AI/ML Integration Test
- [ ] Upload test image
- [ ] Trigger vision analysis
- [ ] Check quality score (0.0-1.0)

---

## 📋 Phase 6: Monitoring Setup

### Database Queries
- [ ] Set up KYC metrics dashboard
- [ ] Set up blockchain metrics
- [ ] Set up AI/ML metrics

### Alerts
- [ ] Operator wallet balance monitor
- [ ] Persona webhook failure alerts
- [ ] Blockchain transaction stuck alerts
- [ ] AI/ML budget alerts

---

## 📋 Phase 7: Go-Live

### Pre-Launch Verification
- [ ] All environment variables set
- [ ] Smart contracts deployed and verified
- [ ] Backend deployed and running
- [ ] Health check passing
- [ ] All verification tests passing
- [ ] Monitoring active

### Launch
- [ ] Enable features for users
- [ ] Monitor for first 24 hours
- [ ] Check metrics daily for Week 1

### Week 1 Success Metrics
- [ ] KYC: 10+ verifications, >80% success
- [ ] Blockchain: 5+ certificates anchored, 100% confirmation
- [ ] AI/ML: 50+ quality scores, >0.7 average
- [ ] Costs: <$20 OpenAI, <$10 blockchain

---

**Total Estimated Time**: 2-4 hours
**Status**: ✅ All features ready for deployment

See TIER2_PRODUCTION_DEPLOYMENT.md for detailed instructions.
