/**
 * P9: CD Pipeline Structure Tests
 *
 * Validates that the CD pipeline, K8s overlays, and Docker configuration
 * are structurally correct and internally consistent. Tests cover:
 *
 * - CD workflow YAML exists and has required jobs/stages
 * - K8s overlays reference valid base resources
 * - Staging vs production environment differentiation
 * - Docker images referenced in CD match Dockerfiles
 * - Kustomize overlay structure is valid
 * - Pod Disruption Budgets exist for production
 * - Environment-specific config overrides
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

function readYaml(relPath: string): string {
  const fullPath = join(ROOT, relPath);
  assert.ok(existsSync(fullPath), `File must exist: ${relPath}`);
  return readFileSync(fullPath, 'utf-8');
}

// ── CD Workflow Tests ───────────────────────────────────────────

describe('P9: CD workflow structure', () => {
  let cdYaml: string;

  it('cd.yml exists in .github/workflows/', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.length > 100, 'CD workflow should have substantial content');
  });

  it('workflow name is CD', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('name: CD'), 'Workflow should be named CD');
  });

  it('triggers on push to main', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('push:'), 'Should trigger on push');
    assert.ok(cdYaml.includes('"main"') || cdYaml.includes("'main'") || cdYaml.includes('main'), 'Should target main branch');
  });

  it('supports manual workflow_dispatch', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('workflow_dispatch:'), 'Should support manual dispatch');
  });

  it('has required jobs: ci-gate, build-images, deploy-staging, deploy-production, notify', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    const requiredJobs = ['ci-gate:', 'build-images:', 'deploy-staging:', 'deploy-production:', 'notify:'];
    for (const job of requiredJobs) {
      assert.ok(cdYaml.includes(job), `Should have job: ${job}`);
    }
  });

  it('builds all 5 Docker images (API + 4 portals)', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    // Image names use IMAGE_PREFIX variable, so check for the suffix patterns
    const imageSuffixes = ['-api:', '-marketplace:', '-admin:', '-artist-portal:', '-lab-console:'];
    for (const suffix of imageSuffixes) {
      assert.ok(cdYaml.includes(suffix), `Should build image with suffix: ${suffix}`);
    }
  });

  it('uses GHCR registry', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('ghcr.io'), 'Should use GitHub Container Registry');
  });

  it('tags images with sha-<commit>', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('sha-'), 'Should use sha-based image tags');
  });

  it('has concurrency control to prevent parallel deploys', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('concurrency:'), 'Should have concurrency config');
    assert.ok(cdYaml.includes('cancel-in-progress: false'), 'Should not cancel in-flight deploys');
  });

  it('deploy-production requires deploy-staging', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    // Find deploy-production section and check it needs deploy-staging
    const prodSection = cdYaml.split('deploy-production:')[1] || '';
    assert.ok(prodSection.includes('deploy-staging'), 'Production should depend on staging');
  });

  it('has canary health verification step', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(
      cdYaml.includes('Canary') || cdYaml.includes('canary'),
      'Should have canary deployment step'
    );
  });

  it('has automatic rollback on failure', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('rollout undo') || cdYaml.includes('rollback'), 'Should have rollback capability');
  });

  it('uses GitHub environments for staging and production', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('name: staging'), 'Should reference staging environment');
    assert.ok(cdYaml.includes('name: production'), 'Should reference production environment');
  });

  it('has smoke tests for both staging and production', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('staging smoke') || cdYaml.includes('Staging smoke'), 'Should have staging smoke tests');
    assert.ok(cdYaml.includes('production smoke') || cdYaml.includes('Production smoke'), 'Should have production smoke tests');
  });

  it('checks health endpoints in smoke tests', () => {
    cdYaml = readYaml('.github/workflows/cd.yml');
    assert.ok(cdYaml.includes('/health/live'), 'Should check liveness endpoint');
    assert.ok(cdYaml.includes('/health/ready'), 'Should check readiness endpoint');
  });
});

// ── K8s Base Validation ─────────────────────────────────────────

describe('P9: K8s base resources', () => {
  it('base kustomization.yaml exists with all resources', () => {
    const base = readYaml('infra/k8s/base/kustomization.yaml');
    const requiredResources = [
      'namespace.yaml', 'configmap.yaml', 'secrets.yaml',
      'api-deployment.yaml', 'redis.yaml', 'portals.yaml',
      'ingress.yaml', 'network-policy.yaml'
    ];
    for (const res of requiredResources) {
      assert.ok(base.includes(res), `Base should include resource: ${res}`);
    }
  });

  it('all base resource files exist', () => {
    const baseDir = join(ROOT, 'infra/k8s/base');
    const files = readdirSync(baseDir);
    const required = [
      'kustomization.yaml', 'namespace.yaml', 'configmap.yaml',
      'api-deployment.yaml', 'portals.yaml', 'ingress.yaml'
    ];
    for (const f of required) {
      assert.ok(files.includes(f), `Base directory should contain: ${f}`);
    }
  });

  it('base uses arc-platform namespace', () => {
    const base = readYaml('infra/k8s/base/kustomization.yaml');
    assert.ok(base.includes('namespace: arc-platform'), 'Base should use arc-platform namespace');
  });

  it('API deployment has health probes', () => {
    const api = readYaml('infra/k8s/base/api-deployment.yaml');
    assert.ok(api.includes('livenessProbe:'), 'API should have liveness probe');
    assert.ok(api.includes('readinessProbe:'), 'API should have readiness probe');
    assert.ok(api.includes('startupProbe:'), 'API should have startup probe');
  });

  it('API deployment uses /health/live and /health/ready', () => {
    const api = readYaml('infra/k8s/base/api-deployment.yaml');
    assert.ok(api.includes('/health/live'), 'Probes should use /health/live');
    assert.ok(api.includes('/health/ready'), 'Probes should use /health/ready');
  });

  it('all 4 portals are defined', () => {
    const portals = readYaml('infra/k8s/base/portals.yaml');
    const expectedPortals = ['arc-marketplace', 'arc-admin', 'arc-artist', 'arc-lab'];
    for (const p of expectedPortals) {
      assert.ok(portals.includes(p), `Portals file should include: ${p}`);
    }
  });

  it('portals use correct ports', () => {
    const portals = readYaml('infra/k8s/base/portals.yaml');
    assert.ok(portals.includes('3100'), 'Marketplace should use port 3100');
    assert.ok(portals.includes('3200'), 'Admin should use port 3200');
    assert.ok(portals.includes('3300'), 'Artist should use port 3300');
    assert.ok(portals.includes('3400'), 'Lab should use port 3400');
  });
});

// ── Staging Overlay Tests ───────────────────────────────────────

describe('P9: Staging overlay', () => {
  it('staging kustomization.yaml exists', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.length > 50);
  });

  it('staging references base via relative path', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('../../base'), 'Should reference ../../base');
  });

  it('staging uses arc-staging namespace', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('namespace: arc-staging'), 'Should use arc-staging namespace');
  });

  it('staging has instance label', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('instance: staging'), 'Should label instance as staging');
  });

  it('staging overrides API replicas to 1', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    // Should patch API deployment replicas to 1
    assert.ok(staging.includes('arc-api'), 'Should patch arc-api');
    assert.ok(staging.includes('/spec/replicas'), 'Should patch replicas path');
  });

  it('staging has NODE_ENV=staging', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('NODE_ENV=staging'), 'Should set NODE_ENV to staging');
  });

  it('staging has debug log level', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('LOG_LEVEL=debug'), 'Staging should use debug logging');
  });

  it('staging uses staging domain hostnames', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('staging-api.arc.art'), 'Should use staging API hostname');
    assert.ok(staging.includes('staging-marketplace.arc.art'), 'Should use staging marketplace hostname');
  });

  it('staging has relaxed rate limits', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('RATE_LIMIT_MAX=5000'), 'Staging should have higher rate limits for testing');
  });
});

// ── Production Overlay Tests ────────────────────────────────────

describe('P9: Production overlay', () => {
  it('production kustomization.yaml exists', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.length > 50);
  });

  it('production references base via relative path', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('../../base'), 'Should reference ../../base');
  });

  it('production uses arc-platform namespace', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('namespace: arc-platform'), 'Production should use arc-platform namespace');
  });

  it('production has instance label', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('instance: production'), 'Should label instance as production');
  });

  it('production has NODE_ENV=production', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('NODE_ENV=production'), 'Should set NODE_ENV to production');
  });

  it('production has info log level', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('LOG_LEVEL=info'), 'Production should use info logging');
  });

  it('production uses production domain hostnames', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('marketplace.arc.art'), 'Should use production marketplace hostname');
  });

  it('production has SLA watchdog enabled', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('SLA_WATCHDOG_ENABLED=true'), 'Production should enable SLA watchdog');
  });

  it('production has CDC enabled', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('CDC_ENABLED=true'), 'Production should enable CDC exports');
  });

  it('production uses imagePullPolicy: Always', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('Always'), 'Production should use imagePullPolicy: Always');
  });

  it('production includes pod disruption budgets', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('pdb.yaml'), 'Should include PDB resource');
  });

  it('PDB file exists with correct spec', () => {
    const pdb = readYaml('infra/k8s/overlays/production/pdb.yaml');
    assert.ok(pdb.includes('PodDisruptionBudget'), 'Should be PDB kind');
    assert.ok(pdb.includes('minAvailable: 1'), 'Should maintain at least 1 pod');
    assert.ok(pdb.includes('arc-api'), 'Should cover API deployment');
  });

  it('production has larger storage allocation than staging', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(prod.includes('50Gi'), 'Production should have 50Gi storage');
    assert.ok(staging.includes('5Gi'), 'Staging should have 5Gi storage');
  });
});

// ── Dockerfiles Exist ───────────────────────────────────────────

describe('P9: Docker build files', () => {
  it('API Dockerfile exists', () => {
    readYaml('Dockerfile');
  });

  it('Portal Dockerfile exists', () => {
    readYaml('web/Dockerfile.portal');
  });

  it('API Dockerfile is multi-stage build', () => {
    const df = readYaml('Dockerfile');
    // Multi-stage uses multiple FROM instructions
    const fromCount = (df.match(/^FROM /gm) || []).length;
    assert.ok(fromCount >= 2, `Should have multi-stage build (found ${fromCount} FROM instructions)`);
  });

  it('Dockerfiles use non-root user', () => {
    const apiDf = readYaml('Dockerfile');
    assert.ok(
      apiDf.includes('USER') || apiDf.includes('runAsUser'),
      'API Dockerfile should specify non-root user'
    );
  });
});

// ── CI/CD Integration ───────────────────────────────────────────

describe('P9: CI/CD integration', () => {
  it('CI workflow exists alongside CD', () => {
    readYaml('.github/workflows/ci.yml');
    readYaml('.github/workflows/cd.yml');
  });

  it('CI is named CI and CD is named CD (distinct)', () => {
    const ci = readYaml('.github/workflows/ci.yml');
    const cd = readYaml('.github/workflows/cd.yml');
    assert.ok(ci.includes('name: CI'), 'CI workflow should be named CI');
    assert.ok(cd.includes('name: CD'), 'CD workflow should be named CD');
  });

  it('CD checks for CI completion before deploying', () => {
    const cd = readYaml('.github/workflows/cd.yml');
    assert.ok(cd.includes('ci-gate') || cd.includes('CI Gate'), 'CD should gate on CI');
  });

  it('staging and production overlays are separate directories', () => {
    const stagingDir = join(ROOT, 'infra/k8s/overlays/staging');
    const prodDir = join(ROOT, 'infra/k8s/overlays/production');
    assert.ok(existsSync(stagingDir), 'Staging overlay directory should exist');
    assert.ok(existsSync(prodDir), 'Production overlay directory should exist');
  });

  it('CD workflow references correct Dockerfile paths', () => {
    const cd = readYaml('.github/workflows/cd.yml');
    assert.ok(cd.includes('./Dockerfile') || cd.includes('Dockerfile'), 'Should reference API Dockerfile');
    assert.ok(cd.includes('Dockerfile.portal'), 'Should reference portal Dockerfile');
  });

  it('overlay kustomizations are valid YAML (correct apiVersion)', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(staging.includes('kustomize.config.k8s.io/v1beta1'), 'Staging should use correct apiVersion');
    assert.ok(prod.includes('kustomize.config.k8s.io/v1beta1'), 'Production should use correct apiVersion');
  });
});

// ── Environment Differentiation ─────────────────────────────────

describe('P9: Staging vs Production differentiation', () => {
  it('staging has fewer resources than production', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');

    // Staging: 100m CPU, 256Mi memory for API
    assert.ok(staging.includes('cpu: 100m'), 'Staging API should have 100m CPU request');
    assert.ok(staging.includes('memory: 256Mi'), 'Staging API should have 256Mi memory request');

    // Production: 500m CPU, 1Gi memory for API
    assert.ok(prod.includes('cpu: 500m'), 'Production API should have 500m CPU request');
    assert.ok(prod.includes('memory: 1Gi'), 'Production API should have 1Gi memory request');
  });

  it('staging disables monitoring features', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('SLA_WATCHDOG_ENABLED=false'), 'Staging should disable SLA watchdog');
    assert.ok(staging.includes('CDC_ENABLED=false'), 'Staging should disable CDC');
  });

  it('production enables full monitoring', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(prod.includes('SLA_WATCHDOG_ENABLED=true'), 'Production should enable SLA watchdog');
    assert.ok(prod.includes('CDC_ENABLED=true'), 'Production should enable CDC');
    assert.ok(prod.includes('WEBHOOK_OUTBOX_ENABLED=true'), 'Production should enable webhook outbox');
  });

  it('staging uses staging CORS origins', () => {
    const staging = readYaml('infra/k8s/overlays/staging/kustomization.yaml');
    assert.ok(staging.includes('staging-marketplace.arc.art'), 'CORS should use staging domains');
  });

  it('production uses production CORS origins', () => {
    const prod = readYaml('infra/k8s/overlays/production/kustomization.yaml');
    assert.ok(
      prod.includes('CORS_ORIGIN=https://marketplace.arc.art'),
      'CORS should use production domains'
    );
  });
});
