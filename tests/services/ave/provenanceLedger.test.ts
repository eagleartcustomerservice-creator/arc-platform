import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ProvenanceLedger } from '../../../dist-app/src/services/ave/provenanceLedger.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('ProvenanceLedger', () => {
  it('log creation event creates record with transaction hash', () => {
    const ledger = new ProvenanceLedger(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();

    const entry = ledger.logEvent(artworkId, 'creation', undefined, artistId, { note: 'initial creation' });

    assert.ok(entry.ledger_id, 'ledger_id should be set');
    assert.equal(entry.artwork_id, artworkId);
    assert.equal(entry.event_type, 'creation');
    assert.equal(entry.to_entity, artistId);
    assert.ok(entry.transaction_hash, 'transaction_hash should be set');
    assert.ok(entry.transaction_hash!.length === 64, 'SHA-256 hex should be 64 chars');
    assert.ok(entry.created_at, 'created_at should be set');
  });

  it('log transfer event records from/to entities', () => {
    const ledger = new ProvenanceLedger(db, silent);
    const artworkId = randomUUID();
    const fromId = randomUUID();
    const toId = randomUUID();

    const entry = ledger.logEvent(artworkId, 'transfer', fromId, toId);

    assert.equal(entry.event_type, 'transfer');
    assert.equal(entry.from_entity, fromId);
    assert.equal(entry.to_entity, toId);
    assert.ok(entry.transaction_hash);
  });

  it('getOwnershipChain returns ordered events', () => {
    const ledger = new ProvenanceLedger(db, silent);
    const artworkId = randomUUID();
    const artist = randomUUID();
    const buyer1 = randomUUID();
    const buyer2 = randomUUID();

    ledger.logEvent(artworkId, 'creation', undefined, artist);
    ledger.logEvent(artworkId, 'transfer', artist, buyer1);
    ledger.logEvent(artworkId, 'transfer', buyer1, buyer2);

    const chain = ledger.getOwnershipChain(artworkId);

    assert.equal(chain.length, 3);
    assert.equal(chain[0].event_type, 'creation');
    assert.equal(chain[1].event_type, 'transfer');
    assert.equal(chain[1].from_entity, artist);
    assert.equal(chain[1].to_entity, buyer1);
    assert.equal(chain[2].from_entity, buyer1);
    assert.equal(chain[2].to_entity, buyer2);

    // Verify ordering
    for (let i = 1; i < chain.length; i++) {
      assert.ok(chain[i].created_at >= chain[i - 1].created_at, 'events should be chronological');
    }
  });

  it('verifyTransactionHash returns true for valid entry', () => {
    const ledger = new ProvenanceLedger(db, silent);
    const artworkId = randomUUID();

    const entry = ledger.logEvent(artworkId, 'creation', undefined, randomUUID());

    const valid = ledger.verifyTransactionHash(entry.ledger_id);
    assert.equal(valid, true);

    // Non-existent ID returns false
    const invalid = ledger.verifyTransactionHash(randomUUID());
    assert.equal(invalid, false);
  });

  it('append-only: multiple events per artwork', () => {
    const ledger = new ProvenanceLedger(db, silent);
    const artworkId = randomUUID();

    ledger.logEvent(artworkId, 'creation', undefined, randomUUID());
    ledger.logEvent(artworkId, 'certificate_issue');
    ledger.logEvent(artworkId, 'license_grant', randomUUID(), randomUUID());
    ledger.logEvent(artworkId, 'transfer', randomUUID(), randomUUID());
    ledger.logEvent(artworkId, 'verification');

    const chain = ledger.getOwnershipChain(artworkId);
    assert.equal(chain.length, 5, 'all 5 events should be stored');

    // Each event has its own unique ledger_id and transaction_hash
    const ids = new Set(chain.map((e: any) => e.ledger_id));
    const hashes = new Set(chain.map((e: any) => e.transaction_hash));
    assert.equal(ids.size, 5, 'all ledger_ids should be unique');
    assert.equal(hashes.size, 5, 'all transaction hashes should be unique');
  });
});
