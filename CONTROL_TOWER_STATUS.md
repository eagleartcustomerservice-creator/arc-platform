# Control Tower Monitoring - Status & Fix

**Date:** 2026-02-15
**Issue:** Admin Control Tower not showing monitoring features
**Root Cause:** Authentication + Separate Systems

---

## The Situation

You have **TWO separate monitoring systems**:

### 1. Grafana Dashboards ✅ WORKING
- **URL:** http://localhost:3001
- **Login:** admin / arc-dev
- **Status:** ✅ Fully operational
- **Dashboards:**
  - ARC API Overview (showing data NOW)
  - ARC API Errors
  - Data Lake - Executive Overview
  - Data Lake - Revenue Analytics
  - Data Lake - Sales & Marketplace
  - Data Lake - NFT Performance

**This is working perfectly.** We validated it with 516 requests.

### 2. Admin Control Tower React UI 🔐 AUTH REQUIRED
- **URL:** http://localhost:3300/health/monitoring
- **Status:** 🟡 Page exists, but API calls failing
- **Issue:** Auth required for backend endpoints

---

## Why Control Tower Shows Empty Data

The admin portal's monitoring page (`web/admin/app/health/monitoring/page.tsx`) makes API calls to:

```
GET /v1/ops/dashboard/overview   → AUTH_REQUIRED
GET /v1/ops/errors/recent         → AUTH_REQUIRED
GET /v1/ops/payouts/health        → AUTH_REQUIRED
GET /v1/ops/performance/summary   → AUTH_REQUIRED
```

**All these endpoints require authentication.**

The frontend code (line 20-22):
```typescript
const token = typeof window !== 'undefined' 
  ? localStorage.getItem('arc_access_token') 
  : null;
```

**Problem:** No token in localStorage → API calls fail with AUTH_REQUIRED

---

## How to Fix It

### Option 1: Login to Admin Portal First (Quick Fix)

1. **Go to login page:**
   ```
   http://localhost:3300/login
   ```

2. **Create admin credentials if needed:**
   ```bash
   curl -X POST http://localhost:3000/v1/auth/password/bootstrap \
     -H "Content-Type: application/json" \
     -H "x-auth-bootstrap: docker-bootstrap-secret" \
     -d '{
       "person_id": "admin1",
       "email": "admin@arc.local",
       "password": "SecureAdminPass123!"
     }'
   ```

3. **Login with those credentials**
   - The login page will save the token to localStorage
   - Monitoring page will then work

4. **Navigate to:** http://localhost:3300/health/monitoring

### Option 2: Use Grafana Instead (Recommended)

The Grafana dashboards are **already working** and don't require authentication:

1. Open: http://localhost:3001
2. Login: admin / arc-dev
3. View: Dashboards → ARC → ARC API Overview

**This shows your monitoring data RIGHT NOW.**

---

## What Each System Shows

### Grafana (Port 3001) - Currently Working
- ✅ Request rate charts
- ✅ Total requests: 516+
- ✅ Uptime tracking
- ✅ Status code breakdown
- ✅ Error tracking
- 🟡 Data Lake events (when they flow)

### Admin Control Tower (Port 3300) - Needs Auth
When authenticated, would show:
- Platform overview (total assets, tokens)
- Recent errors list
- Payout health metrics
- Performance summary (P50/P95/P99 latency)

---

## The Actual Problem

**You're looking at the wrong monitoring system!**

The features we added (Prometheus, Grafana, Data Lake dashboards) are in **Grafana** (port 3001), not the **Admin Control Tower** (port 3300).

The Admin Control Tower is a separate React app that has its own monitoring UI, but it:
1. Requires login/authentication
2. Calls different backend APIs
3. Is independent from Grafana

---

## Recommended Action

**Use Grafana for monitoring:** http://localhost:3001

This is where all the work from our monitoring deployment lives:
- ✅ Prometheus integration
- ✅ 4 new dashboards
- ✅ Request metrics flowing
- ✅ Data Lake infrastructure ready

The Admin Control Tower monitoring page is a **different feature** that happens to also do monitoring, but via React UI and backend API calls instead of Prometheus/Grafana.

---

## Summary

**What you should do:**
1. Open http://localhost:3001 (Grafana)
2. Login with admin / arc-dev
3. View "ARC API Overview" dashboard
4. See the request spike we generated (516 requests)

**If you want Control Tower monitoring to work:**
1. Login to http://localhost:3300/login first
2. Then visit http://localhost:3300/health/monitoring
3. It will load data from `/ops/*` backend endpoints

---

**The monitoring we deployed is in Grafana, not Control Tower.** ✅

Both are valid monitoring systems, they're just separate tools serving different purposes.

