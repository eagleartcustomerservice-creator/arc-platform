# Migration Renumbering Plan - A+++ Upgrade

**Critical Fix: Eliminate Migration Number Collisions**

Date: February 2024 | Priority: BLOCKING

---

## 🚨 Problem Statement

Current migration files have duplicate numbering:
- `008_metadata_engine.sql` + `008b_token_tiers.sql` + `008c_optical_certification.sql`
- `012_print_fulfillment_queue_intent_layer.sql` + `012_print_jobs_authority.sql`
- `021_financial_ledger_event_spine.sql` + `021_media_and_archive.sql`
- `024_financial_system.sql` + `024_global_print_network.sql`
- `032_print_network_cogs.sql` + `032_trust_backfill.sql`

**Why This Blocks A+++:**
```
Duplicate ordering
  → ambiguous dependency sequencing
    → production drift risk
      → rollback and forensic debugging becomes painful
        → auditors/enterprise partners reject deployment
```

---

## 📋 Current State (39 Migrations)

```
001 → init
002 → core_facts_tables
003 → tokens_and_extensions
004 → lifecycle_transitions
005 → print_fulfillment_queue
006 → refresh_tokens
007 → capture_workflow
008 → metadata_engine          ← COLLISION
008b → token_tiers             ← COLLISION
008c → optical_certification   ← COLLISION
009 → marketplace_core
010 → economic_layer
011 → shop_floor_print_workflow_hardening
012 → print_fulfillment_queue_intent_layer  ← COLLISION
012 → print_jobs_authority                  ← COLLISION
013 → blockchain_integration
014 → arc_meta_contract
015 → settlement_idempotency
016 → audit_taxonomy_fix
017 → holder_rewards_idempotency
018 → tokens_nft_chain_amoy
019 → platform_identity
020 → financial_ledger_immutability
021 → financial_ledger_event_spine  ← COLLISION
021 → media_and_archive             ← COLLISION
022 → domain_event_spine
023 → ai_metadata_engine
024 → financial_system              ← COLLISION
024 → global_print_network          ← COLLISION
025 → performance_indexes
026 → identity_and_session_hardening
027 → person_credentials
028 → media_archive_object_storage_hardening
029 → certification_binding_and_pdf
030 → payout_jobs
031 → error_tracking
032 → print_network_cogs  ← COLLISION
032 → trust_backfill      ← COLLISION
033 → gallery_pricing_architecture
034 → token_utility_entitlements
035 → digital_token_pricing
036 → time_based_utility_unlock
037 → revenue_sharing
038 → enterprise_licensing
039 → developer_portal
```

---

## ✅ Target State (45 Migrations)

**Strict Monotonic Ordering:**

```
001 → init
002 → core_facts_tables
003 → tokens_and_extensions
004 → lifecycle_transitions
005 → print_fulfillment_queue
006 → refresh_tokens
007 → capture_workflow
008 → metadata_engine
009 → token_tiers                    [was 008b]
010 → optical_certification          [was 008c]
011 → marketplace_core               [was 009]
012 → economic_layer                 [was 010]
013 → shop_floor_print_workflow_hardening  [was 011]
014 → print_fulfillment_queue_intent_layer [was 012]
015 → print_jobs_authority           [was 012 duplicate]
016 → blockchain_integration         [was 013]
017 → arc_meta_contract              [was 014]
018 → settlement_idempotency         [was 015]
019 → audit_taxonomy_fix             [was 016]
020 → holder_rewards_idempotency     [was 017]
021 → tokens_nft_chain_amoy          [was 018]
022 → platform_identity              [was 019]
023 → financial_ledger_immutability  [was 020]
024 → financial_ledger_event_spine   [was 021]
025 → media_and_archive              [was 021 duplicate]
026 → domain_event_spine             [was 022]
027 → ai_metadata_engine             [was 023]
028 → financial_system               [was 024]
029 → global_print_network           [was 024 duplicate]
030 → performance_indexes            [was 025]
031 → identity_and_session_hardening [was 026]
032 → person_credentials             [was 027]
033 → media_archive_object_storage_hardening [was 028]
034 → certification_binding_and_pdf  [was 029]
035 → payout_jobs                    [was 030]
036 → error_tracking                 [was 031]
037 → print_network_cogs             [was 032]
038 → trust_backfill                 [was 032 duplicate]
039 → gallery_pricing_architecture   [was 033]
040 → token_utility_entitlements     [was 034]
041 → digital_token_pricing          [was 035]
042 → time_based_utility_unlock      [was 036]
043 → revenue_sharing                [was 037]
044 → enterprise_licensing           [was 038]
045 → developer_portal               [was 039]
```

---

## 🔧 Renumbering Script

```bash
#!/bin/bash
# Migration renumbering script for A+++ upgrade
# Run from: /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core

set -e

MIGRATIONS_DIR="db/migrations"
BACKUP_DIR="db/migrations_backup_$(date +%Y%m%d_%H%M%S)"

echo "Creating backup: $BACKUP_DIR"
cp -r "$MIGRATIONS_DIR" "$BACKUP_DIR"

echo "Renumbering migrations..."

# Rename in reverse order to avoid conflicts
mv "$MIGRATIONS_DIR/039_developer_portal.sql" "$MIGRATIONS_DIR/045_developer_portal.sql"
mv "$MIGRATIONS_DIR/038_enterprise_licensing.sql" "$MIGRATIONS_DIR/044_enterprise_licensing.sql"
mv "$MIGRATIONS_DIR/037_revenue_sharing.sql" "$MIGRATIONS_DIR/043_revenue_sharing.sql"
mv "$MIGRATIONS_DIR/036_time_based_utility_unlock.sql" "$MIGRATIONS_DIR/042_time_based_utility_unlock.sql"
mv "$MIGRATIONS_DIR/035_digital_token_pricing.sql" "$MIGRATIONS_DIR/041_digital_token_pricing.sql"
mv "$MIGRATIONS_DIR/034_token_utility_entitlements.sql" "$MIGRATIONS_DIR/040_token_utility_entitlements.sql"
mv "$MIGRATIONS_DIR/033_gallery_pricing_architecture.sql" "$MIGRATIONS_DIR/039_gallery_pricing_architecture.sql"
mv "$MIGRATIONS_DIR/032_trust_backfill.sql" "$MIGRATIONS_DIR/038_trust_backfill.sql"
mv "$MIGRATIONS_DIR/032_print_network_cogs.sql" "$MIGRATIONS_DIR/037_print_network_cogs.sql"
mv "$MIGRATIONS_DIR/031_error_tracking.sql" "$MIGRATIONS_DIR/036_error_tracking.sql"
mv "$MIGRATIONS_DIR/030_payout_jobs.sql" "$MIGRATIONS_DIR/035_payout_jobs.sql"
mv "$MIGRATIONS_DIR/029_certification_binding_and_pdf.sql" "$MIGRATIONS_DIR/034_certification_binding_and_pdf.sql"
mv "$MIGRATIONS_DIR/028_media_archive_object_storage_hardening.sql" "$MIGRATIONS_DIR/033_media_archive_object_storage_hardening.sql"
mv "$MIGRATIONS_DIR/027_person_credentials.sql" "$MIGRATIONS_DIR/032_person_credentials.sql"
mv "$MIGRATIONS_DIR/026_identity_and_session_hardening.sql" "$MIGRATIONS_DIR/031_identity_and_session_hardening.sql"
mv "$MIGRATIONS_DIR/025_performance_indexes.sql" "$MIGRATIONS_DIR/030_performance_indexes.sql"
mv "$MIGRATIONS_DIR/024_global_print_network.sql" "$MIGRATIONS_DIR/029_global_print_network.sql"
mv "$MIGRATIONS_DIR/024_financial_system.sql" "$MIGRATIONS_DIR/028_financial_system.sql"
mv "$MIGRATIONS_DIR/023_ai_metadata_engine.sql" "$MIGRATIONS_DIR/027_ai_metadata_engine.sql"
mv "$MIGRATIONS_DIR/022_domain_event_spine.sql" "$MIGRATIONS_DIR/026_domain_event_spine.sql"
mv "$MIGRATIONS_DIR/021_media_and_archive.sql" "$MIGRATIONS_DIR/025_media_and_archive.sql"
mv "$MIGRATIONS_DIR/021_financial_ledger_event_spine.sql" "$MIGRATIONS_DIR/024_financial_ledger_event_spine.sql"
mv "$MIGRATIONS_DIR/020_financial_ledger_immutability.sql" "$MIGRATIONS_DIR/023_financial_ledger_immutability.sql"
mv "$MIGRATIONS_DIR/019_platform_identity.sql" "$MIGRATIONS_DIR/022_platform_identity.sql"
mv "$MIGRATIONS_DIR/018_tokens_nft_chain_amoy.sql" "$MIGRATIONS_DIR/021_tokens_nft_chain_amoy.sql"
mv "$MIGRATIONS_DIR/017_holder_rewards_idempotency.sql" "$MIGRATIONS_DIR/020_holder_rewards_idempotency.sql"
mv "$MIGRATIONS_DIR/016_audit_taxonomy_fix.sql" "$MIGRATIONS_DIR/019_audit_taxonomy_fix.sql"
mv "$MIGRATIONS_DIR/015_settlement_idempotency.sql" "$MIGRATIONS_DIR/018_settlement_idempotency.sql"
mv "$MIGRATIONS_DIR/014_arc_meta_contract.sql" "$MIGRATIONS_DIR/017_arc_meta_contract.sql"
mv "$MIGRATIONS_DIR/013_blockchain_integration.sql" "$MIGRATIONS_DIR/016_blockchain_integration.sql"
mv "$MIGRATIONS_DIR/012_print_jobs_authority.sql" "$MIGRATIONS_DIR/015_print_jobs_authority.sql"
mv "$MIGRATIONS_DIR/012_print_fulfillment_queue_intent_layer.sql" "$MIGRATIONS_DIR/014_print_fulfillment_queue_intent_layer.sql"
mv "$MIGRATIONS_DIR/011_shop_floor_print_workflow_hardening.sql" "$MIGRATIONS_DIR/013_shop_floor_print_workflow_hardening.sql"
mv "$MIGRATIONS_DIR/010_economic_layer.sql" "$MIGRATIONS_DIR/012_economic_layer.sql"
mv "$MIGRATIONS_DIR/009_marketplace_core.sql" "$MIGRATIONS_DIR/011_marketplace_core.sql"
mv "$MIGRATIONS_DIR/008c_optical_certification.sql" "$MIGRATIONS_DIR/010_optical_certification.sql"
mv "$MIGRATIONS_DIR/008b_token_tiers.sql" "$MIGRATIONS_DIR/009_token_tiers.sql"

echo "Renumbering complete!"
echo "Backup saved to: $BACKUP_DIR"
echo ""
echo "Next steps:"
echo "1. Drop existing database: rm arc.db"
echo "2. Run migrations: npm run migrate"
echo "3. Verify build: npm run build:app"
echo "4. Run tests: npm test"
```

---

## 🔍 Verification Checklist

After renumbering:

- [ ] All migration files have unique numbers (001-045)
- [ ] Migration files are in correct dependency order
- [ ] Fresh database migration succeeds
- [ ] All tests pass
- [ ] Build completes with no errors
- [ ] Migration history table is correct
- [ ] No references to old migration numbers in code
- [ ] CI pipeline updated to enforce unique numbering

---

## 🛡️ Future-Proofing (A+++ Requirements)

### 1. Enforce Unique Migration Numbers in CI

```yaml
# .github/workflows/migration-check.yml
name: Migration Numbering Check

on: [pull_request]

jobs:
  check-migrations:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Check for duplicate migration numbers
        run: |
          cd db/migrations
          DUPLICATES=$(ls -1 *.sql | sed 's/_.*$//' | sort | uniq -d)
          if [ ! -z "$DUPLICATES" ]; then
            echo "ERROR: Duplicate migration numbers found:"
            echo "$DUPLICATES"
            exit 1
          fi
          echo "✓ All migration numbers are unique"

      - name: Check migration numbering is sequential
        run: |
          cd db/migrations
          NUMBERS=$(ls -1 *.sql | sed 's/_.*$//' | sort -n)
          EXPECTED=$(seq -f "%03g" 1 $(ls -1 *.sql | wc -l))
          if [ "$NUMBERS" != "$EXPECTED" ]; then
            echo "ERROR: Migration numbering is not sequential"
            echo "Expected: $EXPECTED"
            echo "Got: $NUMBERS"
            exit 1
          fi
          echo "✓ Migration numbering is sequential"
```

### 2. Migration Naming Convention

**Format:** `NNN_descriptive_name.sql`
- `NNN` = 3-digit zero-padded sequential number
- `descriptive_name` = snake_case description
- `.sql` = SQL file extension

**Examples:**
- ✅ `045_developer_portal.sql`
- ✅ `046_payment_processing.sql`
- ❌ `045a_developer_portal.sql` (no letters)
- ❌ `45_developer_portal.sql` (not zero-padded)

### 3. Migration Dependency Documentation

Each migration should document its dependencies:

```sql
-- Migration 045: Developer Portal
-- Dependencies: 001 (init), 019 (platform_identity)
-- Purpose: API keys, webhooks, rate limiting for developer ecosystem
-- Date: 2024-02-07

-- ... migration content ...
```

### 4. Migration Rollback Support

For A+++ resilience, every migration should have a corresponding down migration:

```
db/migrations/
  up/
    045_developer_portal.sql
  down/
    045_developer_portal.sql
```

---

## 📝 Rollout Plan

### Phase 1: Preparation (Week 1)
1. ✅ Create backup of current migrations
2. ✅ Document current state
3. ✅ Create renumbering script
4. ✅ Test script on local copy

### Phase 2: Execution (Week 1)
1. Run renumbering script
2. Drop local database
3. Run fresh migrations
4. Verify all tables created correctly
5. Run test suite
6. Verify build

### Phase 3: Validation (Week 2)
1. Code review of changes
2. Deploy to staging environment
3. Run integration tests
4. Performance benchmarks
5. Rollback testing

### Phase 4: Production (Week 2)
1. Schedule maintenance window
2. Backup production database
3. Deploy renumbered migrations
4. Verify production integrity
5. Monitor for 24 hours

---

## 🎯 Success Criteria

Migration renumbering is successful when:

✅ All migration files have unique sequential numbers (001-045)
✅ Fresh database creation succeeds
✅ All tests pass
✅ Build completes with no errors
✅ CI pipeline enforces unique numbering
✅ Documentation is updated
✅ Team is trained on new convention
✅ Rollback procedure is tested

---

## 🚨 Risk Mitigation

**Risk:** Production database migration fails
**Mitigation:**
- Full database backup before migration
- Tested rollback procedure
- Staged rollout (dev → staging → production)
- Maintenance window during low traffic

**Risk:** Dependent code references old migration numbers
**Mitigation:**
- Grep codebase for migration number references
- Update all references before deployment
- Code review process

**Risk:** Future migrations still use duplicate numbers
**Mitigation:**
- CI enforcement of unique numbering
- Team training on naming convention
- Pre-commit hooks to check numbering

---

## 📚 References

- SQLite Migration Best Practices
- Database Schema Versioning (Flyway, Liquibase patterns)
- Zero-Downtime Migration Strategies
- Audit Log Immutability Standards

---

**Status**: READY FOR EXECUTION
**Priority**: BLOCKING A+++ LAUNCH
**Estimated Effort**: 1-2 weeks
**Risk Level**: MEDIUM (with proper backups and testing)
