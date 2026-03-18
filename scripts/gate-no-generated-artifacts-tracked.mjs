import { execFileSync } from 'node:child_process';

const disallowedTrackedPathspecs = [
  'web/playwright-report',
  'web/test-results',
  'web/*/tsconfig.tsbuildinfo',
];

let trackedFilesRaw = '';

try {
  trackedFilesRaw = execFileSync(
    'git',
    ['ls-files', '--', ...disallowedTrackedPathspecs],
    { cwd: process.cwd(), encoding: 'utf8' },
  );
} catch (error) {
  console.error('GATE FAIL: unable to inspect git index for generated artifacts');
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const trackedFiles = trackedFilesRaw
  .split('\n')
  .map(line => line.trim())
  .filter(Boolean);

if (trackedFiles.length > 0) {
  console.error('GATE FAIL: generated web artifacts are tracked in git');
  console.error('These files should be ignored/untracked to keep CI and diffs deterministic.');
  for (const file of trackedFiles) {
    console.error(` - ${file}`);
  }
  process.exit(1);
}

console.log('GATE PASS: no-generated-artifacts-tracked');
