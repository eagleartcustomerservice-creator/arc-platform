-- Migration 442: Seed credentials for all dev/demo accounts
--
-- Passwords:
--   tech1        → LabTech!2026
--   artist1      → DevArtist!2026
--   admin1       → Admin!2026
--   person_admin → Admin!2026
--   collector1   → Collect0r!2026
--
-- All hashes use scrypt-v1 (scryptSync(password, salt, 64).toString('hex')).
-- This seed is idempotent (INSERT OR IGNORE).

INSERT OR IGNORE INTO person_credentials (
  person_id, password_hash, password_salt, password_algorithm,
  failed_attempts, locked_until, last_verified_at, disabled_at, created_at, updated_at
) VALUES
  (
    'tech1',
    'd654596332a71ff256d20701efcf4e6782ffdb213f6083b21cdb0f21efc9c2c057c76e3bdf91c7c49db6ed04748315856c8a54cc76e8ea0eda6b7c1ab94a5625',
    '0c27e16bcf2a1280c730e541167aec54',
    'scrypt-v1', 0, NULL, NULL, NULL, datetime('now'), datetime('now')
  ),
  (
    'artist1',
    'f76558f9fe8152f0bfb8793dfd912c77e7ec166bd1ab9bc65231e5f70f2fae7b56ccd1fe10337badf2356829933b0f63659d82f9ec6bf8df0a118db29eea59b5',
    '73fc3537b6419e139227b42cc359b60a',
    'scrypt-v1', 0, NULL, NULL, NULL, datetime('now'), datetime('now')
  ),
  (
    'admin1',
    '7cf38bb4ad613e6f7eca7ab208d7491109e8598b54999eec2314262b9f031ff134d14377a8758d6994dbe952684d8a71ad87c65fe9d0f85fd9c014763f9f1147',
    '1073dd6151e6f377f9b3145ab94b3806',
    'scrypt-v1', 0, NULL, NULL, NULL, datetime('now'), datetime('now')
  ),
  (
    'person_admin',
    'ae15b6fcd428c89d865b302d882c1da5254708233b62d0e1523598e36f12a3bed2d23725732abd499c81cfe8ca7aa8a5bfccd4de9f1b99c63ad9096c02e3ed0d',
    '9cd926e436c0bc27e1546c51fd88b82b',
    'scrypt-v1', 0, NULL, NULL, NULL, datetime('now'), datetime('now')
  ),
  (
    'collector1',
    '21b02c5179ea145f19910e9d6684b6246127861de8f0ea08ef521172467f517a872bd37b1823568ceea15dbb62cf69512bc3d152410869ddc11221dfe3c30956',
    'c427bee3c0718092349fac2ac566b112',
    'scrypt-v1', 0, NULL, NULL, NULL, datetime('now'), datetime('now')
  );
