#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseBool(value, fallback = false) {
  if (value == null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(normalized)) return false;
  return fallback;
}

function formatDuration(ms) {
  const seconds = Math.floor(ms / 1000);
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (mins === 0) return `${seconds}s`;
  return `${mins}m ${rem}s`;
}

function appendTail(lines, chunk, maxLines = 60) {
  const split = chunk.split('\n');
  for (const line of split) {
    lines.push(line);
    if (lines.length > maxLines) {
      lines.shift();
    }
  }
}

function escapeMd(value) {
  return String(value).replace(/\|/g, '\\|');
}

function countH1(html) {
  const matches = html.match(/<h1\b/gi);
  return matches ? matches.length : 0;
}

async function fetchWithTimeout(url, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runShellCheck(check, context) {
  const startedAt = new Date().toISOString();
  const startTime = Date.now();
  const logPath = path.join(context.logDir, `${check.id}.log`);
  const logStream = createWriteStream(logPath, { flags: 'w' });
  const tailLines = [];

  console.log(`\n=== [${check.id}] ${check.name}`);
  console.log(`$ ${check.cmd}`);

  return new Promise((resolve) => {
    const execEnv = { ...process.env };
    const nodeDir = path.dirname(process.execPath);
    execEnv.PATH = `${nodeDir}:${execEnv.PATH ?? ''}`;

    const child = spawn('bash', ['-c', check.cmd], {
      cwd: path.resolve(check.cwd ?? '.'),
      env: execEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let timedOut = false;
    let timeoutHandle;
    const timeoutMs = check.timeoutMs ?? 0;
    if (timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
      }, timeoutMs);
    }

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      process.stdout.write(text);
      logStream.write(text);
      appendTail(tailLines, text);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      process.stderr.write(text);
      logStream.write(text);
      appendTail(tailLines, text);
    });

    child.on('close', (code, signal) => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      logStream.end();
      const durationMs = Date.now() - startTime;
      const status = timedOut ? 'TIMEOUT' : code === 0 ? 'PASS' : 'FAIL';
      console.log(`--- [${check.id}] ${status} (${formatDuration(durationMs)})`);

      resolve({
        id: check.id,
        name: check.name,
        type: 'shell',
        command: check.cmd,
        cwd: check.cwd ?? '.',
        required: check.required ?? true,
        status,
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs,
        logPath,
        exitCode: code,
        signal,
        tail: tailLines.join('\n').trim(),
      });
    });

    child.on('error', (error) => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      logStream.end(String(error));
      const durationMs = Date.now() - startTime;
      resolve({
        id: check.id,
        name: check.name,
        type: 'shell',
        command: check.cmd,
        cwd: check.cwd ?? '.',
        required: check.required ?? true,
        status: 'FAIL',
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs,
        logPath,
        exitCode: 1,
        signal: null,
        tail: String(error),
      });
    });
  });
}

async function runRuntimeCheck(check, context) {
  const startedAt = new Date().toISOString();
  const startTime = Date.now();
  const logPath = path.join(context.logDir, `${check.id}.log`);
  const lines = [];

  const portals = [
    {
      name: 'marketplace',
      port: 3100,
      requiredStatusOn: ['/login', '/'],
      requiredOneH1On: ['/login'],
    },
    {
      name: 'artist-portal',
      port: 3200,
      requiredStatusOn: ['/login', '/'],
      requiredOneH1On: ['/login'],
    },
    {
      name: 'admin',
      port: 3300,
      requiredStatusOn: ['/login', '/'],
      requiredOneH1On: ['/login'],
    },
    {
      name: 'lab-console',
      port: 3400,
      requiredStatusOn: ['/login', '/', '/fulfillment', '/qc', '/shipping', '/job'],
      requiredOneH1On: ['/login'],
    },
  ];

  const failures = [];

  lines.push(`Runtime endpoint checks at ${startedAt}`);
  for (const portal of portals) {
    let loginHtml = '';
    for (const route of portal.requiredStatusOn) {
      const url = `http://localhost:${portal.port}${route}`;
      let response;
      try {
        response = await fetchWithTimeout(url);
      } catch (error) {
        failures.push(`${portal.name}: failed to fetch ${url} (${String(error)})`);
        continue;
      }

      lines.push(`${portal.name} route ${route} status=${response.status}`);
      if (response.status !== 200) {
        failures.push(`${portal.name}: expected ${route} status 200, got ${response.status}`);
        continue;
      }

      if (route === '/login') {
        loginHtml = await response.text();
      }
    }

    if (!loginHtml) {
      failures.push(`${portal.name}: unable to inspect login html`);
      continue;
    }

    const cssMatch = loginHtml.match(/href="(\/_next\/static\/css\/[^"]+\.css)"/);
    if (!cssMatch) {
      failures.push(`${portal.name}: unable to find linked CSS asset on login page`);
      continue;
    }

    const cssPath = cssMatch[1];
    const cssUrl = `http://localhost:${portal.port}${cssPath}`;
    let cssResponse;
    try {
      cssResponse = await fetchWithTimeout(cssUrl);
    } catch (error) {
      failures.push(`${portal.name}: failed to fetch CSS ${cssPath} (${String(error)})`);
      continue;
    }
    lines.push(`${portal.name} css ${cssPath} status=${cssResponse.status}`);
    if (cssResponse.status !== 200) {
      failures.push(`${portal.name}: expected CSS status 200, got ${cssResponse.status} (${cssPath})`);
    }

    for (const route of portal.requiredOneH1On) {
      const url = `http://localhost:${portal.port}${route}`;
      let pageResponse;
      try {
        pageResponse = await fetchWithTimeout(url);
      } catch (error) {
        failures.push(`${portal.name}: failed to fetch ${route} for heading check (${String(error)})`);
        continue;
      }

      if (pageResponse.status !== 200) {
        failures.push(`${portal.name}: expected ${route} status 200 for heading check, got ${pageResponse.status}`);
        continue;
      }

      const html = await pageResponse.text();
      const h1Count = countH1(html);
      lines.push(`${portal.name} route ${route} h1=${h1Count}`);
      if (h1Count !== 1) {
        failures.push(`${portal.name}: expected exactly one <h1> on ${route}, got ${h1Count}`);
      }
    }
  }

  if (failures.length === 0) {
    lines.push('RUNTIME CHECK PASS');
  } else {
    lines.push('RUNTIME CHECK FAIL');
    lines.push(...failures.map((failure) => `- ${failure}`));
  }

  await fs.writeFile(logPath, `${lines.join('\n')}\n`, 'utf8');

  const durationMs = Date.now() - startTime;
  const status = failures.length === 0 ? 'PASS' : 'FAIL';
  console.log(`\n=== [${check.id}] ${check.name}`);
  for (const line of lines) {
    console.log(line);
  }
  console.log(`--- [${check.id}] ${status} (${formatDuration(durationMs)})`);

  return {
    id: check.id,
    name: check.name,
    type: 'runtime',
    command: 'http runtime checks (login/css/h1 semantics)',
    cwd: '.',
    required: check.required ?? true,
    status,
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs,
    logPath,
    exitCode: status === 'PASS' ? 0 : 1,
    signal: null,
    tail: lines.slice(-40).join('\n'),
  };
}

function buildChecks({ profile, includeChain, skipLoad, skipE2E, skipRuntime }) {
  const checks = [];

  checks.push({
    id: 'root-gate-all',
    name: 'Root policy gates',
    type: 'shell',
    cmd: 'npm run gate:all',
    cwd: '.',
    required: true,
  });
  checks.push({
    id: 'root-build-app',
    name: 'Backend build',
    type: 'shell',
    cmd: 'npm run build:app',
    cwd: '.',
    required: true,
  });

  if (profile === 'full') {
    checks.push({
      id: 'root-test',
      name: 'Backend test suite',
      type: 'shell',
      cmd: 'npm test',
      cwd: '.',
      required: true,
    });
  } else {
    checks.push({
      id: 'infra-regression',
      name: 'Infra findings regression suite',
      type: 'shell',
      cmd: 'NODE_ENV=test node --experimental-strip-types --test tests/infra/findings-fixes.test.ts',
      cwd: '.',
      required: true,
    });
  }

  if (includeChain) {
    checks.push(
      {
        id: 'chain-compile',
        name: 'Smart contract compile',
        type: 'shell',
        cmd: 'npm run chain:compile',
        cwd: '.',
        required: true,
      },
      {
        id: 'chain-test',
        name: 'Smart contract test suite',
        type: 'shell',
        cmd: 'npm run chain:test',
        cwd: '.',
        required: true,
      }
    );
  }

  if (!skipLoad) {
    checks.push({
      id: 'load-slo',
      name: 'Load SLO gate',
      type: 'shell',
      cmd: 'npm run gate:load-slo',
      cwd: '.',
      required: true,
    });
  }

  checks.push({
    id: 'web-container-gate',
    name: 'Web container config gate',
    type: 'shell',
    cmd: 'npm --prefix web run gate:container-config',
    cwd: '.',
    required: true,
  });

  if (profile === 'full') {
    checks.push(
      {
        id: 'web-lint',
        name: 'Web lint',
        type: 'shell',
        cmd: 'npm --prefix web run lint',
        cwd: '.',
        required: true,
      },
      {
        id: 'web-type-check',
        name: 'Web type-check',
        type: 'shell',
        cmd: 'npm --prefix web run type-check',
        cwd: '.',
        required: true,
      },
      {
        id: 'web-build',
        name: 'Web build + bundle budgets',
        type: 'shell',
        cmd: 'npm --prefix web run build',
        cwd: '.',
        required: true,
      },
      {
        id: 'web-test',
        name: 'Web unit test suite',
        type: 'shell',
        cmd: 'npm --prefix web run test',
        cwd: '.',
        required: true,
      }
    );

    if (!skipE2E) {
      checks.push({
        id: 'web-e2e',
        name: 'Cross-channel browser E2E',
        type: 'shell',
        cmd: 'cd web && npx playwright test e2e/marketplace.spec.ts e2e/admin.spec.ts e2e/artist.spec.ts e2e/lab.spec.ts e2e/shared.spec.ts --reporter=list',
        cwd: '.',
        required: true,
      });
    }
  }

  if (!skipRuntime) {
    checks.push({
      id: 'runtime-http',
      name: 'Live runtime endpoint and semantic checks',
      type: 'runtime',
      required: true,
    });
  }

  return checks;
}

function buildMarkdown({ runId, profile, decision, results, startedAt, finishedAt, hostname }) {
  const lines = [];
  lines.push('# Release Gate Report');
  lines.push('');
  lines.push(`- Run ID: \`${runId}\``);
  lines.push(`- Profile: \`${profile}\``);
  lines.push(`- Host: \`${hostname}\``);
  lines.push(`- Started: \`${startedAt}\``);
  lines.push(`- Finished: \`${finishedAt}\``);
  lines.push(`- Decision: **${decision}**`);
  lines.push('');
  lines.push('## Check Matrix');
  lines.push('');
  lines.push('| ID | Name | Status | Required | Duration | Command | Log |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const result of results) {
    lines.push(
      `| \`${escapeMd(result.id)}\` | ${escapeMd(result.name)} | **${result.status}** | ${result.required ? 'yes' : 'no'} | ${formatDuration(result.durationMs)} | \`${escapeMd(result.command)}\` | \`${escapeMd(result.logPath)}\` |`
    );
  }
  lines.push('');

  const blockers = results.filter((result) => result.required && result.status !== 'PASS');
  if (blockers.length > 0) {
    lines.push('## Blocking Failures');
    lines.push('');
    for (const blocker of blockers) {
      lines.push(`### ${blocker.id} — ${blocker.name}`);
      lines.push('');
      lines.push('```text');
      lines.push((blocker.tail || '').trim() || 'No output captured.');
      lines.push('```');
      lines.push('');
    }
  } else {
    lines.push('## Blocking Failures');
    lines.push('');
    lines.push('None.');
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

const cliArgs = new Set(process.argv.slice(2));
const profileArg = [...cliArgs].find((arg) => arg.startsWith('--profile='));
const profile = profileArg ? profileArg.split('=')[1] : (process.env.RELEASE_GATE_PROFILE || 'full');
if (!['full', 'smoke'].includes(profile)) {
  console.error(`Invalid profile "${profile}". Use "full" or "smoke".`);
  process.exit(1);
}

const includeChain = parseBool(process.env.RELEASE_GATE_INCLUDE_CHAIN, false);
const skipLoad = cliArgs.has('--skip-load') || parseBool(process.env.RELEASE_GATE_SKIP_LOAD, false);
const skipE2E = cliArgs.has('--skip-e2e') || parseBool(process.env.RELEASE_GATE_SKIP_E2E, false);
const skipRuntime = cliArgs.has('--skip-runtime') || parseBool(process.env.RELEASE_GATE_SKIP_RUNTIME, false);
const failFast = parseBool(process.env.RELEASE_GATE_FAIL_FAST, false);

const startedAt = new Date().toISOString();
const runId = startedAt.replace(/[:.]/g, '-');
const reportDir = path.resolve('reports', 'release-gate', runId);
const logDir = path.join(reportDir, 'logs');
await fs.mkdir(logDir, { recursive: true });

const checks = buildChecks({
  profile,
  includeChain,
  skipLoad,
  skipE2E,
  skipRuntime,
});

console.log(`Release gate run: ${runId}`);
console.log(`Profile: ${profile}`);
console.log(`Checks: ${checks.length}`);
console.log(`Fail-fast: ${failFast ? 'enabled' : 'disabled'}`);
console.log(`Reports: ${reportDir}`);

const results = [];
for (const check of checks) {
  let result;
  if (check.type === 'runtime') {
    result = await runRuntimeCheck(check, { logDir });
  } else {
    result = await runShellCheck(check, { logDir });
  }
  results.push(result);

  if (failFast && result.required && result.status !== 'PASS') {
    break;
  }
}

const finishedAt = new Date().toISOString();
const blockers = results.filter((result) => result.required && result.status !== 'PASS');
const decision = blockers.length === 0 ? 'GO' : 'NO-GO';

const summary = {
  runId,
  profile,
  hostname: os.hostname(),
  startedAt,
  finishedAt,
  decision,
  blockers: blockers.map((blocker) => blocker.id),
  checks: results,
};

const markdown = buildMarkdown({
  runId,
  profile,
  decision,
  results,
  startedAt,
  finishedAt,
  hostname: os.hostname(),
});

const summaryJsonPath = path.join(reportDir, 'summary.json');
const summaryMdPath = path.join(reportDir, 'summary.md');
const latestJsonPath = path.resolve('reports', 'release-gate', 'latest.json');
const latestMdPath = path.resolve('reports', 'release-gate', 'latest.md');
const latestRunPath = path.resolve('reports', 'release-gate', 'LATEST_RUN');

await fs.writeFile(summaryJsonPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
await fs.writeFile(summaryMdPath, markdown, 'utf8');
await fs.writeFile(latestJsonPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
await fs.writeFile(latestMdPath, markdown, 'utf8');
await fs.writeFile(latestRunPath, `${runId}\n`, 'utf8');

console.log('\nRelease gate complete.');
console.log(`Decision: ${decision}`);
console.log(`Summary: ${summaryMdPath}`);
console.log(`Latest: ${latestMdPath}`);

process.exit(blockers.length === 0 ? 0 : 1);
