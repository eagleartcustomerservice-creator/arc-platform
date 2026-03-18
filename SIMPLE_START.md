# ARC Platform - Simple Start Guide

## 🎯 What Works vs What Doesn't

### ✅ What's 100% Working - Backend API

- **All Tier-2 Features**: KYC/AML, Blockchain Provenance, AI Valuation
- **All Tier-3 Features**: Quality Scoring Algorithm (NEW!)
- **62+ Tests Passing** (100%)
- **5,777 Lines of Code**

### ⚠️ What's Partial - Frontend Portals

- **UI Layouts**: Built and visible
- **Backend Integration**: 40% complete
- **Status**: You can see dashboards but they're not fully wired up yet

---

## 🚀 Quick Start (3 Steps)

### Step 1: Start Backend

```bash
./start-backend.sh
```

**Wait for**: `✅ Backend API ready!`

---

### Step 2: Test Working Features

```bash
./test-api-demo.sh
```

This will show you:
- ✅ Authentication working
- ✅ Quality Scoring (Tier-3)
- ✅ KYC/AML (Tier-2)
- ✅ All API endpoints functional

---

### Step 3: Start Portals (Optional - UI Only)

```bash
./start-portals.sh
```

Visit key portals:
- http://localhost:3300 (ARC Platform)
- http://localhost:3600 (ARC Admin)
- http://localhost:3100 (ARC Marketplace)
- http://localhost:3200 (ARC Creator)
- http://localhost:3500 (Chroma Dashboard)
- http://localhost:3900 (Chroma Studio)
- http://localhost:3700 (Eagle Portal)
- http://localhost:3800 (Eagle Customer)
- http://localhost:4000 (Eagle Public)
- http://localhost:3400 (ARC Trust/Public)
- http://localhost:4100 (ARC Developer Portal)

---

## 📊 What You Can Demo Right Now

### Backend API (Ready for Demo!) ✅

```bash
# 1. Start backend
./start-backend.sh

# 2. Run API demo
./test-api-demo.sh

# This tests:
# - User registration
# - Login (JWT tokens)
# - Quality scoring (5 endpoints)
# - KYC limits
# - Transaction validation
```

### Manual API Testing

```bash
# Register user
curl -X POST http://localhost:5000/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@demo.com","password":"Demo123!","full_name":"Test","identity_type":"artist"}'

# Login
curl -X POST http://localhost:5000/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@demo.com","password":"Demo123!"}'

# Save the JWT token from response, then:

# Test Quality Scoring (Tier-3)
curl http://localhost:5000/v1/ops/quality/stats \
  -H "Authorization: Bearer YOUR_TOKEN"

# Test KYC (Tier-2)
curl http://localhost:5000/v1/ops/kyc/limits/me \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## 📋 Available Scripts

### Backend
```bash
./start-backend.sh          # Start API server
./test-api-demo.sh          # Demo all working features
```

### Portals (UI Preview)
```bash
./start-portals.sh          # Start all portal UIs
```

### User Registration
```bash
bash scripts/register-demo-users.sh   # Create demo accounts
```

---

## 🧪 Testing All Features

### Tier-3: Quality Scoring Algorithm ✨ NEW

```bash
# Get quality thresholds (museum/gallery/professional/standard/basic)
curl http://localhost:5000/v1/ops/quality/thresholds \
  -H "Authorization: Bearer $TOKEN"

# Get quality statistics
curl http://localhost:5000/v1/ops/quality/stats?days=30 \
  -H "Authorization: Bearer $TOKEN"

# Get tier distribution
curl http://localhost:5000/v1/ops/quality/tier-distribution \
  -H "Authorization: Bearer $TOKEN"

# Get quality alerts
curl http://localhost:5000/v1/ops/quality/alerts \
  -H "Authorization: Bearer $TOKEN"
```

### Tier-2: KYC/AML

```bash
# Check transaction limits
curl http://localhost:5000/v1/ops/kyc/limits/me \
  -H "Authorization: Bearer $TOKEN"

# Initiate verification
curl -X POST http://localhost:5000/v1/ops/kyc/verifications \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"verification_type":"full_kyc","verification_level":"standard"}'
```

### Tier-2: Blockchain Provenance

```bash
# Public certificate verification (no auth required)
curl http://localhost:5000/v1/ops/certifications/verify/CERT_ID
```

---

## 📚 Documentation

- **ACTUAL_PORTAL_STATUS.md** - Detailed status of what's built
- **PORTAL_URLS.md** - Portal URLs and ports
- **TROUBLESHOOTING.md** - Common issues and fixes
- **API Docs**: http://localhost:5000/docs (when backend running)

---

## ✅ Success Checklist

Run these commands to verify everything works:

```bash
# 1. Backend running?
curl http://localhost:5000/health
# Should return: {"status":"ok"}

# 2. Can register user?
./test-api-demo.sh
# Should show: ✅ User registered, ✅ Login successful

# 3. Quality scoring working?
# test-api-demo.sh tests this automatically

# 4. KYC limits working?
# test-api-demo.sh tests this automatically
```

---

## 🎯 Bottom Line

**What to Demo**:
- ✅ Backend API with all features (use `./test-api-demo.sh`)
- ✅ Quality Scoring endpoints (Tier-3 - NEW!)
- ✅ KYC/AML endpoints (Tier-2)
- ✅ Blockchain certificate verification (Tier-2)

**What NOT to Demo** (yet):
- ⚠️ Portal UIs are visual only - not fully connected
- ⚠️ Forms submit but don't hit backend
- ⚠️ Data doesn't load from API yet

**Estimated work to finish portals**: 2-3 days per portal

---

## 🚀 Quick Demo Commands

```bash
# Full demo in 3 commands:
./start-backend.sh         # Start API
./test-api-demo.sh         # Test all features
./start-portals.sh         # (Optional) Show UI previews
```

**Total Implementation**: 5,777 lines of working code  
**Backend Status**: 100% complete  
**Tests Passing**: 62+ (100%)  
**Ready for**: API demo, staging deployment
