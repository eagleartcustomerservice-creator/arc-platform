import { readFileSync } from 'node:fs';
import path from 'node:path';

const files = [
  'docker-compose.yml',
  '.github/workflows/cd.yml',
  'infra/k8s/base/api-deployment.yaml',
  'infra/k8s/base/portals.yaml',
  'infra/k8s/base/backup-cronjob.yaml',
];

const violations = [];

for (const relPath of files) {
  const fullPath = path.join(process.cwd(), relPath);
  const content = readFileSync(fullPath, 'utf8');
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (relPath === '.github/workflows/cd.yml') {
      if (/\$\{\{\s*env\.REGISTRY\s*\}\}\/\$\{\{\s*env\.IMAGE_PREFIX\s*\}\}-[a-z-]+:latest\b/.test(line)) {
        violations.push({ file: relPath, line: i + 1, value: line.trim() });
      }
      continue;
    }

    const match = line.match(/^\s*image:\s*([^\s#]+)\s*$/);
    if (!match) continue;
    const imageRef = match[1];
    if (/:latest(?:@|$)/.test(imageRef)) {
      violations.push({ file: relPath, line: i + 1, value: imageRef });
    }
  }
}

if (violations.length > 0) {
  console.error('GATE FAIL: mutable :latest image refs are not allowed in deploy manifests/workflows');
  for (const violation of violations) {
    console.error(`${violation.file}:${violation.line} -> ${violation.value}`);
  }
  process.exit(1);
}

console.log('GATE PASS: no-latest-images');
