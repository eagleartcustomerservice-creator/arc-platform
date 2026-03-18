# Sprint 6 Plan: Ledger Truth Maturity + Infrastructure Hardening

**Date:** 2026-02-06
**Status:** 🎯 PLANNED
**Duration:** 1-2 weeks
**Prerequisites:** Sprint 5 complete (100%)

---

## 📋 Executive Summary

Sprint 6 focuses on **ledger truth maturity** and **infrastructure hardening** to align with the locked target contracts in `docs/`. This sprint addresses the two highest-priority gaps identified in `BUILD-EVALUATION-AND-PLAN-2026-02-05.md`:

1. **Ledger truth maturity** (reporting + backfill + audit coverage)
2. **Infrastructure hardening** (migrations 026-029: identity, credentials, object storage, certification binding)

**Key Deliverables:**
- Validate and apply migrations 026-029
- Implement ledger backfill and audit coverage
- Add reporting determinism for financial operations
- Prepare payout-job infrastructure
- Comprehensive test coverage for new migrations
- Documentation updates

---

## 🎯 Sprint Goals

### Primary Objectives
1. ✅ **Validate and apply migrations 026-029** - Ensure infrastructure hardening is solid
2. ✅ **Ledger truth maturity** - Reporting determinism + backfill + audit coverage
3. ✅ **Payout-job readiness** - Infrastructure for Connect payouts (Phase 2 work for Sprint 7)

### Success Criteria
- All 4 new migrations (026-029) applied and tested
- Ledger audit coverage reaches 100% for all financial operations
- Reporting endpoints are deterministic and idempotent
- Backfill tooling exists for historical ledger entries
- 100% test pass rate maintained
- Zero breaking changes
- All gates pass (including new ledger gates)

---

## 📊 Phase Breakdown

### Phase 1: Migration Validation & Infrastructure (30%)
**Focus:** Validate migrations 026-029 and ensure they integrate correctly

#### Deliverables
1. **Migration 026: Identity & Session Hardening**
   - Validate `wallet_address` and `role_overrides_json` columns
   - Test session hygiene index performance
   - Create integration tests

2. **Migration 027: Person Credentials**
   - Validate `person_credentials` table schema
   - Test password hash storage and lockout logic
   - Implement credential service tests
   - Validate foreign key cascades

3. **Migration 028: Object Storage Hardening**
   - Validate `media_files` object storage columns
   - Test `master_asset_archive_state` table
   - Validate immutability and retention mode semantics
   - Test content hash indexes and lookups
   - Validate backfill logic for legacy rows

4. **Migration 029: Certification Binding**
   - Validate certification digest binding columns
   - Test capture session binding
   - Validate PDF generation metadata columns
   - Test verification URL and QR payload storage

#### Acceptance Criteria
- All 4 migrations apply cleanly to test database
- All new tables/columns have corresponding tests
- Foreign key constraints validated
- Indexes perform as expected
- No breaking changes to existing functionality
- `npm run app:test` passes with all 4 migrations applied

---

### Phase 2: Ledger Truth Maturity (40%)
**Focus:** Reporting determinism + backfill + audit coverage

#### Deliverables
1. **Ledger Audit Coverage**
   - Audit all financial operations for ledger entry creation
   - Ensure every revenue event creates corresponding ledger entries
   - Add missing ledger entries for any gaps
   - Create audit report showing coverage

2. **Reporting Determinism**
   - Make all financial reporting endpoints deterministic
   - Add `as_of` timestamp support to reporting queries
   - Ensure point-in-time reconstruction of balances
   - Add idempotency verification to all ledger writes

3. **Backfill Tooling**
   - Create backfill script for historical ledger entries
   - Add verification that backfilled entries match expectations
   - Create backfill audit log
   - Test backfill idempotency

4. **Ledger Verification Gates**
   - Create gate script for ledger completeness
   - Create gate script for ledger idempotency
   - Create gate script for balance conservation
   - Create gate script for audit trail coverage

#### Acceptance Criteria
- 100% of financial operations create ledger entries
- All reporting endpoints support `as_of` parameter
- Backfill script successfully processes historical data
- All new ledger gates pass
- Ledger integrity constraints enforced at DB level
- Comprehensive test coverage (>90%)

---

### Phase 3: Payout-Job Infrastructure (20%)
**Focus:** Prepare infrastructure for Stripe Connect payouts (Sprint 7 implementation)

#### Deliverables
1. **Payout Job Schema**
   - Design `payout_jobs` table schema
   - Add payout job state machine
   - Create payout job indexes
   - Document payout job lifecycle

2. **Payout Prerequisites**
   - Ensure ledger entries exist for all payable events
   - Create payout eligibility calculation logic
   - Add payout batching logic
   - Create payout reconciliation placeholders

3. **Payout Observability**
   - Add payout job metrics
   - Create payout job monitoring endpoint
   - Add payout audit events
   - Create payout verification gates

#### Acceptance Criteria
- `payout_jobs` table exists and is documented
- Payout job state machine enforced
- Payout eligibility calculations are deterministic
- Payout observability endpoints exist
- Ready for Sprint 7 Stripe Connect integration

---

### Phase 4: Testing & Documentation (10%)
**Focus:** Comprehensive testing and documentation

#### Deliverables
1. **Migration Tests**
   - Test suite for each migration (026-029)
   - Integration tests for new services
   - Test migration rollback scenarios

2. **Ledger Tests**
   - Test ledger audit coverage
   - Test reporting determinism
   - Test backfill tooling
   - Test ledger gates

3. **Documentation**
   - Update BUILD-EVALUATION-AND-PLAN with Sprint 6 progress
   - Create LEDGER-TRUTH-MATURITY.md guide
   - Document payout-job infrastructure
   - Update SPRINT_6_PROGRESS.md throughout

4. **Gate Scripts**
   - `gate-ledger-completeness.mjs`
   - `gate-ledger-idempotency.mjs`
   - `gate-balance-conservation.mjs`
   - `gate-audit-coverage.mjs`

#### Acceptance Criteria
- 100% test pass rate
- All new gates pass
- Documentation is complete and accurate
- Sprint 6 progress tracked in SPRINT_6_PROGRESS.md
- Final report created (SPRINT_6_FINAL_REPORT.md)

---

## 📈 Expected Outcomes

### Technical Improvements
- **Infrastructure hardened** with 4 new migrations
- **Ledger truth maturity** at production-grade level
- **Payout infrastructure** ready for Connect integration
- **Audit coverage** at 100% for financial operations
- **Reporting determinism** for all financial queries

### Quality Metrics
- **Test coverage:** >90% for new code
- **Test pass rate:** 100%
- **Gate pass rate:** 100%
- **Breaking changes:** 0
- **Performance:** No regressions

### Business Value
- **Trust & compliance:** Complete audit trail for all financial operations
- **Reporting confidence:** Deterministic point-in-time financial reports
- **Payout readiness:** Infrastructure ready for Stripe Connect (Sprint 7)
- **Production readiness:** Hardened infrastructure for scale

---

## 🚨 Risks & Mitigations

### Risk 1: Migration Complexity
- **Risk:** Migrations 026-029 may have dependencies or conflicts
- **Mitigation:** Validate each migration independently; test rollback scenarios
- **Status:** Migrations already exist; need validation only

### Risk 2: Ledger Backfill Correctness
- **Risk:** Historical backfill may create incorrect entries
- **Mitigation:** Comprehensive validation; idempotency checks; dry-run mode
- **Status:** Will implement verification gates first

### Risk 3: Payout Job Design
- **Risk:** Payout job schema may need changes for Stripe Connect
- **Mitigation:** Design for flexibility; prepare infrastructure without full implementation
- **Status:** Sprint 7 will complete implementation; Sprint 6 is foundation only

---

## 📝 Dependencies

### Completed (Sprint 5)
- ✅ Database performance optimized
- ✅ Query caching implemented
- ✅ Performance monitoring in place
- ✅ All 127 tests passing

### Required for Sprint 6
- ✅ Migrations 026-029 exist (untracked files)
- ✅ Ledger immutability enforced (migration 023)
- ✅ Idempotency keys exist (prior work)

### Enables (Sprint 7)
- ⏳ Stripe Connect payout integration
- ⏳ Financial reporting dashboard
- ⏳ Payout job execution

---

## 🎯 Acceptance Criteria Summary

Sprint 6 is considered **COMPLETE** when:

1. ✅ All 4 migrations (026-029) applied and tested
2. ✅ Ledger audit coverage at 100%
3. ✅ All reporting endpoints are deterministic with `as_of` support
4. ✅ Backfill tooling exists and is validated
5. ✅ Payout job infrastructure ready (tables + state machine)
6. ✅ All new gate scripts pass
7. ✅ 100% test pass rate maintained
8. ✅ Zero breaking changes
9. ✅ Documentation complete
10. ✅ Sprint 6 final report created

---

## 📚 Related Documents

- `docs/BUILD-EVALUATION-AND-PLAN-2026-02-05.md` - Overall build evaluation
- `docs/ECONOMIC-ENGINE.md` - Economic engine contract
- `docs/SPINE.md` - Build order and dependencies
- `SPRINT_5_FINAL_REPORT.md` - Previous sprint results
- `SPRINT_6_PROGRESS.md` - Progress tracking (to be created)

---

**Next Steps:**
1. Create SPRINT_6_PROGRESS.md to track progress
2. Begin Phase 1: Migration validation
3. Execute phases sequentially with continuous testing
4. Update progress document after each phase

---

**Generated:** 2026-02-06
**Sprint:** Sprint 6 (Ledger Truth Maturity + Infrastructure Hardening)
**Status:** 🎯 PLANNED (0%)
**Ready to begin:** YES
