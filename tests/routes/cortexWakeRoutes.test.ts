import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import cortexWakeRoutes from '../../dist-app/src/cortex/routes/cortex.wake.routes.js';
import { CAPABILITIES } from '../../dist-app/src/auth/capabilities.js';

let app: FastifyInstance;
let lastTriggerInput: Record<string, unknown> | null = null;

const orchestratorStub = {
  startWakeWord: () => ({
    running: true,
    engine: 'manual',
    wakeWord: 'Cortex',
    recordSeconds: 10,
    recordPath: '/tmp/cortex_cmd.wav',
    queuedTriggers: 0,
    detectorRunning: false,
    detectorUnavailable: false,
  }),
  stopWakeWord: () => ({
    running: false,
    engine: 'manual',
    wakeWord: 'Cortex',
    recordSeconds: 10,
    recordPath: '/tmp/cortex_cmd.wav',
    queuedTriggers: 0,
    detectorRunning: false,
    detectorUnavailable: false,
  }),
  getWakeWordStatus: () => ({
    running: true,
    engine: 'manual',
    wakeWord: 'Cortex',
    recordSeconds: 10,
    recordPath: '/tmp/cortex_cmd.wav',
    queuedTriggers: 0,
    detectorRunning: false,
    detectorUnavailable: false,
  }),
  triggerWakeWord: (input: Record<string, unknown>) => {
    lastTriggerInput = input;
    return { queued: true };
  },
};

describe('Cortex Wake Routes', () => {
  before(async () => {
    app = Fastify({ logger: false });
    (app as any).decorate('cortexOrchestrator', orchestratorStub);

    app.addHook('onRequest', async (request) => {
      (request as any).actor = {
        actor_person_id: 'person_test',
        person_id: 'person_test',
        caps: [CAPABILITIES.OPS_ADMIN_READ, CAPABILITIES.OPS_ADMIN_WRITE],
      };
    });

    await app.register(cortexWakeRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  it('GET /cortex/wake/status returns daemon status', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/cortex/wake/status',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.running, true);
    assert.equal(body.engine, 'manual');
  });

  it('POST /cortex/wake/start starts daemon', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/wake/start',
      payload: {},
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.running, true);
  });

  it('POST /cortex/wake/stop stops daemon', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/wake/stop',
      payload: {},
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.running, false);
  });

  it('POST /cortex/wake/trigger queues manual wake transcript', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/wake/trigger',
      payload: {
        text: 'handle my gmail inbox',
        commandWindowSeconds: 12,
      },
    });

    assert.equal(response.statusCode, 202);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.queued, true);
    assert.deepEqual(lastTriggerInput, {
      text: 'handle my gmail inbox',
      commandWindowSeconds: 12,
    });
  });
});
