import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function normalizePath(routePath) {
  let normalized = routePath.split('?')[0] || '/';
  normalized = normalized.replace(/\/{2,}/g, '/');
  if (normalized.length > 1) {
    normalized = normalized.replace(/\/+$/, '');
  }
  if (normalized === '/v1') {
    normalized = '/';
  } else if (normalized.startsWith('/v1/')) {
    normalized = normalized.slice(3);
  }
  return normalized || '/';
}

function parseRoutes(tree) {
  const routes = [];
  const lines = tree.split('\n').map((line) => line.replace(/\\s+$/, '')).filter(Boolean);
  const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
  const pathStack = [];

  for (const line of lines) {
    const match = line.match(/^(.*?)(?:├──|└──) (.+?) \((.+)\)$/);
    if (!match) continue;
    const indent = match[1];
    const segment = match[2].trim();
    const methods = match[3].split(',').map((method) => method.trim());
    const depth = Math.floor(indent.length / 4);
    const parent = depth > 0 ? (pathStack[depth - 1] ?? '') : '';
    const rawPath = `${parent}${segment}`;
    const normalizedPath = normalizePath(rawPath);
    pathStack[depth] = normalizedPath;
    pathStack.length = depth + 1;

    if (normalizedPath === '*') {
      continue;
    }
    for (const method of methods) {
      if (!allowedMethods.has(method)) continue;
      routes.push({ method, path: normalizedPath });
    }
  }

  return routes;
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-gate-routes-'));
process.env.DB_PATH = path.join(tempDir, 'arc.sqlite');

const [{ buildApp }, { ROUTE_MAP }, { CAPABILITIES }] = await Promise.all([
  import('../dist-app/app.js'),
  import('../dist-app/routes/routeMap.js'),
  import('../dist-app/auth/capabilities.js')
]);

const allowedCaps = new Set(Object.values(CAPABILITIES));

const app = await buildApp();
await app.ready();

try {
  const tree = app.printRoutes({ commonPrefix: false });
  const actualRoutes = parseRoutes(tree);
  const actualKeys = new Set(actualRoutes.map((route) => `${route.method} ${route.path}`));

  const publicKeys = new Set(
    ROUTE_MAP
      .filter((entry) => entry.auth.type === 'public')
      .map((entry) => `${entry.method} ${normalizePath(entry.path)}`)
  );

  const mapEntries = new Map();
  const mapKeys = new Set();
  const nonCapMapped = [];
  const missingCapMapping = [];

  for (const entry of ROUTE_MAP) {
    const key = `${entry.method} ${normalizePath(entry.path)}`;
    mapEntries.set(key, entry);
    mapKeys.add(key);
    if (entry.auth.type === 'cap' && !allowedCaps.has(entry.auth.cap)) {
      missingCapMapping.push(key);
    }
    if (entry.auth.type !== 'public' && entry.auth.type !== 'cap') {
      nonCapMapped.push(key);
    }
  }

  const unmapped = [];
  for (const key of actualKeys) {
    if (publicKeys.has(key)) continue;
    if (!mapEntries.has(key)) {
      unmapped.push(key);
    } else {
      const entry = mapEntries.get(key);
      if (entry.auth.type !== 'cap') {
        nonCapMapped.push(key);
      }
    }
  }

  const missing = [];
  for (const entry of ROUTE_MAP) {
    if (entry.auth.type === 'public') continue;
    const key = `${entry.method} ${normalizePath(entry.path)}`;
    if (!actualKeys.has(key)) {
      missing.push(key);
    }
  }

  if (missingCapMapping.length > 0) {
    fail(`ROUTEMAP_CAP_MISSING: ${missingCapMapping.join(', ')}`);
  }
  if (unmapped.length > 0) {
    fail(`UNMAPPED_PROTECTED_ROUTE: ${unmapped.join(', ')}`);
  }
  if (missing.length > 0) {
    fail(`MAPPED_ROUTE_MISSING: ${missing.join(', ')}`);
  }
  if (nonCapMapped.length > 0) {
    fail(`MAPPED_BUT_UNGUARDED: ${Array.from(new Set(nonCapMapped)).join(', ')}`);
  }
} finally {
  await app.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}

console.log('GATE PASS: routemap-drift');
