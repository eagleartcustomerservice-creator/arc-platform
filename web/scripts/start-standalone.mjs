#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { cp, rm, access } from 'node:fs/promises';
import path from 'node:path';
import { constants as fsConstants } from 'node:fs';

async function exists(filePath) {
  try {
    await access(filePath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function stageAssets(portalDir, portalName) {
  const sourceStaticDir = path.join(portalDir, '.next', 'static');
  const standaloneRoot = path.join(portalDir, '.next', 'standalone', portalName);
  const targetStaticDir = path.join(standaloneRoot, '.next', 'static');
  const sourcePublicDir = path.join(portalDir, 'public');
  const targetPublicDir = path.join(standaloneRoot, 'public');

  if (!(await exists(standaloneRoot))) {
    throw new Error(
      `Standalone output missing for "${portalName}". Run "npm run build" in ${portalName} first.`,
    );
  }

  if (await exists(sourceStaticDir)) {
    await rm(targetStaticDir, { recursive: true, force: true });
    await cp(sourceStaticDir, targetStaticDir, { recursive: true, force: true });
  }

  if (await exists(sourcePublicDir)) {
    await rm(targetPublicDir, { recursive: true, force: true });
    await cp(sourcePublicDir, targetPublicDir, { recursive: true, force: true });
  }
}

async function main() {
  const [portalName, defaultPort] = process.argv.slice(2);
  if (!portalName || !defaultPort) {
    console.error('Usage: node ../scripts/start-standalone.mjs <portal-name> <default-port>');
    process.exit(1);
  }

  const portalDir = process.cwd();
  await stageAssets(portalDir, portalName);

  const entrypoint = path.join(portalDir, '.next', 'standalone', portalName, 'server.js');
  if (!(await exists(entrypoint))) {
    throw new Error(`Standalone server entrypoint not found: ${entrypoint}`);
  }

  const env = {
    ...process.env,
    PORT: process.env.PORT || defaultPort,
    HOSTNAME: process.env.HOSTNAME || '0.0.0.0',
  };

  const child = spawn(process.execPath, [entrypoint], {
    stdio: 'inherit',
    env,
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
