import { readFileSync } from 'node:fs';
import path from 'node:path';

const rootPkg = JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
const chainPkg = JSON.parse(readFileSync(path.join(process.cwd(), 'chain/package.json'), 'utf8'));

const forbiddenRootDeps = [
  'hardhat',
  '@nomicfoundation/hardhat-toolbox',
  '@nomicfoundation/hardhat-ethers',
  '@nomicfoundation/hardhat-ethers-chai-matchers',
  '@nomicfoundation/hardhat-mocha',
  '@nomicfoundation/hardhat-network-helpers',
];
const requiredChainDeps = [
  'hardhat',
  '@nomicfoundation/hardhat-ethers',
  '@nomicfoundation/hardhat-ethers-chai-matchers',
  '@nomicfoundation/hardhat-mocha',
  '@nomicfoundation/hardhat-network-helpers',
];

function hasDependency(pkg, name) {
  return Boolean(pkg.dependencies?.[name] || pkg.devDependencies?.[name] || pkg.optionalDependencies?.[name]);
}

const rootViolations = forbiddenRootDeps.filter(dep => hasDependency(rootPkg, dep));
if (rootViolations.length > 0) {
  console.error('GATE FAIL: contract tooling deps must not be installed in root package');
  for (const dep of rootViolations) {
    console.error(` - root package still contains ${dep}`);
  }
  process.exit(1);
}

const missingChainDeps = requiredChainDeps.filter(dep => !hasDependency(chainPkg, dep));
if (missingChainDeps.length > 0) {
  console.error('GATE FAIL: chain tooling package is missing required dependencies');
  for (const dep of missingChainDeps) {
    console.error(` - missing ${dep} in chain/package.json`);
  }
  process.exit(1);
}

console.log('GATE PASS: root-contract-devdeps-isolated');
