#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import process from 'process';
import { randomBytes, scryptSync } from 'crypto';
import Database from 'better-sqlite3';

const DEFAULTS = {
  db: process.env.ARC_DB_PATH || 'db/arc.sqlite',
  personId: process.env.ARC_LAB_PERSON_ID || 'tech1',
  password: process.env.ARC_LAB_PASSWORD || 'LabTech!2026',
  fullName: process.env.ARC_LAB_FULL_NAME || 'Lab Technician',
  email: process.env.ARC_LAB_EMAIL || null,
  identityType: process.env.ARC_LAB_IDENTITY_TYPE || 'lab_technician',
  tier: process.env.ARC_LAB_TIER || 'established',
};

function printHelp() {
  console.log(`
Bootstrap/update a local lab technician credential for EAGLE login.

Usage:
  node scripts/bootstrap-lab-tech.mjs [options]

Options:
  --db <path>             SQLite DB path (default: ${DEFAULTS.db})
  --person-id <id>        Person ID (default: ${DEFAULTS.personId})
  --password <password>   Password (default: ${DEFAULTS.password})
  --full-name <name>      Display name (default: ${DEFAULTS.fullName})
  --email <email>         Optional email (default: unset)
  --identity-type <type>  Identity type (default: ${DEFAULTS.identityType})
  --tier <tier>           Person tier (default: ${DEFAULTS.tier})
  -h, --help              Show this help
`);
}

function readFlagValue(argv, index, key) {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for --${key}`);
  }
  return value;
}

function parseArgs(argv) {
  const options = { ...DEFAULTS };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
      continue;
    }

    if (arg === '--db') {
      options.db = readFlagValue(argv, i, 'db');
      i += 1;
      continue;
    }
    if (arg === '--person-id') {
      options.personId = readFlagValue(argv, i, 'person-id');
      i += 1;
      continue;
    }
    if (arg === '--password') {
      options.password = readFlagValue(argv, i, 'password');
      i += 1;
      continue;
    }
    if (arg === '--full-name') {
      options.fullName = readFlagValue(argv, i, 'full-name');
      i += 1;
      continue;
    }
    if (arg === '--email') {
      options.email = readFlagValue(argv, i, 'email');
      i += 1;
      continue;
    }
    if (arg === '--identity-type') {
      options.identityType = readFlagValue(argv, i, 'identity-type');
      i += 1;
      continue;
    }
    if (arg === '--tier') {
      options.tier = readFlagValue(argv, i, 'tier');
      i += 1;
      continue;
    }

    if (arg.startsWith('--db=')) {
      options.db = arg.slice('--db='.length);
      continue;
    }
    if (arg.startsWith('--person-id=')) {
      options.personId = arg.slice('--person-id='.length);
      continue;
    }
    if (arg.startsWith('--password=')) {
      options.password = arg.slice('--password='.length);
      continue;
    }
    if (arg.startsWith('--full-name=')) {
      options.fullName = arg.slice('--full-name='.length);
      continue;
    }
    if (arg.startsWith('--email=')) {
      options.email = arg.slice('--email='.length);
      continue;
    }
    if (arg.startsWith('--identity-type=')) {
      options.identityType = arg.slice('--identity-type='.length);
      continue;
    }
    if (arg.startsWith('--tier=')) {
      options.tier = arg.slice('--tier='.length);
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function validatePasswordStrength(password) {
  if (!password || password.length < 12) return 'Password must be at least 12 characters';
  if (!/[A-Z]/.test(password)) return 'Password must include an uppercase letter';
  if (!/[a-z]/.test(password)) return 'Password must include a lowercase letter';
  if (!/[0-9]/.test(password)) return 'Password must include a number';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include a symbol';
  return null;
}

function createPasswordDigest(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { hash, salt, algorithm: 'scrypt-v1' };
}

function ensureSchema(db) {
  const peopleTable = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'people'").get();
  const credentialsTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'person_credentials'")
    .get();

  if (!peopleTable || !credentialsTable) {
    throw new Error('Missing required tables (people/person_credentials). Run migrations first.');
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const dbPath = path.resolve(process.cwd(), args.db);
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database file not found: ${dbPath}`);
  }

  const passwordError = validatePasswordStrength(args.password);
  if (passwordError) {
    throw new Error(passwordError);
  }

  const now = new Date().toISOString();
  const digest = createPasswordDigest(args.password);

  const db = new Database(dbPath);
  try {
    db.pragma('foreign_keys = ON');
    ensureSchema(db);

    const run = db.transaction(() => {
      db.prepare(
        `
        INSERT INTO people (
          person_id, identity_type, full_name, email, verified, tier, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
        ON CONFLICT(person_id) DO UPDATE SET
          identity_type = excluded.identity_type,
          full_name = excluded.full_name,
          email = COALESCE(excluded.email, people.email),
          verified = 1,
          tier = excluded.tier,
          updated_at = excluded.updated_at
      `,
      ).run(
        args.personId,
        args.identityType,
        args.fullName,
        args.email || null,
        args.tier,
        now,
        now,
      );

      db.prepare(
        `
        INSERT INTO person_credentials (
          person_id, password_hash, password_salt, password_algorithm,
          failed_attempts, locked_until, last_verified_at, disabled_at,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 0, NULL, NULL, NULL, ?, ?)
        ON CONFLICT(person_id) DO UPDATE SET
          password_hash = excluded.password_hash,
          password_salt = excluded.password_salt,
          password_algorithm = excluded.password_algorithm,
          failed_attempts = 0,
          locked_until = NULL,
          disabled_at = NULL,
          updated_at = excluded.updated_at
      `,
      ).run(args.personId, digest.hash, digest.salt, digest.algorithm, now, now);
    });

    run();

    console.log(`Lab credential bootstrap complete.`);
    console.log(`DB: ${dbPath}`);
    console.log(`Person ID: ${args.personId}`);
    console.log(`Password: ${args.password}`);
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  console.error(`[bootstrap-lab-tech] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
