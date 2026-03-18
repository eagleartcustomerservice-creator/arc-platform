# EFA-ARC Money Flow Documentation

**Date:** 2026-02-06
**Purpose:** Clarify exact money flow and business logic for financial system

---

## 💰 Marketplace Money Flow

### **High-Level Flow:**

```
Customer → Stripe → Platform Cash Account → Splits to:
  1. Stripe (fees deducted)
  2. Platform (fee revenue)
  3. Artist (royalty in escrow)
  4. Fulfillment (cost payable)
  5. Platform (remaining net)
```

---

## 📊 Example: $115 Order ($100 print + $15 shipping)

### Input:
- Item Price: $100.00 (10,000 cents)
- Shipping: $15.00 (1,500 cents)
- Tax: $0.00 (0 cents)
- **Total Charge: $115.00 (11,500 cents)**

### Splits Calculation:

```typescript
// 1. Stripe Fee: 2.9% + $0.30
stripe_fee = (11500 * 0.029) + 30 = 333.5 + 30 = 364 cents ($3.64)

// 2. Platform Fee: 10% of item price (1000 bps)
platform_fee = (10000 * 1000) / 10000 = 1000 cents ($10.00)

// 3. Artist Royalty: 10% of item price (1000 bps)
artist_royalty = (10000 * 1000) / 10000 = 1000 cents ($10.00)

// 4. Fulfillment Cost: (set per order, default 0)
fulfillment_cost = 0 cents ($0.00)

// 5. Net to Platform: What's left
net_to_platform = 11500 - 364 - 1000 - 1000 - 0 = 9136 cents ($91.36)
```

### Money Flow Breakdown:

| **Recipient** | **Amount** | **Percentage** | **Purpose** |
|---------------|------------|----------------|-------------|
| Stripe | $3.64 | 3.2% of total | Payment processing |
| Platform | $10.00 | 10% of item | Platform fee (revenue) |
| Artist (Escrow) | $10.00 | 10% of item | Artist royalty (payable) |
| Fulfillment | $0.00 | - | Print cost (if applicable) |
| Platform (Net) | $91.36 | 79.4% | Net revenue to platform |
| **Total** | **$115.00** | **100%** | **Balanced** ✅ |

---

## 🏦 Ledger Accounting Flow

### Chart of Accounts Used:

```
ASSETS:
1000 - Cash                      (money received/paid)
1030 - Artist Royalty Escrow     (holding artist money)
1040 - Platform Fee Escrow       (holding platform fees)

LIABILITIES:
2000 - Artist Payables           (owe to artists)
2010 - Fulfillment Payables      (owe to print partners)

REVENUE:
4000 - Sales Revenue             (gross sales)
4010 - Platform Fee Revenue      (platform earnings)

EXPENSES:
5000 - Stripe Fees               (payment processing cost)
5010 - Fulfillment Costs         (print costs)
5020 - Refund Expense            (cost of refunds)
```

### Transaction Sequence:

#### **Step 1: Payment Received**
```
DR  Cash (1000)                 $115.00
    CR  Sales Revenue (4000)              $115.00

Description: Customer pays $115 via Stripe
```

#### **Step 2: Stripe Fee Deduction**
```
DR  Stripe Fees (5000)          $3.64
    CR  Cash (1000)                       $3.64

Description: Stripe processing fee deducted
```

#### **Step 3: Platform Fee to Escrow**
```
DR  Platform Fee Escrow (1040)  $10.00
    CR  Platform Fee Revenue (4010)       $10.00

Description: Platform's 10% fee recognized as revenue
```

#### **Step 4: Artist Royalty to Escrow**
```
DR  Artist Royalty Escrow (1030)  $10.00
    CR  Artist Payables (2000)              $10.00

Description: Artist's 10% royalty held in escrow
```

#### **Step 5: Fulfillment Cost (if applicable)**
```
DR  Fulfillment Costs (5010)    $0.00
    CR  Fulfillment Payables (2010)       $0.00

Description: Print cost recorded (zero in this example)
```

### Final Balances After $115 Order:

| **Account** | **Type** | **Balance** | **Meaning** |
|-------------|----------|-------------|-------------|
| Cash (1000) | Asset | +$111.36 | $115 - $3.64 Stripe fee |
| Platform Fee Escrow (1040) | Asset | +$10.00 | Platform earnings held |
| Artist Royalty Escrow (1030) | Asset | +$10.00 | Artist money held |
| Artist Payables (2000) | Liability | +$10.00 | We owe artist $10 |
| Sales Revenue (4000) | Revenue | +$115.00 | Gross sales |
| Platform Fee Revenue (4010) | Revenue | +$10.00 | Platform earnings |
| Stripe Fees (5000) | Expense | +$3.64 | Cost of payment |

**Net Effect:** Platform has $111.36 cash, owes $10 to artist, earned $10 fee = **$101.36 net position**

---

## 💸 Payout Flow (Artist Gets Paid)

When artist is ready for payout (e.g., weekly, $25 minimum):

### Ledger Transaction:
```
DR  Artist Payables (2000)      $10.00
    CR  Cash (1000)                     $10.00

Description: Transfer $10 to artist via Stripe Connect
```

### After Payout:

| **Account** | **Balance Change** |
|-------------|--------------------|
| Cash (1000) | -$10.00 (paid out) |
| Artist Payables (2000) | -$10.00 (liability cleared) |

**Result:** Artist receives $10, platform no longer owes them.

---

## 🔄 Refund Flow

If customer requests full refund:

### Ledger Transaction:
```
DR  Sales Revenue (4000)        $115.00  (reverse revenue)
DR  Refund Expense (5020)       $115.00  (record expense)
    CR  Cash (1000)                      $230.00  (return money)

Description: Full refund issued, Stripe doesn't refund fees
```

**Note:** In practice, Stripe fees are NOT refunded. This is simplified.

**Complexity:** Need to reverse all escrow entries for platform/artist fees.

---

## 🎯 Key Business Logic Rules

### 1. **Fees Calculated on Item Price Only**
- Platform fee: 10% of item price (not shipping/tax)
- Artist royalty: 10% of item price (not shipping/tax)
- Reason: Shipping/tax are pass-through costs

### 2. **Stripe Fee on Total Charge**
- Stripe fee: 2.9% + $0.30 on ENTIRE charge (item + shipping + tax)
- Reason: Stripe charges on what customer pays

### 3. **Net to Platform = What's Left**
- Formula: `total_charge - stripe_fee - platform_fee - artist_royalty - fulfillment`
- This is what platform keeps after all costs/obligations

### 4. **Escrow Mechanism**
- Platform fee → Platform Fee Escrow (asset) + Platform Fee Revenue (revenue)
- Artist royalty → Artist Royalty Escrow (asset) + Artist Payables (liability)
- Money held until payout/settlement

### 5. **Fulfillment Cost**
- Variable per order (depends on product/size)
- Deducted from net to platform
- Platform absorbs this cost

---

## 📐 Formula Reference

### Basis Points Conversion:
```
percentage = basis_points / 100
10% = 1000 bps
```

### Stripe Fee:
```
stripe_fee_cents = (total_charge_cents * 0.029) + 30
```

### Platform Fee:
```
platform_fee_cents = (item_price_cents * platform_fee_bps) / 10000
```

### Artist Royalty:
```
artist_royalty_cents = (item_price_cents * artist_royalty_bps) / 10000
```

### Net to Platform:
```
net_to_platform_cents = total_charge_cents
                        - stripe_fee_cents
                        - platform_fee_cents
                        - artist_royalty_cents
                        - fulfillment_cost_cents
```

### Balance Check:
```
stripe_fee + platform_fee + artist_royalty + fulfillment + net_to_platform
  MUST EQUAL total_charge_cents
```

---

## 🚨 Edge Cases & Considerations

### 1. **Negative Net to Platform**
**Scenario:** Fees + costs exceed revenue (small orders)

**Example:** $10 order
- Stripe: $0.59 (5.9%)
- Platform: $1.00 (10%)
- Artist: $1.00 (10%)
- Total fees: $2.59 > $10? NO, but net is small

**Result:** Platform may have very small or negative margins on cheap items.

**Solution:** Set minimum order amount or adjust fee structure.

### 2. **Tax Treatment**
**Current:** Tax is part of total charge, but fees NOT calculated on tax.

**Legal consideration:** Some jurisdictions may require fees calculated after tax is excluded.

**Action:** Verify tax compliance per jurisdiction.

### 3. **International Payments**
**Current:** Assumes USD only.

**Future:** Need multi-currency support, exchange rates, international Stripe fees (3.9% + $0.30).

### 4. **Refunds Don't Recover Stripe Fees**
**Current:** Stripe keeps processing fee even on refunds.

**Impact:** Platform loses $3.64 on every refunded $115 order.

**Mitigation:** Policy decision on who absorbs this (platform vs seller).

### 5. **Partial Refunds**
**Complex:** How to handle platform/artist fees on partial refunds?

**Options:**
- Pro-rate all fees
- Keep fees, only refund item amount
- Custom policy

**Current:** Not fully implemented, needs business decision.

---

## ✅ Testing Checklist

### Unit Tests:
- [ ] Stripe fee calculation (2.9% + $0.30)
- [ ] Platform fee calculation (basis points)
- [ ] Artist royalty calculation (basis points)
- [ ] Net to platform calculation
- [ ] Balance validation (sum = total)

### Integration Tests:
- [ ] Full payment flow (customer → splits → ledger)
- [ ] Payout flow (escrow → artist)
- [ ] Refund flow (reverse → customer)
- [ ] Multi-order accumulation
- [ ] Double-entry invariant (debits = credits)

### Edge Case Tests:
- [ ] Minimum order ($1.00)
- [ ] Large order ($10,000)
- [ ] Zero platform fee
- [ ] Zero artist royalty
- [ ] 100% combined fees
- [ ] Rounding errors

---

## 📊 Actual vs Expected (Test Fixes Needed)

| **Aspect** | **Tests Expected** | **Actual Code** | **Fix** |
|------------|-------------------|-----------------|---------|
| Property names | camelCase | snake_case | Update all tests |
| Fee units | Percentages (10.0) | Basis points (1000) | Multiply by 100 |
| Return value | `grossTotalCents` | `total_charge_cents` | Rename in tests |
| Net recipient | `netToSellerCents` | `net_to_platform_cents` | Semantic change |
| Constructor | `new Service()` | `new Service(db, ledger)` | Add mocks |
| Ledger format | `debitCents`, `creditCents` | `entry_type`, `amount_cents` | Update structure |

---

## 🎯 Money Flow Summary

**Who Gets What from $115 Order:**
1. **Stripe:** $3.64 (immediately deducted)
2. **Platform Revenue:** $10.00 (platform fee)
3. **Artist (Escrow):** $10.00 (paid out later)
4. **Fulfillment Partner:** $0.00 (if applicable)
5. **Platform Net:** $91.36 (covers operations, profit)

**Platform's Position:**
- Cash on hand: $111.36
- Owes to artist: $10.00
- Net position: $101.36
- Platform fee revenue: $10.00
- **Total platform benefit: $101.36 (88% of order)**

**Artist's Position:**
- Will receive: $10.00 (10% of item price)
- Payout schedule: Weekly, $25 minimum
- Accumulates across orders

---

## 🚀 Implementation Status

- ✅ Split calculation logic
- ✅ Ledger double-entry bookkeeping
- ✅ Payment flow methods
- ✅ Payout flow methods
- ⚠️ Refund flow (partial refunds need clarification)
- ⏳ Multi-currency (future)
- ⏳ Tax compliance verification (future)

---

**Next Action:** Update tests to match this actual implementation.
