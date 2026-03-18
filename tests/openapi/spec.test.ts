import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('OpenAPI Spec Generator', () => {
  let spec: any;

  it('should generate a valid OpenAPI 3.1 spec', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    assert.equal(spec.openapi, '3.1.0');
    assert.equal(spec.info.title, 'ARC Platform API');
    assert.equal(spec.info.version, '1.0.0');
    assert.ok(spec.info.description.includes('ARC Platform'));
  });

  it('should have servers defined', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    assert.ok(Array.isArray(spec.servers));
    assert.ok(spec.servers.length >= 2);
    assert.ok(spec.servers[0].url.includes('localhost'));
  });

  it('should have BearerAuth security scheme', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    assert.ok(spec.components.securitySchemes.BearerAuth);
    assert.equal(spec.components.securitySchemes.BearerAuth.type, 'http');
    assert.equal(spec.components.securitySchemes.BearerAuth.scheme, 'bearer');
  });

  it('should generate paths from route map', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    const pathKeys = Object.keys(spec.paths);
    assert.ok(pathKeys.length > 100, `Expected 100+ paths, got ${pathKeys.length}`);

    // Verify known paths exist
    assert.ok(spec.paths['/health'], 'Should have /health');
    assert.ok(spec.paths['/auth/token'], 'Should have /auth/token');
    assert.ok(spec.paths['/ops/master-assets'], 'Should have /ops/master-assets');
    assert.ok(spec.paths['/lab/queue'], 'Should have /lab/queue');
    assert.ok(spec.paths['/marketplace/search'], 'Should have /marketplace/search');
  });

  it('should convert Fastify params to OpenAPI params', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    // Fastify :master_id → OpenAPI {master_id}
    assert.ok(spec.paths['/ops/master-assets/{master_id}'], 'Should convert :master_id to {master_id}');
    assert.ok(spec.paths['/lab/queue/{queue_id}/claim'], 'Should convert :queue_id to {queue_id}');
  });

  it('should mark public routes with empty security', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    const healthGet = spec.paths['/health']?.get;
    assert.ok(healthGet, 'GET /health should exist');
    assert.deepEqual(healthGet.security, [], 'Public route should have empty security array');
  });

  it('should mark protected routes with BearerAuth', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    const masterGet = spec.paths['/ops/master-assets']?.get;
    assert.ok(masterGet, 'GET /ops/master-assets should exist');
    assert.deepEqual(masterGet.security, [{ BearerAuth: [] }]);
    assert.ok(masterGet['x-capability'], 'Protected route should have x-capability extension');
  });

  it('should include path parameters for parameterised routes', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    const masterDetail = spec.paths['/ops/master-assets/{master_id}']?.get;
    assert.ok(masterDetail, 'GET /ops/master-assets/{master_id} should exist');
    assert.ok(masterDetail.parameters, 'Should have parameters');
    assert.equal(masterDetail.parameters[0].name, 'master_id');
    assert.equal(masterDetail.parameters[0].in, 'path');
    assert.equal(masterDetail.parameters[0].required, true);
  });

  it('should include request body for POST/PATCH/PUT routes', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    const createMaster = spec.paths['/ops/master-assets']?.post;
    assert.ok(createMaster, 'POST /ops/master-assets should exist');
    assert.ok(createMaster.requestBody, 'POST should have requestBody');
    assert.ok(createMaster.requestBody.content['application/json'], 'Should have JSON content type');
  });

  it('should generate tags for all route groups', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    assert.ok(Array.isArray(spec.tags));
    assert.ok(spec.tags.length >= 20, `Expected 20+ tags, got ${spec.tags.length}`);

    const tagNames = spec.tags.map((t: any) => t.name);
    assert.ok(tagNames.includes('Master Assets'), 'Should have Master Assets tag');
    assert.ok(tagNames.includes('Lab Queue'), 'Should have Lab Queue tag');
    assert.ok(tagNames.includes('Marketplace'), 'Should have Marketplace tag');
    assert.ok(tagNames.includes('ML Modules'), 'Should have ML Modules tag');
  });

  it('should have unique operation IDs', async () => {
    const { generateOpenApiSpec } = await import('../../dist-app/openapi/spec.js');
    spec = generateOpenApiSpec();

    const operationIds = new Set<string>();
    for (const [, pathItem] of Object.entries(spec.paths)) {
      for (const [, operation] of Object.entries(pathItem as any)) {
        const op = operation as any;
        if (op.operationId) {
          assert.ok(!operationIds.has(op.operationId), `Duplicate operationId: ${op.operationId}`);
          operationIds.add(op.operationId);
        }
      }
    }
    assert.ok(operationIds.size > 100, `Expected 100+ unique operation IDs, got ${operationIds.size}`);
  });
});
