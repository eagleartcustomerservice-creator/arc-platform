/**
 * ExhibitionLoanService Tests
 *
 * Tests for museum/gallery loan workflow:
 * application → approval → shipping → display → return
 *
 * Coverage:
 *  1.  createLoanApplication() — creates loan in pending_approval state
 *  2.  createLoanApplication() — throws when master not found
 *  3.  createLoanApplication() — requiresShareholderApproval=false when no fractional listing
 *  4.  createLoanApplication() — returns correct LoanDetails shape
 *  5.  createLoanApplication() — creates exhibition_fee payment record when fee > 0
 *  6.  createLoanApplication() — no payment record created when fee = 0
 *  7.  approveLoan() — updates status to approved
 *  8.  approveLoan() — throws when loan not found
 *  9.  approveLoan() — throws when shareholder approval required but vote not passed
 * 10.  approveLoan() — succeeds when shareholder vote passed
 * 11.  getLoanDetails() — returns LoanDetails for existing loan
 * 12.  getLoanDetails() — returns null for unknown loan
 * 13.  updateLoanStatus() — valid transitions succeed
 * 14.  updateLoanStatus() — throws for invalid status
 * 15.  updateLoanStatus() — shipped_to_venue stores tracking number
 * 16.  updateLoanStatus() — on_display increments exhibition_count on master
 * 17.  updateLoanStatus() — on_display sets museum_exhibited=1 on master
 * 18.  updateLoanStatus() — returned sets returned_at timestamp
 * 19.  recordExhibitionImpact() — creates impact record and returns impactId
 * 20.  recordExhibitionImpact() — calculates valuation_increase_pct correctly
 * 21.  recordExhibitionImpact() — throws when loan not found
 * 22.  recordExhibitionImpact() — updates master_assets valuation_boost when increase > 0
 * 23.  fileInsuranceClaim() — creates claim record with status=filed
 * 24.  fileInsuranceClaim() — damage claim sets loan status to damaged
 * 25.  fileInsuranceClaim() — theft/loss claim sets loan status to lost
 * 26.  fileInsuranceClaim() — throws when loan not found
 * 27.  getExhibitionStats() — empty table returns zeros
 * 28.  getExhibitionStats() — total_loans counts all loans
 * 29.  getActiveLoans() — returns only on_display and shipped_to_venue
 *
 * 29 tests.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ExhibitionLoanService } from '../../dist-app/services/exhibitionLoan.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

// ─── Seed helpers ─────────────────────────────────────────────────────────────

function seedMaster(db: any, masterId: string) {
  const now = new Date().toISOString();
  const personId = `person-${masterId}`;
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`)
    .run(personId, 'Test Artist', now);
  db.prepare(`
    INSERT INTO master_assets (
      master_id, title, creator_person_id, era_id, state, lifecycle_phase,
      fingerprint_hash, asset_digest, is_certified, created_at, updated_at
    ) VALUES (?, ?, ?, 'era1', 'captured', 'active_circulation', ?, ?, 0, ?, ?)
  `).run(masterId, `Artwork ${masterId}`, personId, 'a'.repeat(64), 'a'.repeat(64), now, now);
  return personId;
}

function makeApplication(masterId: string) {
  return {
    masterId,
    borrowerInstitution: 'MoMA',
    borrowerContactName: 'John Curator',
    borrowerContactEmail: 'john@moma.org',
    exhibitionName: 'Modern Works 2026',
    exhibitionVenue: '11 W 53rd St, New York, NY',
    exhibitionStartDate: '2026-06-01',
    exhibitionEndDate: '2026-09-01',
    exhibitionFeeUsd: 5000,
    insuranceValueUsd: 250000,
  };
}

// ─── createLoanApplication() ──────────────────────────────────────────────────

describe('ExhibitionLoanService — createLoanApplication()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('creates loan in pending_approval state', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const result = await svc.createLoanApplication(makeApplication(masterId), 'op-1');

    assert.equal(result.loanStatus, 'pending_approval');
    assert.ok(result.loanId);

    const row = db.prepare(`SELECT * FROM exhibition_loans WHERE loan_id = ?`).get(result.loanId);
    assert.ok(row, 'should be stored in DB');
    assert.equal(row.loan_status, 'pending_approval');
    assert.equal(row.borrower_institution, 'MoMA');
  });

  it('throws when master not found', async () => {
    const svc = new ExhibitionLoanService(db, silent);
    await assert.rejects(
      () => svc.createLoanApplication(makeApplication('nonexistent-master'), 'op-1'),
      (err: any) => {
        assert.ok(err.message.includes('not found'));
        return true;
      },
    );
  });

  it('requiresShareholderApproval=false when no active fractional listing', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const result = await svc.createLoanApplication(makeApplication(masterId), 'op-1');

    assert.equal(result.requiresShareholderApproval, false);
  });

  it('returns correct LoanDetails shape', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const app = makeApplication(masterId);
    const result = await svc.createLoanApplication(app, 'op-1');

    assert.ok('loanId' in result);
    assert.ok('masterId' in result);
    assert.ok('masterTitle' in result);
    assert.ok('borrowerInstitution' in result);
    assert.ok('exhibitionName' in result);
    assert.equal(result.masterId, masterId);
    assert.equal(result.borrowerInstitution, 'MoMA');
    assert.equal(result.exhibitionFeeUsd, 5000);
    assert.equal(result.insuranceValueUsd, 250000);
  });

  it('creates exhibition_fee payment record when fee > 0', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const result = await svc.createLoanApplication(makeApplication(masterId), 'op-1');

    const payment = db.prepare(`SELECT * FROM exhibition_loan_payments WHERE loan_id = ?`).get(result.loanId);
    assert.ok(payment, 'payment record should exist');
    assert.equal(payment.payment_type, 'exhibition_fee');
    assert.equal(payment.payment_status, 'pending');
    assert.equal(payment.amount_usd, 5000);
  });

  it('no payment record when exhibitionFeeUsd = 0', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const app = { ...makeApplication(masterId), exhibitionFeeUsd: 0 };
    const result = await svc.createLoanApplication(app, 'op-1');

    const payment = db.prepare(`SELECT * FROM exhibition_loan_payments WHERE loan_id = ?`).get(result.loanId);
    assert.equal(payment, undefined, 'no payment record for zero fee');
  });
});

// ─── approveLoan() ────────────────────────────────────────────────────────────

describe('ExhibitionLoanService — approveLoan()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('updates loan status to approved', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.approveLoan(loanId, 'admin-1');

    const row = db.prepare(`SELECT loan_status, approved_by_person_id FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.equal(row.loan_status, 'approved');
    assert.equal(row.approved_by_person_id, 'admin-1');
  });

  it('throws when loan not found', () => {
    const svc = new ExhibitionLoanService(db, silent);
    assert.throws(
      () => svc.approveLoan('nonexistent-loan', 'admin-1'),
      (err: any) => {
        assert.ok(err.message.includes('not found'));
        return true;
      },
    );
  });

  it('throws when shareholder approval required but vote not passed', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    // Manually set requires_shareholder_approval=1 without vote passing
    db.prepare(`UPDATE exhibition_loans SET requires_shareholder_approval = 1 WHERE loan_id = ?`).run(loanId);

    assert.throws(
      () => svc.approveLoan(loanId, 'admin-1'),
      (err: any) => {
        assert.ok(err.message.includes('shareholder approval'));
        return true;
      },
    );
  });

  it('succeeds when shareholder vote has passed', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    // Set requires_shareholder_approval=1 AND shareholder_vote_passed=1
    db.prepare(`UPDATE exhibition_loans SET requires_shareholder_approval = 1, shareholder_vote_passed = 1 WHERE loan_id = ?`).run(loanId);

    // Should not throw
    svc.approveLoan(loanId, 'admin-1');

    const row = db.prepare(`SELECT loan_status FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.equal(row.loan_status, 'approved');
  });
});

// ─── getLoanDetails() ─────────────────────────────────────────────────────────

describe('ExhibitionLoanService — getLoanDetails()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns LoanDetails for existing loan', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    const details = svc.getLoanDetails(loanId);

    assert.ok(details);
    assert.equal(details!.loanId, loanId);
    assert.equal(details!.masterId, masterId);
    assert.equal(details!.borrowerInstitution, 'MoMA');
    assert.equal(details!.loanStatus, 'pending_approval');
  });

  it('returns null for unknown loan', () => {
    const svc = new ExhibitionLoanService(db, silent);
    const result = svc.getLoanDetails('nonexistent-loan');
    assert.equal(result, null);
  });
});

// ─── updateLoanStatus() ───────────────────────────────────────────────────────

describe('ExhibitionLoanService — updateLoanStatus()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('valid status transitions succeed', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.updateLoanStatus(loanId, 'approved');

    const row = db.prepare(`SELECT loan_status FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.equal(row.loan_status, 'approved');
  });

  it('throws for invalid status', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');

    assert.throws(
      () => svc.updateLoanStatus(loanId, 'flying_through_space'),
      (err: any) => {
        assert.ok(err.message.includes('Invalid loan status'));
        return true;
      },
    );
  });

  it('shipped_to_venue stores tracking number', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.updateLoanStatus(loanId, 'shipped_to_venue', { tracking_number: 'TRACK-12345' });

    const row = db.prepare(`SELECT shipping_tracking_outbound, shipped_outbound_at FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.equal(row.shipping_tracking_outbound, 'TRACK-12345');
    assert.ok(row.shipped_outbound_at, 'shipped_outbound_at should be set');
  });

  it('on_display increments exhibition_count on master_assets', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.updateLoanStatus(loanId, 'on_display');

    const master = db.prepare(`SELECT exhibition_count FROM master_assets WHERE master_id = ?`).get(masterId);
    assert.equal(master.exhibition_count, 1);
  });

  it('on_display sets museum_exhibited=1 on master_assets', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.updateLoanStatus(loanId, 'on_display');

    const master = db.prepare(`SELECT museum_exhibited FROM master_assets WHERE master_id = ?`).get(masterId);
    assert.equal(master.museum_exhibited, 1);
  });

  it('returned sets returned_at timestamp', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.updateLoanStatus(loanId, 'returned');

    const row = db.prepare(`SELECT returned_at FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.ok(row.returned_at, 'returned_at should be set');
  });
});

// ─── recordExhibitionImpact() ─────────────────────────────────────────────────

describe('ExhibitionLoanService — recordExhibitionImpact()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('creates impact record and returns impactId', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    const impactId = svc.recordExhibitionImpact(loanId, {
      actualVisitors: 12000,
      mediaMentions: 5,
      socialMediaImpressions: 50000,
      catalogIncluded: true,
    }, 'assessor-1');

    assert.ok(impactId, 'should return impactId');
    const row = db.prepare(`SELECT * FROM exhibition_impact WHERE impact_id = ?`).get(impactId);
    assert.ok(row, 'impact record should exist');
    assert.equal(row.actual_visitors, 12000);
    assert.equal(row.media_mentions, 5);
    assert.equal(row.catalog_included, 1);
  });

  it('calculates valuation_increase_pct correctly', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    const impactId = svc.recordExhibitionImpact(loanId, {
      preExhibitionValueUsd: 100000,
      postExhibitionValueUsd: 125000,
    }, 'assessor-1');

    const row = db.prepare(`SELECT valuation_increase_pct FROM exhibition_impact WHERE impact_id = ?`).get(impactId);
    // (125000 - 100000) / 100000 × 100 = 25%
    assert.ok(Math.abs(row.valuation_increase_pct - 25) < 0.01, `Expected 25%, got ${row.valuation_increase_pct}`);
  });

  it('throws when loan not found', () => {
    const svc = new ExhibitionLoanService(db, silent);
    assert.throws(
      () => svc.recordExhibitionImpact('nonexistent-loan', {}, 'assessor-1'),
      (err: any) => {
        assert.ok(err.message.includes('not found'));
        return true;
      },
    );
  });

  it('updates master_assets valuation_boost when increase > 0', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.recordExhibitionImpact(loanId, {
      preExhibitionValueUsd: 100000,
      postExhibitionValueUsd: 120000, // +20%
    }, 'assessor-1');

    const master = db.prepare(`SELECT valuation_boost_from_exhibitions_pct FROM master_assets WHERE master_id = ?`).get(masterId);
    assert.ok(master.valuation_boost_from_exhibitions_pct > 0, 'valuation boost should increase');
    assert.ok(Math.abs(master.valuation_boost_from_exhibitions_pct - 20) < 0.01);
  });
});

// ─── fileInsuranceClaim() ─────────────────────────────────────────────────────

describe('ExhibitionLoanService — fileInsuranceClaim()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('creates claim record with status=filed', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    const claimId = svc.fileInsuranceClaim(
      loanId, 'other', 10000, '2026-06-15', 'Gallery Hall A', 'Minor scuff during installation',
    );

    assert.ok(claimId, 'should return claimId');
    const row = db.prepare(`SELECT * FROM exhibition_insurance_claims WHERE claim_id = ?`).get(claimId);
    assert.ok(row);
    assert.equal(row.claim_status, 'filed');
    assert.equal(row.claim_amount_usd, 10000);
    assert.equal(row.claim_type, 'other');
  });

  it('damage claim sets loan status to damaged', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.fileInsuranceClaim(loanId, 'damage', 50000, '2026-07-01', 'Transport', 'Frame cracked during transport');

    const row = db.prepare(`SELECT loan_status FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.equal(row.loan_status, 'damaged');
  });

  it('theft claim sets loan status to lost', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    const svc = new ExhibitionLoanService(db, silent);

    const { loanId } = await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    svc.fileInsuranceClaim(loanId, 'theft', 250000, '2026-07-15', 'Gallery', 'Artwork stolen from display');

    const row = db.prepare(`SELECT loan_status FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
    assert.equal(row.loan_status, 'lost');
  });

  it('throws when loan not found', () => {
    const svc = new ExhibitionLoanService(db, silent);
    assert.throws(
      () => svc.fileInsuranceClaim('bad-loan', 'damage', 1000, '2026-01-01', 'Venue', 'Description'),
      (err: any) => {
        assert.ok(err.message.includes('not found'));
        return true;
      },
    );
  });
});

// ─── getExhibitionStats() / getActiveLoans() ──────────────────────────────────

describe('ExhibitionLoanService — getExhibitionStats() and getActiveLoans()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('empty table → all zeros', () => {
    const svc = new ExhibitionLoanService(db, silent);
    const stats = svc.getExhibitionStats();

    assert.equal(stats.total_loans, 0);
    assert.equal(stats.active_loans, 0);
    assert.equal(stats.completed_loans, 0);
    assert.equal(stats.total_exhibition_fees_usd, 0);
  });

  it('total_loans counts all loans', async () => {
    const svc = new ExhibitionLoanService(db, silent);

    for (let i = 0; i < 3; i++) {
      const masterId = `m-${randomUUID().slice(0, 8)}`;
      seedMaster(db, masterId);
      await svc.createLoanApplication(makeApplication(masterId), 'op-1');
    }

    const stats = svc.getExhibitionStats();
    assert.equal(stats.total_loans, 3);
  });

  it('getActiveLoans() returns only on_display and shipped_to_venue', async () => {
    const masterId1 = `m-${randomUUID().slice(0, 8)}`;
    const masterId2 = `m-${randomUUID().slice(0, 8)}`;
    const masterId3 = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId1);
    seedMaster(db, masterId2);
    seedMaster(db, masterId3);

    const svc = new ExhibitionLoanService(db, silent);

    const { loanId: loan1 } = await svc.createLoanApplication(makeApplication(masterId1), 'op-1');
    const { loanId: loan2 } = await svc.createLoanApplication(makeApplication(masterId2), 'op-1');
    const { loanId: loan3 } = await svc.createLoanApplication(makeApplication(masterId3), 'op-1');

    svc.updateLoanStatus(loan1, 'on_display');
    svc.updateLoanStatus(loan2, 'shipped_to_venue');
    // loan3 stays pending_approval

    const active = svc.getActiveLoans();
    const activeIds = active.map((l: any) => l.loan_id);

    assert.ok(activeIds.includes(loan1), 'on_display should be active');
    assert.ok(activeIds.includes(loan2), 'shipped_to_venue should be active');
    assert.ok(!activeIds.includes(loan3), 'pending_approval should not be active');
  });
});
