# Portal Launch Troubleshooting

## 🚀 Quick Fix - Clean Launch

```bash
# 1. Kill all existing processes
lsof -ti:5000,3100,3300,3500,3600 | xargs kill -9 2>/dev/null

# 2. Fresh launch
./launch-demo.sh

# 3. Wait 15-20 seconds for Next.js compilation

# 4. Visit portals:
#    - http://localhost:3500 (CHROMA)
#    - http://localhost:3300 (ARC)
#    - http://localhost:3600 (EAGLE)
```

---

## ❌ Common Issues & Solutions

### Issue: "Cannot find package 'bcrypt'"
**Fixed!** ✓ The new launch script uses API registration instead of bcrypt.

---

### Issue: Portal shows 404 "Route not found"
**Cause**: Next.js still compiling

**Solution**:
```bash
# Wait 15-20 seconds after launch
# Then refresh browser
```

**Check compilation status**:
```bash
# Watch CHROMA portal logs
tail -f /tmp/arc-chroma.log

# Should see: "✓ Ready in X ms"
```

---

### Issue: Portal shows blank page or errors
**Cause**: Next.js compilation failed

**Solution**:
```bash
# Check logs
tail -50 /tmp/arc-chroma.log
tail -50 /tmp/arc-arc.log
tail -50 /tmp/arc-eagle.log

# Kill and restart
lsof -ti:3500 | xargs kill -9
cd web/chroma-portal && npm run dev
```

---

### Issue: "Connection refused" in browser
**Cause**: Portal not running

**Solution**:
```bash
# Check what's running
lsof -i :3500  # CHROMA
lsof -i :3300  # ARC
lsof -i :3600  # EAGLE

# If nothing, start manually
cd web/chroma-portal && npm run dev -p 3500
```

---

### Issue: Backend not responding
**Cause**: Backend crashed or not started

**Solution**:
```bash
# Check backend
curl http://localhost:5000/health

# If fails, check logs
tail -50 /tmp/arc-backend.log

# Restart backend
npm start
```

---

### Issue: Login doesn't work
**Cause**: Demo users not created

**Solution**:
```bash
# Register users manually
bash scripts/register-demo-users.sh

# Or use API directly:
curl -X POST http://localhost:5000/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"artist@demo.com","password":"Demo123!","full_name":"Alex Artist","identity_type":"artist"}'
```

---

### Issue: Port already in use (Grafana on 3300)
**Cause**: Another service using the port

**Solution**:
```bash
# Kill the conflicting process
lsof -ti:3300 | xargs kill -9

# Then restart portal
cd web/arc-portal && npm run dev
```

---

## 📋 Verification Checklist

### Backend Running?
```bash
curl http://localhost:5000/health
# Should return: {"status":"ok"}
```

### Portals Compiled?
```bash
# CHROMA
tail -1 /tmp/arc-chroma.log
# Should see: "✓ Ready"

# ARC
tail -1 /tmp/arc-arc.log  
# Should see: "✓ Ready"

# EAGLE
tail -1 /tmp/arc-eagle.log
# Should see: "✓ Ready"
```

### Users Created?
```bash
curl -X POST http://localhost:5000/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"artist@demo.com","password":"Demo123!"}'
# Should return JWT token
```

---

## 🔧 Manual Launch (If Script Fails)

### Terminal 1 - Backend
```bash
npm start
```

### Terminal 2 - CHROMA
```bash
cd web/chroma-portal
npm run dev
# Opens on http://localhost:3500
```

### Terminal 3 - ARC
```bash
cd web/arc-portal
npm run dev
# Opens on http://localhost:3300
```

### Terminal 4 - EAGLE
```bash
cd web/eagle-portal
npm run dev
# Opens on http://localhost:3600
```

### Terminal 5 - Register Users
```bash
bash scripts/register-demo-users.sh
```

---

## 📊 Check What's Running

```bash
# All ports
lsof -i :5000,3100,3300,3500,3600

# Just backend
lsof -i :5000

# Just portals
lsof -i :3300,3500,3600
```

---

## 🆘 Nuclear Option - Full Reset

```bash
# 1. Kill everything
lsof -ti:5000,3100,3300,3500,3600 | xargs kill -9 2>/dev/null

# 2. Clear logs
rm /tmp/arc-*.log

# 3. Rebuild portals
cd web/chroma-portal && npm run build && cd ../..
cd web/arc-portal && npm run build && cd ../..
cd web/eagle-portal && npm run build && cd ../..

# 4. Fresh launch
./launch-demo.sh
```

---

## ✅ Success Indicators

When everything works, you should see:

**Browser** at http://localhost:3500:
- CHROMA login page
- After login: Dashboard with navigation menu

**Browser** at http://localhost:3300:
- ARC login page  
- After login: Marketplace listings

**Browser** at http://localhost:3600:
- EAGLE login page
- After login: Print job queue

**Logs** (`tail -f /tmp/arc-chroma.log`):
```
✓ Ready in 2.5s
```

---

## 📞 Still Not Working?

1. Check **PORTAL_URLS.md** for correct URLs
2. Run verification: `curl http://localhost:5000/health`
3. Check logs: `tail -50 /tmp/arc-*.log`
4. Try manual launch (see above)

---

**Quick Launch**: `./launch-demo.sh`  
**Login**: artist@demo.com / Demo123!  
**Ports**: 3500 (CHROMA), 3300 (ARC), 3600 (EAGLE)
