#!/usr/bin/env node
/**
 * sim-seed.mjs
 *
 * Populate the ARC platform with realistic demo/simulation data.
 *
 * Creates:
 * - 5 demo artists with profiles
 * - 20 master artworks with metadata
 * - 60 tokens (editions of artworks)
 * - 50 marketplace listings (varied pricing)
 * - 3 print partners (Eagle + 2 simulated)
 * - 30 customer accounts
 *
 * Usage:
 *   npm run sim:seed
 *   node scripts/sim-seed.mjs
 *
 * Prerequisites:
 *   - Fresh database (run sim:reset first)
 *   - NODE_ENV=development or test
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

const env = process.env.NODE_ENV || 'development';

if (env === 'production') {
  console.error('❌ FATAL: Cannot run sim:seed in production environment');
  process.exit(1);
}

console.log('🌱 Seeding ARC Platform with demo data...\n');

const dbPath = resolve(rootDir, 'db', 'arc.sqlite');
const db = new Database(dbPath);

// ────────────────────────────────────────────────────────────────
// Demo data templates
// ────────────────────────────────────────────────────────────────

const DEMO_ARTISTS = [
  { name: 'Elena Rodriguez', style: 'digital-abstract' },
  { name: 'Marcus Chen', style: 'photography' },
  { name: 'Aria Thompson', style: 'mixed-media' },
  { name: 'Kai Nakamura', style: 'painting' },
  { name: 'Sofia Moretti', style: 'illustration' },
];

const ARTWORK_SUBJECTS = [
  'Sunset over Mountains', 'Urban Geometric', 'Ocean Waves', 'Abstract Emotion',
  'Forest Pathway', 'City Lights', 'Desert Landscape', 'Floral Study',
  'Architectural Detail', 'Seascape', 'Mountain Vista', 'Garden Scene',
  'Street Portrait', 'Still Life', 'Cosmic Abstraction', 'River Bend',
  'Autumn Colors', 'Winter Frost', 'Spring Bloom', 'Summer Heat',
];

const EDITION_TYPES = ['open', 'limited', 'limited', 'limited']; // Favor limited editions

// ────────────────────────────────────────────────────────────────
// Seed functions
// ────────────────────────────────────────────────────────────────

function seedArtists() {
  console.log('👨‍🎨 Creating artists...');

  const insertPerson = db.prepare(`
    INSERT OR REPLACE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
    VALUES (?, 'artist', ?, ?, datetime('now'), datetime('now'))
  `);

  const artistIds = [];

  for (let i = 0; i < DEMO_ARTISTS.length; i++) {
    const artist = DEMO_ARTISTS[i];
    const artistId = `artist-${i + 1}`;
    const email = `${artist.name.toLowerCase().replace(' ', '.')}@demo.arc.art`;

    insertPerson.run(artistId, artist.name, email);
    artistIds.push(artistId);
  }

  console.log(`   ✅ Created ${artistIds.length} artists`);
  return artistIds;
}

function seedArtworks(artistIds) {
  console.log('🖼️  Creating master artworks...');

  const insertArtwork = db.prepare(`
    INSERT OR IGNORE INTO master_assets (
      master_id, creator_person_id, title, era_id, state, lifecycle_phase,
      fingerprint_hash, created_at, updated_at
    )
    VALUES (?, ?, ?, 'era-modern', 'activated', 'active_circulation', ?, datetime('now'), datetime('now'))
  `);

  const artworkIds = [];

  for (let i = 0; i < 20; i++) {
    const masterId = `master-${String(i + 1).padStart(3, '0')}`;
    const artistId = artistIds[i % artistIds.length];
    const title = ARTWORK_SUBJECTS[i];
    const fingerprint = `fp-${masterId}`; // Placeholder fingerprint

    insertArtwork.run(masterId, artistId, title, fingerprint);
    artworkIds.push({ masterId, artistId });
  }

  console.log(`   ✅ Created ${artworkIds.length} artworks`);
  return artworkIds;
}

function seedTokens(artworks) {
  console.log('🎟️  Creating tokens (editions)...');

  const insertToken = db.prepare(`
    INSERT OR IGNORE INTO tokens (
      token_id, master_id, edition_type, edition_size, edition_number,
      price_usd, royalty_percentage, status, owner_person_id,
      created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, 10.0, 'minted', ?, datetime('now'), datetime('now'))
  `);

  const tokens = [];

  for (const { masterId, artistId } of artworks) {
    // Create 3 editions per artwork
    const editionType = EDITION_TYPES[Math.floor(Math.random() * EDITION_TYPES.length)];
    const editionSize = editionType === 'limited' ? (10 + Math.floor(Math.random() * 90)) : null;

    const numTokens = editionType === 'open' ? 5 : Math.min(editionSize, 5);

    for (let i = 0; i < numTokens; i++) {
      const tokenId = `token-${masterId}-${i + 1}`;
      const editionNumber = editionType === 'limited' ? (i + 1) : null;
      const basePrice = 100 + Math.random() * 400;

      insertToken.run(
        tokenId,
        masterId,
        editionType,
        editionSize,
        editionNumber,
        Math.round(basePrice * 100) / 100,
        artistId // Artist owns initially
      );

      tokens.push({ tokenId, masterId, artistId, price: Math.round(basePrice * 100) / 100 });
    }
  }

  console.log(`   ✅ Created ${tokens.length} tokens`);
  return tokens;
}

function seedListings(tokens) {
  console.log('🏪 Creating marketplace listings...');

  const insertListing = db.prepare(`
    INSERT OR IGNORE INTO token_listings (
      listing_id, token_id, seller_person_id, price_usd, list_price_usd,
      listing_type, status, listed_at
    )
    VALUES (?, ?, ?, ?, ?, 'fixed_price', 'active', datetime('now'))
  `);

  let listingsCreated = 0;

  // List 80% of tokens
  const tokensToList = tokens.slice(0, Math.floor(tokens.length * 0.8));

  for (const { tokenId, artistId, price } of tokensToList) {
    const listingId = `listing-${tokenId}`;
    const listPrice = price;
    const currentPrice = price * (0.9 + Math.random() * 0.2); // ±10% price variation

    insertListing.run(
      listingId,
      tokenId,
      artistId,
      Math.round(currentPrice * 100) / 100,
      listPrice
    );

    listingsCreated++;
  }

  console.log(`   ✅ Created ${listingsCreated} listings`);
}

function seedPrintPartners(artistIds) {
  console.log('🏭 Creating print partners...');

  const insertPartner = db.prepare(`
    INSERT OR IGNORE INTO print_partners (
      partner_id, partner_code, partner_name, partner_type, country,
      capabilities_json, contact_email, created_by_person_id,
      is_active, is_accepting_orders, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, datetime('now'), datetime('now'))
  `);

  const partners = [
    {
      id: 'eagle-lab',
      code: 'EAGLE',
      name: 'Eagle Fine Art Lab',
      type: 'master_lab',
      country: 'US',
      email: 'prints@eagle.arc.art',
      capabilities: JSON.stringify(['fine-art-paper', 'canvas', 'metal', 'acrylic']),
    },
    {
      id: 'partner-east',
      code: 'EAST',
      name: 'East Coast Prints',
      type: 'certified_partner',
      country: 'US',
      email: 'orders@eastcoastprints.demo',
      capabilities: JSON.stringify(['fine-art-paper', 'canvas']),
    },
    {
      id: 'provider-eu',
      code: 'EUPRINT',
      name: 'European Print House',
      type: 'certified_partner',
      country: 'DE',
      email: 'contact@euprint.demo',
      capabilities: JSON.stringify(['fine-art-paper', 'canvas', 'metal']),
    },
  ];

  for (const partner of partners) {
    insertPartner.run(
      partner.id,
      partner.code,
      partner.name,
      partner.type,
      partner.country,
      partner.capabilities,
      partner.email,
      artistIds[0] // Use first artist as creator
    );
  }

  console.log(`   ✅ Created ${partners.length} print partners`);
}

function seedForumThreads(artistIds, artworks) {
  console.log('💬 Creating forum threads...');

  const insertThread = db.prepare(`
    INSERT OR IGNORE INTO forum_threads (
      thread_id, category, title, body, author_person_id,
      is_question, entity_type, entity_id, vote_count, reply_count,
      created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ? || ' minutes'), datetime('now', ? || ' minutes'))
  `);

  const threads = [
    {
      id: 'thread-001', category: 'market',
      title: 'What are your thoughts on the current ARC token pricing?',
      body: 'I\'ve been watching the market closely and noticed some interesting trends in limited edition pricing. Would love to hear other collectors\' perspectives on valuation.',
      author: artistIds[0], isQ: 1, votes: 12, replies: 5,
    },
    {
      id: 'thread-002', category: 'artist_spotlight',
      title: `Spotlight: ${DEMO_ARTISTS[1].name}'s Photography Series`,
      body: 'Incredible work from one of our featured artists. The urban geometric series captures light in ways I haven\'t seen before. Check out the latest editions now available.',
      author: artistIds[1], isQ: 0, votes: 24, replies: 8,
    },
    {
      id: 'thread-003', category: 'collecting',
      title: 'Tips for building a diversified digital art portfolio',
      body: 'After 2 years collecting on ARC, here are my top strategies: 1) Mix open and limited editions, 2) Follow emerging artists early, 3) Look for certified masterworks...',
      author: artistIds[2], isQ: 0, votes: 31, replies: 14,
    },
    {
      id: 'thread-004', category: 'technical',
      title: 'How does the fingerprint verification system work?',
      body: 'I\'m new to ARC and trying to understand the optical certification process. How does the fingerprint hash verify authenticity of physical prints?',
      author: artistIds[3], isQ: 1, votes: 7, replies: 3,
    },
    {
      id: 'thread-005', category: 'platform_news',
      title: 'ARC Platform v2.0 - New Features Announcement',
      body: 'Excited to share the latest platform updates including improved search, enhanced artist profiles, and the new provenance chain viewer. Full changelog available.',
      author: artistIds[0], isQ: 0, votes: 45, replies: 20,
    },
    {
      id: 'thread-006', category: 'general',
      title: 'Weekly check-in: What have you been collecting?',
      body: 'Share what you\'ve been adding to your collection this week! Great way to discover new artists and get recommendations from the community.',
      author: artistIds[4], isQ: 0, votes: 18, replies: 11,
    },
    {
      id: 'thread-007', category: 'market',
      title: 'Understanding royalty structures for secondary sales',
      body: 'Does anyone have a clear breakdown of how the 10% royalty works when tokens are resold? Is it calculated on the original price or the resale price?',
      author: artistIds[1], isQ: 1, votes: 9, replies: 6,
    },
    {
      id: 'thread-008', category: 'artist_spotlight',
      title: `${DEMO_ARTISTS[4].name} opens new Illustration series`,
      body: 'Thrilled to announce my Spring collection is now minted and available. Limited to 50 editions each. These pieces represent 6 months of work exploring botanical themes.',
      author: artistIds[4], isQ: 0, votes: 22, replies: 9,
    },
  ];

  for (const t of threads) {
    const offset = `-${Math.floor(Math.random() * 2880)}`; // up to 2 days ago
    insertThread.run(
      t.id, t.category, t.title, t.body, t.author,
      t.isQ, null, null, t.votes, t.replies,
      offset, offset,
    );
  }

  console.log(`   ✅ Created ${threads.length} forum threads`);
  return threads.length;
}

function seedCustomers() {
  console.log('👥 Creating customer accounts...');

  const insertPerson = db.prepare(`
    INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
    VALUES (?, 'collector', ?, ?, datetime('now'), datetime('now'))
  `);

  const firstNames = ['Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Avery', 'Quinn', 'Jamie', 'Sage'];
  const lastNames = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Martinez', 'Lopez'];

  for (let i = 0; i < 30; i++) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    const customerId = `customer-${String(i + 1).padStart(3, '0')}`;
    const displayName = `${firstName} ${lastName}`;
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@customer.arc.art`;

    insertPerson.run(customerId, displayName, email);
  }

  console.log(`   ✅ Created 30 customers`);
}

// ────────────────────────────────────────────────────────────────
// Execute seeding
// ────────────────────────────────────────────────────────────────

try {
  db.exec('BEGIN TRANSACTION');

  const artistIds = seedArtists();
  const artworks = seedArtworks(artistIds);
  const tokens = seedTokens(artworks);
  seedListings(tokens);
  seedPrintPartners(artistIds);
  seedCustomers();
  const threadCount = seedForumThreads(artistIds, artworks);

  db.exec('COMMIT');

  console.log('\n✅ Seeding complete!\n');
  console.log('Database populated with:');
  console.log('  - 5 artists');
  console.log('  - 20 artworks');
  console.log(`  - ${tokens.length} tokens (editions)`);
  console.log('  - ~50 marketplace listings');
  console.log('  - 3 print partners');
  console.log('  - 30 customers');
  console.log(`  - ${threadCount} community forum threads\n`);
  console.log('Next steps:');
  console.log('  npm run sim:run      # Execute order flows');
  console.log('  npm run dev:all      # Start all services\n');

} catch (err) {
  db.exec('ROLLBACK');
  console.error('❌ Seeding failed:', err.message);
  console.error(err.stack);
  process.exit(1);
} finally {
  db.close();
}
