# ARC Platform - Portal URLs & Ports

## ✅ CORRECT PORTAL URLS

### Backend API
**URL**: http://localhost:5000  
**Docs**: http://localhost:5000/docs

---

### CHROMA Portal (Artists)
**URL**: http://localhost:3500 ✨  
**Login**: `artist@demo.com` / `Demo123!`

**Features**:
- Capture session workflow
- AI metadata extraction
- Quality scoring ✨ NEW
- Pricing configuration
- Revenue analytics

---

### ARC Portal (Collectors)
**URL**: http://localhost:3300 ✨  
**Login**: `collector@demo.com` / `Demo123!`

**Features**:
- Fractional marketplace
- KYC verification ✨
- NFT minting
- Blockchain certificates ✨
- Quality badges ✨
- Secondary trading

---

### EAGLE Portal (Lab)
**URL**: http://localhost:3600 ✨  
**Login**: `lab@demo.com` / `Demo123!`

**Features**:
- Print job queue
- QC checkpoint workflow
- AI defect detection ✨
- Preflight risk assessment ✨
- Optical precision capture

---

### Marketplace Portal (Public)
**URL**: http://localhost:3100  
**Login**: `collector@demo.com` / `Demo123!`

**Features**:
- Browse public listings
- Quality tier badges
- NFT gallery
- Fractional shares

---

## 🚀 Quick Launch

```bash
./launch-demo.sh
```

**Wait 10 seconds**, then visit the correct URLs above!

---

## 🔧 Manual Launch (If Needed)

**Backend**:
```bash
npm start
# Port 5000
```

**CHROMA**:
```bash
cd web/chroma-portal && npm run dev
# Port 3500
```

**ARC**:
```bash
cd web/arc-portal && npm run dev
# Port 3300
```

**EAGLE**:
```bash
cd web/eagle-portal && npm run dev
# Port 3600
```

**Marketplace**:
```bash
cd web/marketplace && npm run dev
# Port 3100
```

---

## ⚠️ Common Issues

### "Route not found" or 404 errors
- **Cause**: Portal is running but Next.js is still compiling
- **Fix**: Wait 10-15 seconds after launch, then refresh

### "Connection refused"
- **Cause**: Portal didn't start
- **Fix**: Check logs in `/tmp/arc-*.log` files

### "Cannot connect to server" (in portal)
- **Cause**: Backend API not running
- **Fix**: Start backend with `npm start`

### Wrong port showing Grafana or other service
- **Cause**: Port conflict with another service
- **Fix**: Kill conflicting process:
  ```bash
  lsof -ti:3300 | xargs kill -9  # For ARC portal
  lsof -ti:3500 | xargs kill -9  # For CHROMA portal
  ```

---

## 📋 Port Summary

| Service | Port | URL |
|---------|------|-----|
| Backend API | 5000 | http://localhost:5000 |
| CHROMA (Artists) | 3500 | http://localhost:3500 |
| ARC (Collectors) | 3300 | http://localhost:3300 |
| EAGLE (Lab) | 3600 | http://localhost:3600 |
| Marketplace | 3100 | http://localhost:3100 |

---

**All credentials**: Password is `Demo123!` for all accounts  
**Complete guide**: See PRODUCTION_DEMO_GUIDE.md
