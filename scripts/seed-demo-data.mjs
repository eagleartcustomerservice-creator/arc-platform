#!/usr/bin/env node
/**
 * Seed Demo Data for Portal Testing
 * Creates test users, artworks, and sample data
 */

import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const dbPath = join(__dirname, '..', 'data', 'arc-dev.db');

console.log('🌱 Seeding demo data...\n');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Use built backend to hash password
function hashPassword(password) {
  // Use bcrypt from the built backend
  try {
    const bcrypt = await import('bcrypt');
    return await bcrypt.hash(password, 10);
  } catch (err) {
    // Fallback: use a simple hash for demo purposes
    // In production, proper bcrypt hashing is done by the backend
    console.log('  ℹ Using demo password hash (backend will use bcrypt)');
    return `DEMO_HASH_${password}`;
  }
}

// Create test users
async function createTestUsers() {
  console.log('👥 Creating test users...');
  
  const users = [
    {
      person_id: randomUUID(),
      email: 'artist@demo.com',
      full_name: 'Alex Artist',
      identity_type: 'artist',
    },
    {
      person_id: randomUUID(),
      email: 'collector@demo.com',
      full_name: 'Charlie Collector',
      identity_type: 'collector',
    },
    {
      person_id: randomUUID(),
      email: 'lab@demo.com',
      full_name: 'Lisa Lab',
      identity_type: 'lab_technician',
    },
    {
      person_id: randomUUID(),
      email: 'admin@demo.com',
      full_name: 'Admin User',
      identity_type: 'institutional',
    },
  ];

  for (const user of users) {
    // Check if user exists
    const existing = db.prepare('SELECT person_id FROM people WHERE email = ?').get(user.email);
    
    if (!existing) {
      db.prepare(
        `INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at)
         VALUES (?, ?, ?, datetime('now'), datetime('now'))`
      ).run(user.person_id, user.full_name, user.identity_type);

      // Note: Password will need to be set via the auth/register endpoint
      // For demo, we'll create a note that these are demo accounts
      console.log(`  ✓ Created ${user.email} (${user.identity_type})`);
      console.log(`    → Use /v1/auth/register endpoint to set password`);
    } else {
      console.log(`  → ${user.email} already exists`);
    }
  }
  
  console.log('\n  💡 To create working accounts, use the API:');
  console.log('     POST http://localhost:5000/v1/auth/register');
  console.log('     Body: {"email":"artist@demo.com","password":"Demo123!","full_name":"Alex Artist"}');
}

// Create sample master assets
async function createSampleArtworks() {
  console.log('\n🎨 Creating sample artworks...');
  
  // Try to find an artist, or create a generic one
  let artist = db.prepare('SELECT person_id FROM people WHERE identity_type = ?').get('artist');
  
  if (!artist) {
    const artistId = randomUUID();
    db.prepare(
      'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))'
    ).run(artistId, 'Demo Artist', 'artist');
    artist = { person_id: artistId };
    console.log('  ✓ Created demo artist');
  }

  const eraId = randomUUID();
  db.prepare('INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, ?)').run(eraId, 'active');

  const artworks = [
    {
      title: 'Sunset Over Mountains',
      quality_score: 0.92,
      tier: 'museum',
    },
    {
      title: 'Abstract Composition #5',
      quality_score: 0.85,
      tier: 'gallery',
    },
    {
      title: 'Urban Landscape',
      quality_score: 0.76,
      tier: 'professional',
    },
  ];

  for (const artwork of artworks) {
    const masterId = randomUUID();
    
    try {
      db.prepare(
        `INSERT INTO master_assets 
         (master_id, title, creator_person_id, era_id, state, lifecycle_phase, 
          fingerprint_hash, quality_score, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      ).run(
        masterId,
        artwork.title,
        artist.person_id,
        eraId,
        'activated',
        'active_circulation',
        randomUUID(),
        artwork.quality_score
      );

      console.log(`  ✓ Created "${artwork.title}" (${artwork.tier} tier, score: ${artwork.quality_score})`);
    } catch (err) {
      console.log(`  → "${artwork.title}" may already exist`);
    }
  }
}

// Main execution
(async () => {
  try {
    await createTestUsers();
    await createSampleArtworks();
    
    console.log('\n✅ Demo data seeded!\n');
    console.log('🔑 Register Test Accounts via API:');
    console.log('   curl -X POST http://localhost:5000/v1/auth/register \\');
    console.log('     -H "Content-Type: application/json" \\');
    console.log('     -d \'{"email":"artist@demo.com","password":"Demo123!","full_name":"Alex Artist"}\'');
    console.log('');
    console.log('   Repeat for:');
    console.log('   - collector@demo.com');
    console.log('   - lab@demo.com');
    console.log('   - admin@demo.com\n');
    
    db.close();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding data:', error);
    db.close();
    process.exit(1);
  }
})();
