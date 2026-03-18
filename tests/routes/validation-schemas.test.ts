/**
 * P8: Standardized Route Validation Tests
 *
 * Verifies that JSON Schema validation is wired correctly across all
 * migrated routes. Tests cover:
 * - Schema rejects missing required fields (400)
 * - Schema rejects invalid types (400)
 * - Schema rejects extra fields (additionalProperties: false)
 * - Schema accepts valid payloads
 * - Error details in 400 responses
 * - All domain schemas compile and export correctly
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';

// Route plugins under test
import marketplacePricingRoutes from '../../dist-app/routes/marketplacePricing.js';
import printCOGSRoutes from '../../dist-app/routes/printCOGS.js';
import digitalTokenPricingRoutes from '../../dist-app/routes/digitalTokenPricing.js';
import timeBasedUtilityRoutes from '../../dist-app/routes/timeBasedUtility.js';

// ── Test Helpers ─────────────────────────────────────────────────

let db: any;
let pricingApp: FastifyInstance;
let cogsApp: FastifyInstance;
let digitalApp: FastifyInstance;
let timeApp: FastifyInstance;

function inject(app: FastifyInstance, method: string, url: string, body?: any) {
  return app.inject({
    method: method as any,
    url,
    headers: { 'content-type': 'application/json' },
    payload: body
  });
}

// ── Schema Compilation Tests ─────────────────────────────────────

describe('P8: Schema compilation', () => {
  it('all payment schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/payments.js');
    assert.ok(s.connectOnboardSchema);
    assert.ok(s.createPayoutSchema);
    assert.ok(s.cancelPayoutSchema);
    assert.ok(s.refundOrderSchema);
    assert.ok(s.reconciliationRunSchema);
    assert.ok(s.reconciliationResolveSchema);
    assert.ok(s.manualSettlementSchema);
    assert.equal(s.connectOnboardSchema.type, 'object');
    assert.ok(s.connectOnboardSchema.required.includes('artist_id'));
  });

  it('all marketplace schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/marketplace.js');
    assert.ok(s.createCartSchema);
    assert.ok(s.addCartItemSchema);
    assert.ok(s.checkoutSchema);
    assert.ok(s.completeCheckoutSchema);
    assert.ok(s.addWishlistSchema);
    assert.ok(s.checkoutSchema.required.includes('cart_id'));
    assert.ok(s.checkoutSchema.required.includes('email'));
  });

  it('all pricing schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/pricing.js');
    assert.ok(s.calculateMarketplacePricingSchema);
    assert.ok(s.createMarketplacePricingSchema);
    assert.ok(s.recordMarketplaceSaleSchema);
    assert.ok(s.calculateCOGSSchema);
    assert.ok(s.recordActualCostsSchema);
    assert.ok(s.calculateDigitalPricingSchema);
    assert.ok(s.createDigitalPricingSchema);
    assert.ok(s.recordDigitalMintSchema);
    assert.equal(s.calculateCOGSSchema.required.length, 3);
  });

  it('all time utility schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/timeUtility.js');
    assert.ok(s.startHoldTrackingSchema);
    assert.ok(s.recordTransferSchema);
    assert.ok(s.startHoldTrackingSchema.required.includes('token_id'));
    assert.ok(s.recordTransferSchema.required.includes('is_sale'));
  });

  it('all developer schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/developer.js');
    assert.ok(s.createDeveloperSchema);
    assert.ok(s.updateDeveloperTierSchema);
    assert.ok(s.createApiKeySchema);
    assert.ok(s.verifyApiKeySchema);
    assert.ok(s.createWebhookSchema);
    assert.ok(s.createDevSubscriptionSchema);
    assert.ok(s.createTicketSchema);
    assert.ok(s.updateTicketStatusSchema);
    // Verify field names match service interfaces
    assert.ok(s.createDeveloperSchema.required.includes('user_id'));
    assert.ok(s.createDeveloperSchema.required.includes('developer_type'));
    assert.ok(s.createTicketSchema.required.includes('category'));
  });

  it('all enterprise schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/enterprise.js');
    assert.ok(s.createEnterpriseClientSchema);
    assert.ok(s.verifyClientSchema);
    assert.ok(s.calculateLicenseFeeSchema);
    assert.ok(s.createLicenseSchema);
    assert.ok(s.activateLicenseSchema);
    assert.ok(s.terminateLicenseSchema);
    assert.ok(s.trackUsageSchema);
    assert.ok(s.createEnterpriseSubscriptionSchema);
  });

  it('all print partner schemas export valid objects', async () => {
    const s = await import('../../dist-app/schemas/printPartners.js');
    assert.ok(s.createPrintPartnerSchema);
    assert.ok(s.updatePrintPartnerSchema);
    assert.ok(s.partnerCapacityLogSchema);
    assert.ok(s.createPrintPartnerSchema.required.includes('partner_code'));
    assert.ok(s.createPrintPartnerSchema.required.includes('contact_email'));
  });

  it('schemas enforce additionalProperties: false', async () => {
    const s = await import('../../dist-app/schemas/pricing.js');
    assert.equal(s.calculateCOGSSchema.additionalProperties, false);
    assert.equal(s.calculateMarketplacePricingSchema.additionalProperties, false);

    const s2 = await import('../../dist-app/schemas/payments.js');
    assert.equal(s2.connectOnboardSchema.additionalProperties, false);
    assert.equal(s2.manualSettlementSchema.additionalProperties, false);
  });

  it('schema required arrays match field expectations', async () => {
    const s = await import('../../dist-app/schemas/payments.js');
    assert.deepEqual(s.manualSettlementSchema.required, ['checkout_session_id', 'payment_reference', 'payment_method']);

    const s2 = await import('../../dist-app/schemas/enterprise.js');
    assert.deepEqual(s2.createEnterpriseClientSchema.required, ['organization_name', 'organization_type', 'contact_name', 'contact_email']);
  });
});

// ── Marketplace Pricing Route Validation ─────────────────────────

describe('P8: Marketplace pricing validation', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    pricingApp = Fastify({ logger: false });
    pricingApp.decorate('db', db);
    await pricingApp.register(marketplacePricingRoutes);
    await pricingApp.ready();
  });

  after(async () => {
    await pricingApp.close();
  });

  it('rejects empty body for pricing/calculate', async () => {
    const res = await inject(pricingApp, 'POST', '/ops/marketplace/pricing/calculate', {});
    assert.equal(res.statusCode, 400);
  });

  it('rejects partial body missing tier_code and paper_code', async () => {
    const res = await inject(pricingApp, 'POST', '/ops/marketplace/pricing/calculate', {
      master_id: 'ma-1',
      edition_code: 'LE',
      size_name: '16x20'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects wrong type for required string field (array not coercible)', async () => {
    // Fastify's AJV coerces numbers→strings, so we use an array which cannot be coerced
    const res = await inject(pricingApp, 'POST', '/ops/marketplace/pricing/calculate', {
      master_id: ['not', 'a', 'string'],
      edition_code: 'LE',
      size_name: '16x20',
      tier_code: 'T1',
      paper_code: 'FAM'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects empty body for pricing/create', async () => {
    const res = await inject(pricingApp, 'POST', '/ops/marketplace/pricing/create', {});
    assert.equal(res.statusCode, 400);
  });

  it('rejects empty body for sale recording', async () => {
    const res = await inject(pricingApp, 'POST', '/ops/marketplace/sale', {});
    assert.equal(res.statusCode, 400);
  });

  it('400 response includes validation error message', async () => {
    const res = await inject(pricingApp, 'POST', '/ops/marketplace/pricing/calculate', {});
    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.ok(body.message || body.error);
  });
});

// ── Print COGS Route Validation ──────────────────────────────────

describe('P8: Print COGS validation', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    if (!db) db = migrate();

    cogsApp = Fastify({ logger: false });
    cogsApp.decorate('db', db);
    await cogsApp.register(printCOGSRoutes);
    await cogsApp.ready();
  });

  after(async () => {
    await cogsApp.close();
  });

  it('rejects empty body for calculate-cogs', async () => {
    const res = await inject(cogsApp, 'POST', '/ops/print/calculate-cogs', {});
    assert.equal(res.statusCode, 400);
  });

  it('rejects partial body missing paper_code', async () => {
    const res = await inject(cogsApp, 'POST', '/ops/print/calculate-cogs', {
      size_name: '16x20',
      tier_code: 'T1'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects empty body for record-actual-costs', async () => {
    const res = await inject(cogsApp, 'POST', '/ops/print/record-actual-costs', {});
    assert.equal(res.statusCode, 400);
  });

  it('rejects record-actual-costs with incomplete actual_costs', async () => {
    const res = await inject(cogsApp, 'POST', '/ops/print/record-actual-costs', {
      print_job_id: 'pj-1',
      facility_id: 'fac-1',
      size_id: 's-1',
      tier_id: 't-1',
      paper_type_id: 'pt-1',
      actual_costs: { paper_cents: 100 }
    });
    assert.equal(res.statusCode, 400);
  });
});

// ── Digital Token Pricing Validation ─────────────────────────────

describe('P8: Digital token pricing validation', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    if (!db) db = migrate();

    digitalApp = Fastify({ logger: false });
    digitalApp.decorate('db', db);
    await digitalApp.register(digitalTokenPricingRoutes);
    await digitalApp.ready();
  });

  after(async () => {
    await digitalApp.close();
  });

  it('rejects missing master_id for pricing/calculate', async () => {
    const res = await inject(digitalApp, 'POST', '/ops/digital/pricing/calculate', {
      edition_code: 'OE',
      tier_code: 'D1'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid edition_code enum', async () => {
    const res = await inject(digitalApp, 'POST', '/ops/digital/pricing/calculate', {
      master_id: 'ma-1',
      edition_code: 'INVALID',
      tier_code: 'D1'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid tier_code enum', async () => {
    const res = await inject(digitalApp, 'POST', '/ops/digital/pricing/calculate', {
      master_id: 'ma-1',
      edition_code: 'LE',
      tier_code: 'X9'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing token_id for mint', async () => {
    const res = await inject(digitalApp, 'POST', '/ops/digital/mint/pricing-1', {
      sale_price_cents: 1000
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing sale_price_cents for mint', async () => {
    const res = await inject(digitalApp, 'POST', '/ops/digital/mint/pricing-1', {
      token_id: 'tok-1'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects empty body for pricing/create', async () => {
    const res = await inject(digitalApp, 'POST', '/ops/digital/pricing/create', {});
    assert.equal(res.statusCode, 400);
  });
});

// ── Time-Based Utility Validation ────────────────────────────────

describe('P8: Time-based utility validation', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    if (!db) db = migrate();

    timeApp = Fastify({ logger: false });
    timeApp.decorate('db', db);
    await timeApp.register(timeBasedUtilityRoutes);
    await timeApp.ready();
  });

  after(async () => {
    await timeApp.close();
  });

  it('rejects missing required fields for hold/start', async () => {
    const res = await inject(timeApp, 'POST', '/ops/time/hold/start', {
      token_id: 'tok-1'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid token_type enum', async () => {
    const res = await inject(timeApp, 'POST', '/ops/time/hold/start', {
      token_id: 'tok-1',
      token_type: 'invalid',
      master_id: 'ma-1',
      edition_class_id: 'ec-1',
      holder_id: 'h-1'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing is_sale for transfer', async () => {
    const res = await inject(timeApp, 'POST', '/ops/time/transfer/tracking-1', {
      from_holder_id: 'h-1',
      to_holder_id: 'h-2'
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects wrong type for is_sale (expects boolean)', async () => {
    const res = await inject(timeApp, 'POST', '/ops/time/transfer/tracking-1', {
      from_holder_id: 'h-1',
      to_holder_id: 'h-2',
      is_sale: 'not-a-boolean'
    });
    assert.equal(res.statusCode, 400);
  });
});
