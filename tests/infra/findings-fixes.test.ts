/**
 * Findings Fixes — Comprehensive Regression Tests
 *
 * Validates all P0/P1/P2 fixes from the enterprise audit:
 *   - Route map completeness (P0)
 *   - OpenAPI spec symbol alignment (P0)
 *   - Test harness determinism (P0)
 *   - Stripe adapter interface unification (P0)
 *   - Payout corruption guard (P0)
 *   - Blockchain runtime consolidation (P0)
 *   - Dockerfile backup tools (P1)
 *   - K8s secrets governance (P1)
 *   - CI security gate blocking (P1)
 *   - Blockchain defaults alignment (P1)
 *   - CODEOWNERS granularity (P2)
 *   - .gitignore hygiene (P2)
 *   - Edition uniqueness guard (P2)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const ROOT = resolve(process.cwd());

function readFile(relativePath: string): string {
  const full = join(ROOT, relativePath);
  if (!existsSync(full)) {
    throw new Error(`File not found: ${relativePath}`);
  }
  return readFileSync(full, 'utf8');
}

function expectedNodeEngineFromVersion(versionSpec: string): string {
  const cleaned = versionSpec.trim().replace(/^v/, '');
  const parts = cleaned.split('.').filter(Boolean);
  const major = Number.parseInt(parts[0], 10);
  const minor = Number.isInteger(Number.parseInt(parts[1] ?? '0', 10))
    ? Number.parseInt(parts[1] ?? '0', 10)
    : 0;
  const patch = Number.isInteger(Number.parseInt(parts[2] ?? '0', 10))
    ? Number.parseInt(parts[2] ?? '0', 10)
    : 0;

  if (!Number.isInteger(major) || major <= 0) {
    throw new Error(`Invalid node version spec: ${versionSpec}`);
  }

  return `>=${major}.${minor}.${patch} <${major + 1}.0.0`;
}

// ─── P0: Route Map Completeness ──────────────────────────────────────────

describe('P0-Fix1: Route Map — /health/backup registered', () => {
  const routeMap = readFile('src/routes/routeMap.ts');

  it('should include /health/backup in route map', () => {
    assert.ok(routeMap.includes("'/health/backup'"), 'Missing /health/backup in routeMap.ts');
  });

  it('should mark /health/backup as public', () => {
    const lines = routeMap.split('\n');
    const backupLine = lines.find(l => l.includes("'/health/backup'"));
    assert.ok(backupLine, '/health/backup line not found');
    assert.ok(backupLine.includes("type: 'public'"), '/health/backup should be public');
  });

  it('should include /health, /health/live, /health/ready', () => {
    assert.ok(routeMap.includes("'/health'"), 'Missing /health');
    assert.ok(routeMap.includes("'/health/live'"), 'Missing /health/live');
    assert.ok(routeMap.includes("'/health/ready'"), 'Missing /health/ready');
  });

  it('all health endpoints should be GET + public', () => {
    const healthPaths = ['/health', '/health/live', '/health/ready', '/health/backup'];
    for (const path of healthPaths) {
      const pattern = new RegExp(`method:\\s*'GET'.*path:\\s*'${path.replace('/', '\\/')}'.*type:\\s*'public'`);
      assert.ok(pattern.test(routeMap.replace(/\n/g, ' ')), `${path} should be GET+public`);
    }
  });
});

// ─── P0: OpenAPI Symbol Alignment ────────────────────────────────────────

describe('P0-Fix2: CI OpenAPI symbol + CD smoke endpoint', () => {
  it('CI should import generateOpenApiSpec (lowercase pi)', () => {
    const ci = readFile('.github/workflows/ci.yml');
    assert.ok(ci.includes('generateOpenApiSpec'), 'CI should use generateOpenApiSpec');
    assert.ok(!ci.includes('generateOpenAPISpec'), 'CI should NOT use generateOpenAPISpec (uppercase API)');
  });

  it('CD smoke should check /v1/docs/json (not /api/docs/spec.json)', () => {
    const cd = readFile('.github/workflows/cd.yml');
    assert.ok(cd.includes('/v1/docs/json'), 'CD should smoke-check /v1/docs/json');
    assert.ok(!cd.includes('/api/docs/spec.json'), 'CD should NOT check /api/docs/spec.json');
  });

  it('CD production smoke should probe an existing v1 marketplace endpoint', () => {
    const cd = readFile('.github/workflows/cd.yml');
    assert.ok(
      cd.includes('/v1/marketplace/discover'),
      'CD should probe /v1/marketplace/discover in production smoke tests'
    );
    assert.ok(
      !cd.includes('/v1/marketplace/featured'),
      'CD should not probe removed /v1/marketplace/featured endpoint'
    );
  });

  it('spec.ts should export generateOpenApiSpec', () => {
    const spec = readFile('src/openapi/spec.ts');
    assert.ok(spec.includes('export function generateOpenApiSpec'), 'spec.ts should export generateOpenApiSpec');
  });
});

// ─── P0: Test Harness Determinism ────────────────────────────────────────

describe('P0-Fix3: Test harness — NODE_ENV=test enforced', () => {
  it('package.json test script should set NODE_ENV=test', () => {
    const pkg = JSON.parse(readFile('package.json'));
    assert.ok(
      pkg.scripts.test.includes('NODE_ENV=test'),
      'Test script must set NODE_ENV=test'
    );
  });

  it('migrate.ts should use :memory: when NODE_ENV=test', () => {
    const migrate = readFile('src/db/migrate.ts');
    assert.ok(migrate.includes("':memory:'"), 'migrate.ts should use :memory: for test env');
    assert.ok(
      migrate.includes("NODE_ENV") && migrate.includes("test"),
      'migrate.ts should check NODE_ENV=test'
    );
  });
});

// ─── P0: Stripe Adapter Interface ────────────────────────────────────────

describe('P0-Fix4: Stripe adapter — interface alignment', () => {
  it('reconciliation test mock should use getBalance()', () => {
    const test = readFile('tests/services/reconciliation.test.ts');
    assert.ok(test.includes('getBalance'), 'Mock should use getBalance()');
    assert.ok(!test.includes('balance.retrieve') && !test.includes('balance: {'),
      'Mock should NOT use balance.retrieve pattern');
  });

  it('payout test mock should use transferToConnectedAccount()', () => {
    const test = readFile('tests/services/payout.test.ts');
    assert.ok(test.includes('transferToConnectedAccount'),
      'Mock should use transferToConnectedAccount()');
    assert.ok(!test.includes('transfers.create') && !test.includes('transfers: {'),
      'Mock should NOT use transfers.create pattern');
  });

  it('stripe stub should implement getBalance()', () => {
    const stripe = readFile('src/services/stripe.ts');
    assert.ok(stripe.includes('getBalance'), 'Stub must implement getBalance()');
  });

  it('stripe stub should implement transferToConnectedAccount()', () => {
    const stripe = readFile('src/services/stripe.ts');
    assert.ok(stripe.includes('transferToConnectedAccount'),
      'Stub must implement transferToConnectedAccount()');
  });
});

// ─── P0: Payout Corruption Guard ─────────────────────────────────────────

describe('P0-Fix5: Payout — Stripe-disabled guard', () => {
  it('payout.ts should check transfer.ok === false before marking paid', () => {
    const payout = readFile('src/services/payout.ts');
    assert.ok(payout.includes('transfer.ok === false') || payout.includes('!transfer.id'),
      'Payout must guard against invalid transfer results');
  });

  it('payout.ts should throw on STRIPE_TRANSFER_FAILED', () => {
    const payout = readFile('src/services/payout.ts');
    assert.ok(payout.includes('STRIPE_TRANSFER_FAILED'),
      'Payout must throw STRIPE_TRANSFER_FAILED error');
  });

  it('payout.ts should NOT write paid status without transfer.id', () => {
    const payout = readFile('src/services/payout.ts');
    // The guard must appear BEFORE the status='paid' write
    const guardIdx = payout.indexOf('STRIPE_TRANSFER_FAILED');
    const paidIdx = payout.indexOf("status = 'paid'");
    assert.ok(guardIdx > 0, 'Guard must exist');
    assert.ok(paidIdx > 0, 'Paid write must exist');
    assert.ok(guardIdx < paidIdx, 'Guard must appear before paid status write');
  });
});

// ─── P0: Blockchain Runtime Consolidation ─────────────────────────────────

describe('P0-Fix6: Blockchain — ArcMasterworks consolidation', () => {
  it('contractService.ts should support ARC_MASTERWORKS_ADDRESS', () => {
    const svc = readFile('src/services/blockchain/contractService.ts');
    assert.ok(svc.includes('ARC_MASTERWORKS_ADDRESS'),
      'contractService should reference ARC_MASTERWORKS_ADDRESS');
  });

  it('contractService.ts should include ArcMasterworks ABI', () => {
    const svc = readFile('src/services/blockchain/contractService.ts');
    assert.ok(svc.includes('ARC_MASTERWORKS_ABI') || svc.includes('mintMasterwork'),
      'contractService should include ArcMasterworks ABI');
  });

  it('contractService.ts should log deprecation warning for legacy NFT_CONTRACT_ADDRESS', () => {
    const svc = readFile('src/services/blockchain/contractService.ts');
    assert.ok(svc.includes('migrate to ARC_MASTERWORKS_ADDRESS'),
      'Should warn about legacy NFT_CONTRACT_ADDRESS');
  });

  it('nftMintingQueue.ts should default to polygon-amoy', () => {
    const queue = readFile('src/jobs/nftMintingQueue.ts');
    assert.ok(queue.includes('polygon-amoy'),
      'Minting queue should default to polygon-amoy');
    assert.ok(!queue.includes("'polygon-mumbai'"),
      'Minting queue should NOT default to polygon-mumbai');
  });

  it('nftMintingQueue.ts should prefer ARC_MASTERWORKS_ADDRESS', () => {
    const queue = readFile('src/jobs/nftMintingQueue.ts');
    assert.ok(queue.includes('ARC_MASTERWORKS_ADDRESS'),
      'Minting queue should check ARC_MASTERWORKS_ADDRESS');
  });
});

// ─── P1: Dockerfile — sqlite3 for backup ─────────────────────────────────

describe('P1-Fix7: Dockerfile — sqlite3 installed', () => {
  it('should install sqlite in production stage', () => {
    const dockerfile = readFile('Dockerfile');
    const productionStage = dockerfile.split('Stage 2')[1] || dockerfile.split('production')[1] || '';
    assert.ok(productionStage.includes('sqlite') || dockerfile.includes('apk add --no-cache sqlite'),
      'Production image must install sqlite for backup scripts');
  });

  it('should provision /public assets path for fastify-static', () => {
    const dockerfile = readFile('Dockerfile');
    assert.ok(
      dockerfile.includes('COPY public/ ./public/') || dockerfile.includes('mkdir -p public'),
      'Production image should include a /public path for fastify-static'
    );
  });
});

// ─── P1: K8s Secrets Governance ──────────────────────────────────────────

describe('P1-Fix8: K8s secrets — removed from base kustomization', () => {
  it('base kustomization.yaml should NOT reference secrets.yaml', () => {
    const kustomize = readFile('infra/k8s/base/kustomization.yaml');
    const resourceLines = kustomize.split('\n').filter(l =>
      l.trim().startsWith('- ') && !l.trim().startsWith('# ')
    );
    const secretsResource = resourceLines.find(l => l.includes('secrets.yaml'));
    assert.ok(!secretsResource, 'secrets.yaml should NOT be listed as a resource in base');
  });

  it('secrets.yaml should be renamed to .template', () => {
    assert.ok(
      existsSync(join(ROOT, 'infra/k8s/base/secrets.yaml.template')),
      'secrets.yaml.template should exist'
    );
    assert.ok(
      !existsSync(join(ROOT, 'infra/k8s/base/secrets.yaml')),
      'secrets.yaml should be removed (renamed to .template)'
    );
  });
});

// ─── P1: CI Security Gate ────────────────────────────────────────────────

describe('P1-Fix9: CI — production npm audit blocking', () => {
  it('production npm audit lines should NOT have || true', () => {
    const ci = readFile('.github/workflows/ci.yml');
    const blockingAuditLines = ci
      .split('\n')
      .filter((line) => line.includes('npm audit') && line.includes('--omit=dev'));

    assert.ok(blockingAuditLines.length >= 2, 'Expected at least two blocking production audit lines');

    for (const line of blockingAuditLines) {
      assert.ok(!line.includes('|| true'), `production npm audit line should be blocking: ${line.trim()}`);
    }
  });
});

// ─── P1: Blockchain Defaults ─────────────────────────────────────────────

describe('P1-Fix10: Blockchain defaults alignment', () => {
  it('.env.example should reference polygon-amoy', () => {
    const env = readFile('.env.example');
    assert.ok(env.includes('polygon-amoy'), '.env.example should reference polygon-amoy');
  });

  it('.env.example should include ARC_MASTERWORKS_ADDRESS', () => {
    const env = readFile('.env.example');
    assert.ok(env.includes('ARC_MASTERWORKS_ADDRESS'), '.env.example should include ARC_MASTERWORKS_ADDRESS');
  });

  it('.env.example should include ARC_MINTER_ADDRESS', () => {
    const env = readFile('.env.example');
    assert.ok(env.includes('ARC_MINTER_ADDRESS'), '.env.example should include ARC_MINTER_ADDRESS');
  });

  it('.env.example should mark NFT_CONTRACT_ADDRESS as DEPRECATED', () => {
    const env = readFile('.env.example');
    const nftLine = env.split('\n').find(l => l.includes('NFT_CONTRACT_ADDRESS'));
    assert.ok(nftLine?.includes('DEPRECATED') || nftLine?.includes('deprecated'),
      'NFT_CONTRACT_ADDRESS should be marked DEPRECATED');
  });

  it('hardhat.config.cjs should default to Amoy RPC', () => {
    const config = readFile('hardhat.config.cjs');
    assert.ok(config.includes('amoy.polygon.technology') || config.includes('rpc-amoy'),
      'Hardhat default RPC should be Amoy');
    assert.ok(!config.includes('rpc-mumbai.maticvigil.com'),
      'Hardhat default should NOT be Mumbai');
  });
});

// ─── P2: CODEOWNERS Granularity ──────────────────────────────────────────

describe('P2-Fix11: CODEOWNERS — granular ownership', () => {
  const codeowners = readFile('CODEOWNERS');

  it('should have path-based ownership for contracts/', () => {
    assert.ok(codeowners.includes('contracts/'), 'CODEOWNERS should cover contracts/');
  });

  it('should have path-based ownership for db/migrations/', () => {
    assert.ok(codeowners.includes('db/migrations/'), 'CODEOWNERS should cover db/migrations/');
  });

  it('should have path-based ownership for .github/workflows/', () => {
    assert.ok(codeowners.includes('.github/workflows/'), 'CODEOWNERS should cover workflows');
  });

  it('should have path-based ownership for infra/', () => {
    assert.ok(codeowners.includes('infra/'), 'CODEOWNERS should cover infra/');
  });

  it('should have path-based ownership for src/auth/', () => {
    assert.ok(codeowners.includes('src/auth/'), 'CODEOWNERS should cover src/auth/');
  });

  it('should have Dockerfile in ownership', () => {
    assert.ok(codeowners.includes('Dockerfile'), 'CODEOWNERS should cover Dockerfile');
  });
});

// ─── P2: .gitignore Hygiene ──────────────────────────────────────────────

describe('P2-Fix11: .gitignore — web portal artifacts', () => {
  const gitignore = readFile('.gitignore');

  it('should ignore web/**/.next/', () => {
    assert.ok(gitignore.includes('web/**/.next'), '.gitignore should ignore .next portal build dirs');
  });

  it('should ignore Playwright/Vitest generated outputs', () => {
    assert.ok(
      gitignore.includes('web/playwright-report/'),
      '.gitignore should ignore web/playwright-report/'
    );
    assert.ok(
      gitignore.includes('web/test-results/'),
      '.gitignore should ignore web/test-results/'
    );
  });

  it('should ignore portal tsbuildinfo files', () => {
    assert.ok(
      gitignore.includes('web/*/tsconfig.tsbuildinfo'),
      '.gitignore should ignore web/*/tsconfig.tsbuildinfo'
    );
  });

  it('should ignore chain artifacts', () => {
    assert.ok(gitignore.includes('/chain/cache/') || gitignore.includes('chain/cache'),
      '.gitignore should ignore chain/cache/');
    assert.ok(gitignore.includes('/chain/artifacts/') || gitignore.includes('chain/artifacts'),
      '.gitignore should ignore chain/artifacts/');
  });
});

describe('P2-Fix13: CI gate includes generated artifact index checks', () => {
  const pkg = JSON.parse(readFile('package.json'));

  it('package.json should define gate:no-generated-artifacts', () => {
    assert.equal(
      typeof pkg.scripts['gate:no-generated-artifacts'],
      'string',
      'Missing gate:no-generated-artifacts script'
    );
    assert.ok(
      pkg.scripts['gate:no-generated-artifacts'].includes('gate-no-generated-artifacts-tracked.mjs'),
      'gate:no-generated-artifacts should run gate-no-generated-artifacts-tracked.mjs'
    );
  });

  it('gate:all should execute gate:no-generated-artifacts', () => {
    assert.ok(
      pkg.scripts['gate:all'].includes('gate:no-generated-artifacts'),
      'gate:all should include gate:no-generated-artifacts'
    );
  });
});

describe('P2-Fix17: Node runtime consistency gate', () => {
  const pkg = JSON.parse(readFile('package.json'));
  const webPkg = JSON.parse(readFile('web/package.json'));
  const chainPkg = JSON.parse(readFile('chain/package.json'));
  const nvmrc = readFile('.nvmrc').trim();
  const nodeVersion = readFile('.node-version').trim();
  const dockerfile = readFile('Dockerfile');
  const portalDockerfile = readFile('web/Dockerfile.portal');

  it('package.json should define gate:node-version', () => {
    assert.equal(
      typeof pkg.scripts['gate:node-version'],
      'string',
      'Missing gate:node-version script'
    );
    assert.ok(
      pkg.scripts['gate:node-version'].includes('scripts/gate-node-version.mjs'),
      'gate:node-version should run scripts/gate-node-version.mjs'
    );
  });

  it('gate:all should execute gate:node-version', () => {
    assert.ok(
      pkg.scripts['gate:all'].includes('gate:node-version'),
      'gate:all should include gate:node-version'
    );
  });

  it('.nvmrc and .node-version should match', () => {
    assert.equal(nvmrc, nodeVersion, '.nvmrc and .node-version should match');
  });

  it('root/web/chain package engines.node should align to .nvmrc minimum', () => {
    const expectedRange = expectedNodeEngineFromVersion(nvmrc);
    assert.equal(pkg.engines?.node, expectedRange, 'root engines.node mismatch');
    assert.equal(webPkg.engines?.node, expectedRange, 'web engines.node mismatch');
    assert.equal(chainPkg.engines?.node, expectedRange, 'chain engines.node mismatch');
  });

  it('CI/CD workflows should pin Node 22 runtime', () => {
    const ci = readFile('.github/workflows/ci.yml');
    const cd = readFile('.github/workflows/cd.yml');
    assert.ok(ci.includes('node-version: "22"'), 'CI should pin node-version "22"');
    assert.ok(cd.includes('NODE_VERSION: "22"'), 'CD should set NODE_VERSION to "22"');
  });

  it('Docker base images should align to the .nvmrc major runtime', () => {
    const nodeMajor = nvmrc.trim().replace(/^v/, '').split('.')[0];
    const expectedBuilder = new RegExp(`FROM\\s+node:${nodeMajor}-alpine\\s+AS\\s+builder`, 'i');
    const expectedProduction = new RegExp(`FROM\\s+node:${nodeMajor}-alpine\\s+AS\\s+production`, 'i');

    assert.ok(
      expectedBuilder.test(dockerfile),
      `Dockerfile builder stage should use node:${nodeMajor}-alpine`
    );
    assert.ok(
      expectedProduction.test(dockerfile),
      `Dockerfile production stage should use node:${nodeMajor}-alpine`
    );
    assert.ok(
      expectedBuilder.test(portalDockerfile),
      `web/Dockerfile.portal builder stage should use node:${nodeMajor}-alpine`
    );
    assert.ok(
      expectedProduction.test(portalDockerfile),
      `web/Dockerfile.portal production stage should use node:${nodeMajor}-alpine`
    );
  });
});

describe('P2-Fix15: Contract tooling isolated to chain package', () => {
  const rootPkg = JSON.parse(readFile('package.json'));
  const chainPkg = JSON.parse(readFile('chain/package.json'));

  it('root package should not contain hardhat/plugin tooling deps', () => {
    const forbidden = [
      'hardhat',
      '@nomicfoundation/hardhat-toolbox',
      '@nomicfoundation/hardhat-ethers',
      '@nomicfoundation/hardhat-ethers-chai-matchers',
      '@nomicfoundation/hardhat-mocha',
      '@nomicfoundation/hardhat-network-helpers',
    ];
    for (const dep of forbidden) {
      const rootHasDep = Boolean(
        rootPkg.dependencies?.[dep] ||
        rootPkg.devDependencies?.[dep] ||
        rootPkg.optionalDependencies?.[dep]
      );
      assert.equal(rootHasDep, false, `root package should not contain ${dep}`);
    }
  });

  it('chain package should contain hardhat + required plugin deps', () => {
    const required = [
      'hardhat',
      '@nomicfoundation/hardhat-ethers',
      '@nomicfoundation/hardhat-ethers-chai-matchers',
      '@nomicfoundation/hardhat-mocha',
      '@nomicfoundation/hardhat-network-helpers',
    ];
    for (const dep of required) {
      const chainHasDep = Boolean(
        chainPkg.dependencies?.[dep] ||
        chainPkg.devDependencies?.[dep] ||
        chainPkg.optionalDependencies?.[dep]
      );
      assert.equal(chainHasDep, true, `chain package should contain ${dep}`);
    }
  });

  it('gate:all should execute gate:no-root-contract-devdeps', () => {
    assert.ok(
      rootPkg.scripts['gate:all'].includes('gate:no-root-contract-devdeps'),
      'gate:all should include gate:no-root-contract-devdeps'
    );
  });
});

describe('P2-Fix18: Migration safety approvals are enforced', () => {
  const pkg = JSON.parse(readFile('package.json'));
  const approvals = JSON.parse(readFile('db/migrations/destructive-operations-approvals.json'));

  it('package.json should define gate:migration-safety-approvals', () => {
    assert.equal(
      typeof pkg.scripts['gate:migration-safety-approvals'],
      'string',
      'Missing gate:migration-safety-approvals script'
    );
    assert.ok(
      pkg.scripts['gate:migration-safety-approvals'].includes('scripts/gate-migration-safety-approvals.mjs'),
      'gate:migration-safety-approvals should run scripts/gate-migration-safety-approvals.mjs'
    );
  });

  it('gate:all should execute gate:migration-safety-approvals', () => {
    assert.ok(
      pkg.scripts['gate:all'].includes('gate:migration-safety-approvals'),
      'gate:all should include gate:migration-safety-approvals'
    );
  });

  it('approvals registry should include required destructive signatures', () => {
    const signatures = approvals.approvals.map((entry: { file: string; label: string; count: number }) =>
      `${entry.file}|${entry.label}|${entry.count}`
    );

    const required = [
      '013_shop_floor_print_workflow_hardening.sql|DROP TABLE|2',
      '019_audit_taxonomy_fix.sql|DROP TABLE|1',
      '020_holder_rewards_idempotency.sql|DROP TABLE|1',
      '021_tokens_nft_chain_amoy.sql|DROP TABLE|1',
      '024_financial_ledger_event_spine.sql|DROP TRIGGER|3',
      '051_fix_time_utility_views.sql|DROP VIEW|8',
    ];

    for (const signature of required) {
      assert.ok(signatures.includes(signature), `Missing destructive approval signature: ${signature}`);
    }
  });
});

describe('P1-Fix19: SLO burn-rate + performance gate + rollback automation', () => {
  const alerts = readFile('infra/prometheus/alert-rules.yml');
  const ci = readFile('.github/workflows/ci.yml');
  const cd = readFile('.github/workflows/cd.yml');
  const metrics = readFile('src/services/metrics.ts');
  const loadReadHeavy = readFile('tests/benchmarks/load-read-heavy.ts');
  const loadMixed = readFile('tests/benchmarks/load-mixed.ts');
  const loadGateScript = readFile('scripts/gate-load-slo.sh');
  const pkg = JSON.parse(readFile('package.json'));

  it('Prometheus alert rules should define multi-window SLO burn-rate alerts', () => {
    assert.ok(alerts.includes('arc:slo_burn_rate_5m'), 'Missing 5m burn-rate recording rule');
    assert.ok(alerts.includes('arc:slo_burn_rate_1h'), 'Missing 1h burn-rate recording rule');
    assert.ok(alerts.includes('SLOAvailabilityErrorBudgetBurnCritical'),
      'Missing critical SLO burn-rate alert');
    assert.ok(alerts.includes('SLOAvailabilityErrorBudgetBurnHigh'),
      'Missing high SLO burn-rate alert');
    assert.ok(alerts.includes('arc_requests_server_errors_total'),
      'SLO should use server-error counter for availability burn calculation');
  });

  it('metrics exporter should emit 4xx/5xx counters for SLO math', () => {
    assert.ok(metrics.includes('arc_requests_client_errors_total'),
      'Metrics exporter should emit client error counter');
    assert.ok(metrics.includes('arc_requests_server_errors_total'),
      'Metrics exporter should emit server error counter');
  });

  it('CI should include a blocking performance-gate job wired into CI status', () => {
    assert.ok(ci.includes('performance-gate:'), 'CI should define performance-gate job');
    assert.ok(ci.includes('bash scripts/gate-load-slo.sh'), 'CI should run load SLO gate script');
    assert.ok(ci.includes('needs.performance-gate.result'),
      'CI status job should require performance-gate success');
    assert.ok(
      ci.includes('--experimental-strip-types') && ci.includes('--test-concurrency=1'),
      'CI backend tests should use strip-types and serialized test concurrency for Node 22 stability'
    );
  });

  it('package scripts should expose gate:load-slo', () => {
    assert.equal(
      typeof pkg.scripts['gate:load-slo'],
      'string',
      'Missing gate:load-slo script'
    );
    assert.ok(
      pkg.scripts['gate:load-slo'].includes('scripts/gate-load-slo.sh'),
      'gate:load-slo should run scripts/gate-load-slo.sh'
    );
  });

  it('load SLO gate should execute TS benchmarks with Node strip-types enabled', () => {
    assert.ok(
      loadGateScript.includes('node --experimental-strip-types --test'),
      'gate-load-slo should use --experimental-strip-types for .ts benchmarks on Node 22'
    );
  });

  it('CD should capture baseline revisions and auto-rollback on deployment failure', () => {
    assert.ok(cd.includes('Capture baseline deployment revisions'),
      'CD should capture baseline revisions before rollout');
    assert.ok(cd.includes('Auto rollback to baseline revisions on failure'),
      'CD should include auto-rollback step');
    assert.ok(cd.includes('rollout status deployment/arc-artist'),
      'CD should verify artist portal rollout');
    assert.ok(cd.includes('rollout status deployment/arc-lab'),
      'CD should verify lab portal rollout');
  });

  it('HTTP load benchmarks should target discover endpoint (not removed featured route)', () => {
    assert.ok(loadReadHeavy.includes('/v1/marketplace/discover'),
      'Read-heavy benchmark should target discover endpoint');
    assert.ok(loadMixed.includes('/v1/marketplace/discover'),
      'Mixed benchmark should target discover endpoint');
    assert.ok(!loadReadHeavy.includes('/v1/marketplace/featured'),
      'Read-heavy benchmark should not target removed featured endpoint');
    assert.ok(!loadMixed.includes('/v1/marketplace/featured'),
      'Mixed benchmark should not target removed featured endpoint');
  });
});

describe('P2-Fix14: Web bundle budget gate wiring', () => {
  const webPkg = JSON.parse(readFile('web/package.json'));

  it('web package should define gate:bundle-budgets script', () => {
    assert.equal(
      typeof webPkg.scripts['gate:bundle-budgets'],
      'string',
      'Missing web gate:bundle-budgets script'
    );
    assert.ok(
      webPkg.scripts['gate:bundle-budgets'].includes('scripts/gate-bundle-budgets.mjs'),
      'gate:bundle-budgets should run scripts/gate-bundle-budgets.mjs'
    );
  });

  it('web build should run bundle budget gate after builds', () => {
    assert.ok(
      webPkg.scripts.build.includes('gate:bundle-budgets'),
      'web build should include gate:bundle-budgets'
    );
  });
});

describe('P1-Fix20: Release go/no-go gate wiring', () => {
  const pkg = JSON.parse(readFile('package.json'));
  const releaseGate = readFile('scripts/release-gate.mjs');
  const checklist = readFile('docs/operations/RELEASE_GO_NO_GO_CHECKLIST.md');

  it('package scripts should expose release gate commands', () => {
    assert.equal(
      typeof pkg.scripts['release:gate'],
      'string',
      'Missing release:gate script'
    );
    assert.equal(
      typeof pkg.scripts['release:gate:smoke'],
      'string',
      'Missing release:gate:smoke script'
    );
    assert.ok(
      pkg.scripts['release:gate'].includes('scripts/release-gate.mjs'),
      'release:gate should execute scripts/release-gate.mjs'
    );
  });

  it('release gate script should emit summary artifacts and go/no-go decision', () => {
    assert.ok(
      releaseGate.includes("'release-gate'") || releaseGate.includes('"release-gate"'),
      'release gate should target release-gate report directory'
    );
    assert.ok(releaseGate.includes('Decision: ${decision}') || releaseGate.includes('Decision: '), 'release gate should print decision');
    assert.ok(releaseGate.includes('summary.md'), 'release gate should write summary.md');
    assert.ok(releaseGate.includes('summary.json'), 'release gate should write summary.json');
    assert.ok(releaseGate.includes('latest.md'), 'release gate should write latest.md pointer');
  });

  it('operations checklist should document release:gate command and report outputs', () => {
    assert.ok(checklist.includes('npm run release:gate'),
      'Checklist should document npm run release:gate');
    assert.ok(checklist.includes('reports/release-gate/latest.md'),
      'Checklist should include latest report path');
  });
});

// ─── P2: Edition Uniqueness Guard ────────────────────────────────────────

describe('P2-Fix12: ArcMasterworks — edition uniqueness', () => {
  const contract = readFile('contracts/ArcMasterworks.sol');

  it('should have editionMinted mapping', () => {
    assert.ok(contract.includes('editionMinted'), 'Contract should have editionMinted mapping');
  });

  it('should check EDITION_ALREADY_MINTED', () => {
    assert.ok(contract.includes('EDITION_ALREADY_MINTED'),
      'Contract should enforce EDITION_ALREADY_MINTED');
  });

  it('should compute editionKey from editionId + editionNo', () => {
    assert.ok(
      contract.includes('keccak256') && contract.includes('editionId') && contract.includes('editionNo'),
      'Edition key should be keccak256(editionId, editionNo)'
    );
  });

  it('uniqueness check should only apply when editionId > 0', () => {
    // The else branch handles edition mints
    const lines = contract.split('\n');
    const editionCheckLine = lines.findIndex(l => l.includes('EDITION_ALREADY_MINTED'));
    const ifLine = lines.findIndex(l => l.includes('editionId == 0'));
    assert.ok(editionCheckLine > ifLine,
      'Edition uniqueness check should be in the else branch after editionId == 0 check');
  });
});

describe('P2-Fix16: Chain Hardhat 3 test runner wiring', () => {
  const chainConfig = readFile('chain/hardhat.config.js');
  const arcMasterworksTest = readFile('chain/test/ArcMasterworks.test.cjs');
  const arcMinterTest = readFile('chain/test/ArcMinter.test.cjs');
  const royaltySplitterTest = readFile('chain/test/RoyaltySplitter.test.cjs');
  const testFiles = [arcMasterworksTest, arcMinterTest, royaltySplitterTest];

  it('chain hardhat config should register mocha + network helper plugins', () => {
    assert.ok(
      chainConfig.includes('hardhatMocha'),
      'chain hardhat config must register hardhatMocha plugin'
    );
    assert.ok(
      chainConfig.includes('hardhatNetworkHelpers'),
      'chain hardhat config must register hardhatNetworkHelpers plugin'
    );
  });

  it('chain tests should use network.connect() for Hardhat 3 ethers access', () => {
    for (const file of testFiles) {
      assert.ok(
        file.includes('await network.connect()'),
        'chain tests must use network.connect() to access ethers'
      );
      assert.ok(
        file.includes('connection.networkHelpers.loadFixture'),
        'chain tests must load fixtures from connection.networkHelpers'
      );
    }
  });

  it('chain tests should avoid deprecated .reverted matcher', () => {
    const deprecatedRevertedMatcher = /\.to\.be\.reverted(?!With|Without|WithCustomError|WithPanic)\b/;
    for (const file of testFiles) {
      assert.equal(
        deprecatedRevertedMatcher.test(file),
        false,
        'chain tests should not use deprecated .to.be.reverted matcher'
      );
    }
  });
});
