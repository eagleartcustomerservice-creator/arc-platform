import type Database from 'better-sqlite3';
import { randomBytes } from 'crypto';

type OfferType = 'initial' | 'counter' | 'final' | 'accept' | 'reject' | 'withdraw';

interface CreateOfferOpts {
  dealId: string;
  proposerPersonId: string;
  offerType: OfferType;
  terms: Record<string, unknown>;
  amountUsd?: number;
  message?: string;
  parentOfferId?: string;
  expiresInHours?: number;
}

export class HubNegotiationService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Create Offer ──

  createOffer(opts: CreateOfferOpts) {
    const deal = this.db.prepare('SELECT deal_id FROM licensing_deals WHERE deal_id = ?').get(opts.dealId);
    if (!deal) return { ok: false, error: 'Deal not found' };

    // If parent specified, verify it exists and is pending
    if (opts.parentOfferId) {
      const parent = this.db.prepare(
        'SELECT offer_id, status FROM hub_negotiation_offers WHERE offer_id = ?'
      ).get(opts.parentOfferId) as Record<string, unknown> | undefined;
      if (!parent) return { ok: false, error: 'Parent offer not found' };
      if (parent.status !== 'pending') return { ok: false, error: 'Parent offer is no longer pending' };
    }

    const id = `offer-${randomBytes(12).toString('hex')}`;
    const now = new Date().toISOString();
    const expiresAt = opts.expiresInHours
      ? new Date(Date.now() + opts.expiresInHours * 3600000).toISOString()
      : null;

    this.db.prepare(`
      INSERT INTO hub_negotiation_offers (offer_id, deal_id, proposer_person_id, offer_type, terms_json, amount_usd, message, status, expires_at, parent_offer_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(id, opts.dealId, opts.proposerPersonId, opts.offerType, JSON.stringify(opts.terms), opts.amountUsd ?? null, opts.message ?? null, expiresAt, opts.parentOfferId ?? null, now);

    const offer = this.db.prepare(`
      SELECT o.*, p.full_name AS proposer_name
      FROM hub_negotiation_offers o
      LEFT JOIN people p ON o.proposer_person_id = p.person_id
      WHERE o.offer_id = ?
    `).get(id);
    return { ok: true, offer };
  }

  // ── Respond to Offer ──

  respondToOffer(offerId: string, action: 'accept' | 'reject', responderId: string) {
    const offer = this.db.prepare(
      'SELECT * FROM hub_negotiation_offers WHERE offer_id = ?'
    ).get(offerId) as Record<string, unknown> | undefined;

    if (!offer) return { ok: false, error: 'Offer not found' };
    if (offer.status !== 'pending') return { ok: false, error: 'Offer is no longer pending' };

    // Check expiration
    if (offer.expires_at && new Date(offer.expires_at as string) < new Date()) {
      this.db.prepare('UPDATE hub_negotiation_offers SET status = ? WHERE offer_id = ?').run('expired', offerId);
      return { ok: false, error: 'Offer has expired' };
    }

    const newStatus = action === 'accept' ? 'accepted' : 'rejected';
    this.db.prepare(
      'UPDATE hub_negotiation_offers SET status = ?, responded_at = ? WHERE offer_id = ?'
    ).run(newStatus, new Date().toISOString(), offerId);

    return { ok: true, status: newStatus };
  }

  // ── Withdraw Offer ──

  withdrawOffer(offerId: string, proposerId: string) {
    const offer = this.db.prepare(
      'SELECT * FROM hub_negotiation_offers WHERE offer_id = ?'
    ).get(offerId) as Record<string, unknown> | undefined;

    if (!offer) return { ok: false, error: 'Offer not found' };
    if (offer.proposer_person_id !== proposerId) return { ok: false, error: 'Only the proposer can withdraw' };
    if (offer.status !== 'pending') return { ok: false, error: 'Offer is no longer pending' };

    this.db.prepare(
      'UPDATE hub_negotiation_offers SET status = ?, responded_at = ? WHERE offer_id = ?'
    ).run('withdrawn', new Date().toISOString(), offerId);

    return { ok: true };
  }

  // ── Query ──

  getOffersForDeal(dealId: string) {
    return this.db.prepare(`
      SELECT o.*, p.full_name AS proposer_name
      FROM hub_negotiation_offers o
      LEFT JOIN people p ON o.proposer_person_id = p.person_id
      WHERE o.deal_id = ?
      ORDER BY o.created_at ASC
    `).all(dealId);
  }

  getOfferThread(offerId: string) {
    // Walk up the parent chain to build thread
    const thread: unknown[] = [];
    let currentId: string | null = offerId;

    while (currentId) {
      const offer = this.db.prepare(`
        SELECT o.*, p.full_name AS proposer_name
        FROM hub_negotiation_offers o
        LEFT JOIN people p ON o.proposer_person_id = p.person_id
        WHERE o.offer_id = ?
      `).get(currentId) as Record<string, unknown> | undefined;
      if (!offer) break;
      thread.unshift(offer);
      currentId = (offer.parent_offer_id as string) ?? null;
    }

    // Also get child offers
    const children = this.db.prepare(`
      SELECT o.*, p.full_name AS proposer_name
      FROM hub_negotiation_offers o
      LEFT JOIN people p ON o.proposer_person_id = p.person_id
      WHERE o.parent_offer_id = ?
      ORDER BY o.created_at ASC
    `).all(offerId);

    return { thread, children };
  }

  getMyOffers(personId: string, limit = 20) {
    return this.db.prepare(`
      SELECT o.*, p.full_name AS proposer_name, d.title AS deal_title
      FROM hub_negotiation_offers o
      LEFT JOIN people p ON o.proposer_person_id = p.person_id
      LEFT JOIN licensing_deals d ON o.deal_id = d.deal_id
      WHERE o.proposer_person_id = ?
      ORDER BY o.created_at DESC LIMIT ?
    `).all(personId, limit);
  }

  // ── Stats ──

  getNegotiationStats() {
    const total = this.db.prepare('SELECT COUNT(*) AS count FROM hub_negotiation_offers').get() as Record<string, number>;
    const pending = this.db.prepare("SELECT COUNT(*) AS count FROM hub_negotiation_offers WHERE status = 'pending'").get() as Record<string, number>;
    const accepted = this.db.prepare("SELECT COUNT(*) AS count FROM hub_negotiation_offers WHERE status = 'accepted'").get() as Record<string, number>;
    const avgAmount = this.db.prepare('SELECT AVG(amount_usd) AS avg FROM hub_negotiation_offers WHERE amount_usd IS NOT NULL').get() as Record<string, number>;

    return {
      total_offers: total.count,
      pending_offers: pending.count,
      accepted_offers: accepted.count,
      avg_offer_amount: Math.round((avgAmount.avg ?? 0) * 100) / 100,
    };
  }
}
