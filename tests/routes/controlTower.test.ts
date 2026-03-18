import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import controlTowerRoutes from '../../dist-app/routes/controlTower.js';

describe('Control Tower Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Decorate request with actor property (needed by auth guard)
    app.decorateRequest('actor', undefined);

    // Inject a test actor with the required capability on every request
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'test-admin',
        roles: ['admin'],
        caps: ['cap:ops.control_tower.read'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    await app.register(controlTowerRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('should return summary with ok: true and all required panels', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/control-tower/summary',
    });

    assert.equal(res.statusCode, 200);

    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.as_of === 'string', 'as_of should be an ISO string');
    assert.ok(typeof body.today === 'string', 'today should be a date string');

    const requiredPanels = [
      'ecosystem_health',
      'marketplace_ops',
      'print_fulfillment',
      'arc_tv',
      'licensing_enterprise',
      'arc_coin_blockchain',
    ];

    for (const panel of requiredPanels) {
      assert.ok(
        body.panels[panel] !== undefined,
        `panels.${panel} should be present`,
      );
    }
  });

  it('should include numeric values in ecosystem_health panel', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/control-tower/summary',
    });

    assert.equal(res.statusCode, 200);

    const { ecosystem_health } = res.json().panels;

    assert.ok(
      typeof ecosystem_health.people_created_today === 'number',
      'people_created_today should be a number',
    );
    assert.ok(
      ecosystem_health.people_created_today >= 0,
      'people_created_today should be >= 0',
    );

    assert.ok(
      typeof ecosystem_health.masters_pending_certification === 'number',
      'masters_pending_certification should be a number',
    );
    assert.ok(
      ecosystem_health.masters_pending_certification >= 0,
      'masters_pending_certification should be >= 0',
    );

    assert.ok(
      typeof ecosystem_health.marketplace_orders_today === 'number',
      'marketplace_orders_today should be a number',
    );
    assert.ok(
      ecosystem_health.marketplace_orders_today >= 0,
      'marketplace_orders_today should be >= 0',
    );

    assert.ok(
      typeof ecosystem_health.print_queue_active === 'number',
      'print_queue_active should be a number',
    );
    assert.ok(
      ecosystem_health.print_queue_active >= 0,
      'print_queue_active should be >= 0',
    );
  });

  it('should indicate arc_tv as not available', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/control-tower/summary',
    });

    assert.equal(res.statusCode, 200);

    const { arc_tv } = res.json().panels;
    assert.equal(arc_tv.available, false);
  });

  it('should return 401 when no actor is set', async () => {
    const noAuthApp = Fastify({ logger: false });
    (noAuthApp as any).decorate('db', db);
    noAuthApp.decorateRequest('actor', undefined);
    // No actor hook -- request.actor stays undefined
    await noAuthApp.register(controlTowerRoutes);
    await noAuthApp.ready();

    const res = await noAuthApp.inject({
      method: 'GET',
      url: '/ops/control-tower/summary',
    });

    assert.equal(res.statusCode, 401);
    await noAuthApp.close();
  });
});
