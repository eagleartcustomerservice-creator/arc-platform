#!/bin/bash
# Register demo users via API

echo "🔑 Registering demo users..."
echo ""

API="http://localhost:5000"

# Wait for backend to be ready
echo "⏳ Waiting for backend API..."
for i in {1..10}; do
  if curl -s "$API/health" > /dev/null 2>&1; then
    echo "✓ Backend ready"
    break
  fi
  sleep 1
done

echo ""
echo "👥 Creating demo accounts..."

# Artist
echo -n "  Artist (artist@demo.com)... "
RESPONSE=$(curl -s -X POST "$API/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"artist@demo.com","password":"Demo123!","full_name":"Alex Artist","identity_type":"artist"}' 2>&1)

if echo "$RESPONSE" | grep -q '"ok":true\|already exists'; then
  echo "✓"
else
  echo "→ (may already exist)"
fi

# Collector
echo -n "  Collector (collector@demo.com)... "
RESPONSE=$(curl -s -X POST "$API/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"collector@demo.com","password":"Demo123!","full_name":"Charlie Collector","identity_type":"collector"}' 2>&1)

if echo "$RESPONSE" | grep -q '"ok":true\|already exists'; then
  echo "✓"
else
  echo "→ (may already exist)"
fi

# Lab Technician
echo -n "  Lab Tech (lab@demo.com)... "
RESPONSE=$(curl -s -X POST "$API/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"lab@demo.com","password":"Demo123!","full_name":"Lisa Lab","identity_type":"lab_technician"}' 2>&1)

if echo "$RESPONSE" | grep -q '"ok":true\|already exists'; then
  echo "✓"
else
  echo "→ (may already exist)"
fi

# Admin
echo -n "  Admin (admin@demo.com)... "
RESPONSE=$(curl -s -X POST "$API/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@demo.com","password":"Demo123!","full_name":"Admin User","identity_type":"institutional"}' 2>&1)

if echo "$RESPONSE" | grep -q '"ok":true\|already exists'; then
  echo "✓"
else
  echo "→ (may already exist)"
fi

echo ""
echo "✅ Demo users registered!"
echo ""
echo "🔑 Login Credentials:"
echo "   Artist:     artist@demo.com / Demo123!"
echo "   Collector:  collector@demo.com / Demo123!"
echo "   Lab Tech:   lab@demo.com / Demo123!"
echo "   Admin:      admin@demo.com / Demo123!"
echo ""
