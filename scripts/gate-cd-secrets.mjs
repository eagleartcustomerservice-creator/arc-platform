import { readFileSync } from 'node:fs';
import path from 'node:path';

const cdPath = path.join(process.cwd(), '.github', 'workflows', 'cd.yml');
const cd = readFileSync(cdPath, 'utf8');

const requiredSnippets = [
  'Validate required staging secrets',
  'Create/Update staging arc-secrets',
  'kubectl -n arc-staging create secret generic arc-secrets',
  'Validate required production secrets',
  'Create/Update production arc-secrets',
  'kubectl -n arc-platform create secret generic arc-secrets',
  'AUTH_BOOTSTRAP_SECRET must be empty in production',
];

const requiredSecretRefs = [
  '${{ secrets.JWT_SECRET }}',
  '${{ secrets.MEDIA_SIGNING_SECRET }}',
  '${{ secrets.METRICS_SCRAPE_TOKEN }}',
  '${{ secrets.REDIS_URL }}',
  '${{ secrets.ALERT_WEBHOOK_URL }}',
];

const requiredSecretKeys = [
  '--from-literal=JWT_SECRET=',
  '--from-literal=MEDIA_SIGNING_SECRET=',
  '--from-literal=METRICS_SCRAPE_TOKEN=',
  '--from-literal=ALERT_WEBHOOK_URL=',
  '--from-literal=REDIS_URL=',
];

for (const snippet of requiredSnippets) {
  if (!cd.includes(snippet)) {
    console.error(`GATE FAIL: cd.yml missing required secret cutover snippet: ${snippet}`);
    process.exit(1);
  }
}

for (const secretRef of requiredSecretRefs) {
  if (!cd.includes(secretRef)) {
    console.error(`GATE FAIL: cd.yml missing required secret reference: ${secretRef}`);
    process.exit(1);
  }
}

for (const key of requiredSecretKeys) {
  if (!cd.includes(key)) {
    console.error(`GATE FAIL: cd.yml missing required secret key in kubectl create secret command: ${key}`);
    process.exit(1);
  }
}

console.log('GATE PASS: cd-secret-cutover');
