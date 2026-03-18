#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const repoRoot = path.resolve(__dirname, '..', '..');
const webRoot = path.resolve(__dirname, '..');

const composePath = path.join(repoRoot, 'docker-compose.yml');
const dockerfilePath = path.join(webRoot, 'Dockerfile.portal');
const apiDockerfilePath = path.join(repoRoot, 'Dockerfile');
const ciWorkflowPath = path.join(repoRoot, '.github', 'workflows', 'ci.yml');
const cdWorkflowPath = path.join(repoRoot, '.github', 'workflows', 'cd.yml');

const expectedPorts = {
  marketplace: 3100,
  'artist-portal': 3200,
  admin: 3300,
  'lab-console': 3400,
};

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function parseServices(yamlText) {
  const servicesMatch = yamlText.match(/^services:\n([\s\S]*?)(?:^\w.*:|\Z)/m);
  if (!servicesMatch) {
    fail('Could not find services block in docker-compose.yml');
  }

  const serviceBlocks = new Map();
  const serviceRegex = /^  ([a-z0-9-]+):\n([\s\S]*?)(?=^  [a-z0-9-]+:\n|^volumes:|^networks:|\Z)/gm;
  let match;
  while ((match = serviceRegex.exec(servicesMatch[1])) !== null) {
    serviceBlocks.set(match[1], match[2]);
  }
  return serviceBlocks;
}

function section(block, key) {
  const regex = new RegExp(`^\\s{4}${key}:\\n([\\s\\S]*?)(?=^\\s{4}[a-z0-9_-]+:|\\Z)`, 'm');
  const match = block.match(regex);
  return match ? match[1] : '';
}

function readIntOrFail(value, message) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    fail(message);
  }
  return parsed;
}

function validateCompose() {
  const compose = readFileSync(composePath, 'utf8');
  const services = parseServices(compose);

  for (const [serviceName, expectedPort] of Object.entries(expectedPorts)) {
    const block = services.get(serviceName);
    if (!block) {
      fail(`Missing service "${serviceName}" in docker-compose.yml`);
    }

    const argsSection = section(block, 'build');
    const portalArgMatch = argsSection.match(/^\s{8}PORTAL:\s*([a-z0-9-]+)/m);
    const buildPortMatch = argsSection.match(/^\s{8}PORT:\s*(\d+)/m);
    if (!portalArgMatch || !buildPortMatch) {
      fail(`Service "${serviceName}" must define build args PORTAL and PORT`);
    }

    const portalArg = portalArgMatch[1];
    const buildPort = readIntOrFail(buildPortMatch[1], `Invalid build PORT for service "${serviceName}"`);

    if (portalArg !== serviceName) {
      fail(`Service "${serviceName}" has mismatched build PORTAL "${portalArg}"`);
    }

    if (buildPort !== expectedPort) {
      fail(`Service "${serviceName}" build PORT must be ${expectedPort}, got ${buildPort}`);
    }

    const portsSection = section(block, 'ports');
    const portMapMatch = portsSection.match(/^\s{6}-\s*"(\d+):(\d+)"/m);
    if (!portMapMatch) {
      fail(`Service "${serviceName}" must expose host:container port mapping`);
    }

    const hostPort = readIntOrFail(portMapMatch[1], `Invalid host port mapping for "${serviceName}"`);
    const containerPort = readIntOrFail(portMapMatch[2], `Invalid container port mapping for "${serviceName}"`);

    if (hostPort !== expectedPort || containerPort !== expectedPort) {
      fail(
        `Service "${serviceName}" port mapping must be "${expectedPort}:${expectedPort}", got "${hostPort}:${containerPort}"`,
      );
    }

    const envSection = section(block, 'environment');
    const envPortMatch = envSection.match(/^\s{6}PORT:\s*(\d+)/m);
    if (!envPortMatch) {
      fail(`Service "${serviceName}" must define environment PORT`);
    }
    const envPort = readIntOrFail(envPortMatch[1], `Invalid env PORT for "${serviceName}"`);
    if (envPort !== expectedPort) {
      fail(`Service "${serviceName}" environment PORT must be ${expectedPort}, got ${envPort}`);
    }
  }
}

function validatePortalDockerfile() {
  const dockerfile = readFileSync(dockerfilePath, 'utf8');

  if (!/RUN npm ci(\s|$)/.test(dockerfile)) {
    fail('web/Dockerfile.portal must install dependencies with "RUN npm ci" in builder stage');
  }

  if (/RUN npm ci --omit=dev/.test(dockerfile)) {
    fail('web/Dockerfile.portal must not use "npm ci --omit=dev" during build stage');
  }

  if (dockerfile.includes('2>/dev/null')) {
    fail('web/Dockerfile.portal contains shell redirection in Dockerfile COPY instruction');
  }

  if (!dockerfile.includes('COPY --from=builder /app/${PORTAL}/public ./${PORTAL}/public')) {
    fail('web/Dockerfile.portal must copy /public into standalone runtime image');
  }

  if (!dockerfile.includes('COPY --from=builder /app/${PORTAL}/.next/static ./${PORTAL}/.next/static')) {
    fail('web/Dockerfile.portal must copy .next/static into standalone runtime image');
  }

  if (!dockerfile.includes('WORKDIR /app/${PORTAL}')) {
    fail('web/Dockerfile.portal runtime must set WORKDIR to /app/${PORTAL}');
  }

  if (!dockerfile.includes('CMD ["node", "server.js"]')) {
    fail('web/Dockerfile.portal runtime must start standalone server with "node server.js"');
  }
}

function validateWorkflowBuildArgs() {
  const ciWorkflow = readFileSync(ciWorkflowPath, 'utf8');
  const cdWorkflow = readFileSync(cdWorkflowPath, 'utf8');

  for (const [portal, port] of Object.entries(expectedPorts)) {
    const ciPattern = new RegExp(
      `--build-arg\\s+PORTAL=${portal}[\\s\\S]{0,200}--build-arg\\s+PORT=${port}`,
      'm',
    );
    if (!ciPattern.test(ciWorkflow)) {
      fail(`CI workflow docker build args missing/mismatched for portal "${portal}" (expected port ${port})`);
    }

    const cdPattern = new RegExp(
      `PORTAL=${portal}\\s*\\n\\s*PORT=${port}`,
      'm',
    );
    if (!cdPattern.test(cdWorkflow)) {
      fail(`CD workflow docker build args missing/mismatched for portal "${portal}" (expected port ${port})`);
    }
  }
}

function validateApiHealthcheckHosts() {
  const compose = readFileSync(composePath, 'utf8');
  const apiDockerfile = readFileSync(apiDockerfilePath, 'utf8');

  if (compose.includes('http://localhost:3000/health/live')) {
    fail('docker-compose api healthcheck must use 127.0.0.1 (not localhost) to avoid IPv6 probe failures');
  }

  if (!compose.includes('http://127.0.0.1:3000/health/live')) {
    fail('docker-compose api healthcheck URL is missing expected 127.0.0.1 endpoint');
  }

  if (apiDockerfile.includes('http://localhost:3000/health/live')) {
    fail('Dockerfile healthcheck must use 127.0.0.1 (not localhost) to avoid IPv6 probe failures');
  }

  if (!apiDockerfile.includes('http://127.0.0.1:3000/health/live')) {
    fail('Dockerfile healthcheck URL is missing expected 127.0.0.1 endpoint');
  }
}

validateCompose();
validatePortalDockerfile();
validateWorkflowBuildArgs();
validateApiHealthcheckHosts();

console.log('GATE PASS: portal container config');
