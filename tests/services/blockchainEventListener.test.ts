/**
 * Blockchain Event Listener Tests
 *
 * Tests event monitoring, database synchronization, and replay functionality.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { ethers } from 'ethers';
import { BlockchainEventListener } from '../../dist-app/services/blockchainEventListener.js';
import type { ContractService } from '../../dist-app/services/blockchain/contractService.js';

describe('BlockchainEventListener', () => {
  let db: Database.Database;
  let listener: BlockchainEventListener;
  let mockContractService: ContractService;
  let mockProvider: any;

  before(async () => {
    // Create in-memory test database
    db = new Database(':memory:');

    // Create required tables
    db.exec(`
      CREATE TABLE blockchain_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_name TEXT NOT NULL,
        contract_address TEXT NOT NULL,
        transaction_hash TEXT NOT NULL UNIQUE,
        block_number INTEGER NOT NULL,
        block_timestamp INTEGER NOT NULL,
        event_args TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE blockchain_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO blockchain_metadata (key, value, updated_at)
      VALUES ('last_processed_block', '0', datetime('now'));

      CREATE TABLE tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        masterwork_hash TEXT NOT NULL UNIQUE,
        nft_token_id TEXT,
        blockchain_minted_at TEXT,
        nft_owner TEXT,
        nft_metadata_frozen INTEGER DEFAULT 0
      );

      CREATE TABLE optical_certifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        blockchain_tx_hash TEXT,
        blockchain_confirmed INTEGER DEFAULT 0
      );
    `);

    // Create mock provider
    mockProvider = {
      getBlockNumber: async () => 1000,
    };

    // Create mock contract service
    mockContractService = {
      getProvider: () => mockProvider,
    } as any;

    // Create listener
    listener = new BlockchainEventListener(
      db,
      mockContractService,
      console,
      { pollInterval: 100, fromBlock: 0, batchSize: 100 },
    );
  });

  after(() => {
    db.close();
  });

  describe('Initialization', () => {
    it('should initialize with default config', () => {
      const defaultListener = new BlockchainEventListener(db, mockContractService);
      assert.ok(defaultListener);
    });

    it('should initialize with custom config', () => {
      const customListener = new BlockchainEventListener(db, mockContractService, console, {
        pollInterval: 5000,
        fromBlock: 100,
        batchSize: 500,
      });
      assert.ok(customListener);
    });
  });

  describe('Event Storage', () => {
    it('should store event in blockchain_events table', async () => {
      const mockEvent = {
        eventName: 'MasterworkMinted',
        contractAddress: '0x1234567890123456789012345678901234567890',
        transactionHash: '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
        blockNumber: 100,
        blockTimestamp: Math.floor(Date.now() / 1000),
        args: { tokenId: '1', owner: '0xowner' },
      };

      // Access private method via any cast for testing
      await (listener as any).storeEvent(mockEvent);

      const stored = db
        .prepare('SELECT * FROM blockchain_events WHERE transaction_hash = ?')
        .get(mockEvent.transactionHash) as any;

      assert.ok(stored);
      assert.equal(stored.event_name, 'MasterworkMinted');
      assert.equal(stored.contract_address, mockEvent.contractAddress);
      assert.equal(stored.block_number, 100);
    });

    it('should not duplicate events (INSERT OR IGNORE)', async () => {
      const mockEvent = {
        eventName: 'TokenURIFrozen',
        contractAddress: '0x1234567890123456789012345678901234567890',
        transactionHash: '0xduplicate1234567890duplicate1234567890duplicate1234567890duplicate',
        blockNumber: 101,
        blockTimestamp: Math.floor(Date.now() / 1000),
        args: { tokenId: '2' },
      };

      // Store twice
      await (listener as any).storeEvent(mockEvent);
      await (listener as any).storeEvent(mockEvent);

      const count = db
        .prepare('SELECT COUNT(*) as count FROM blockchain_events WHERE transaction_hash = ?')
        .get(mockEvent.transactionHash) as any;

      assert.equal(count.count, 1);
    });
  });

  describe('Last Processed Block Tracking', () => {
    it('should get last processed block from events', () => {
      // Clear any existing events first
      db.prepare('DELETE FROM blockchain_events').run();

      // Insert test events
      db.prepare(
        `INSERT INTO blockchain_events
         (event_name, contract_address, transaction_hash, block_number, block_timestamp, event_args, created_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      ).run('Test', '0x123', '0xtx1_tracking', 50, 1000, '{}');

      db.prepare(
        `INSERT INTO blockchain_events
         (event_name, contract_address, transaction_hash, block_number, block_timestamp, event_args, created_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      ).run('Test', '0x123', '0xtx2_tracking', 75, 1001, '{}');

      const lastBlock = (listener as any).getLastProcessedBlock();
      assert.equal(lastBlock, 75);
    });

    it('should return 0 if no events processed yet', () => {
      const freshDb = new Database(':memory:');
      freshDb.exec(`
        CREATE TABLE blockchain_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          block_number INTEGER NOT NULL
        );
      `);

      const freshListener = new BlockchainEventListener(
        freshDb,
        mockContractService,
        console,
      );

      const lastBlock = (freshListener as any).getLastProcessedBlock();
      assert.equal(lastBlock, 0);

      freshDb.close();
    });

    it('should update last processed block in metadata', () => {
      (listener as any).updateLastProcessedBlock(200);

      const row = db
        .prepare("SELECT value FROM blockchain_metadata WHERE key = 'last_processed_block'")
        .get() as any;

      assert.equal(row.value, '200');
    });
  });

  describe('MasterworkMinted Event Handling', () => {
    it('should update tokens table with nft_token_id and owner', async () => {
      const masterworkHash = '0xmasterwork123';

      // Insert test token
      db.prepare('INSERT INTO tokens (masterwork_hash) VALUES (?)').run(masterworkHash);

      // Create mock event
      const mockEvent = {
        address: '0xcontract',
        transactionHash: '0xtxhash_masterwork',
        blockNumber: 100,
        args: {
          masterworkHash,
          tokenId: BigInt(42),
          owner: '0xowner123',
          tokenURI: 'ipfs://token-uri',
        },
        getBlock: async () => ({ timestamp: 1000 }),
      } as any;

      await (listener as any).handleMasterworkMinted(mockEvent);

      const token = db
        .prepare('SELECT * FROM tokens WHERE masterwork_hash = ?')
        .get(masterworkHash) as any;

      assert.equal(token.nft_token_id, '42');
      assert.equal(token.nft_owner, '0xowner123');
      assert.ok(token.blockchain_minted_at);
    });

    it('should store MasterworkMinted event', async () => {
      const masterworkHash = '0xmasterwork456';
      db.prepare('INSERT INTO tokens (masterwork_hash) VALUES (?)').run(masterworkHash);

      const mockEvent = {
        address: '0xcontract',
        transactionHash: '0xtxhash_store_event',
        blockNumber: 101,
        args: {
          masterworkHash,
          tokenId: BigInt(43),
          owner: '0xowner456',
          tokenURI: 'ipfs://token-uri-2',
        },
        getBlock: async () => ({ timestamp: 1001 }),
      } as any;

      await (listener as any).handleMasterworkMinted(mockEvent);

      const event = db
        .prepare('SELECT * FROM blockchain_events WHERE transaction_hash = ?')
        .get('0xtxhash_store_event') as any;

      assert.ok(event);
      assert.equal(event.event_name, 'MasterworkMinted');
      const args = JSON.parse(event.event_args);
      assert.equal(args.tokenId, '43');
    });
  });

  describe('TokenURIFrozen Event Handling', () => {
    it('should update tokens table to set nft_metadata_frozen', async () => {
      const masterworkHash = '0xmasterwork_frozen';
      db.prepare('INSERT INTO tokens (masterwork_hash, nft_token_id) VALUES (?, ?)').run(
        masterworkHash,
        '50',
      );

      const mockEvent = {
        address: '0xcontract',
        transactionHash: '0xtxhash_frozen',
        blockNumber: 102,
        args: {
          tokenId: BigInt(50),
          tokenURI: 'ipfs://frozen-uri',
        },
        getBlock: async () => ({ timestamp: 1002 }),
      } as any;

      await (listener as any).handleTokenURIFrozen(mockEvent);

      const token = db
        .prepare('SELECT * FROM tokens WHERE nft_token_id = ?')
        .get('50') as any;

      assert.equal(token.nft_metadata_frozen, 1);
    });
  });

  describe('CertificateAnchored Event Handling', () => {
    it('should mark certificate as blockchain_confirmed', async () => {
      const txHash = '0xtxhash_cert_anchored';
      db.prepare('INSERT INTO optical_certifications (blockchain_tx_hash) VALUES (?)').run(
        txHash,
      );

      const mockEvent = {
        address: '0xcertregistry',
        transactionHash: txHash,
        blockNumber: 103,
        args: {
          certificateHash: '0xcerthash',
          masterAssetDigest: '0xdigest',
          precisionLevel: 5,
          timestamp: BigInt(1003),
          issuedBy: '0xissuer',
        },
        getBlock: async () => ({ timestamp: 1003 }),
      } as any;

      await (listener as any).handleCertificateAnchored(mockEvent);

      const cert = db
        .prepare('SELECT * FROM optical_certifications WHERE blockchain_tx_hash = ?')
        .get(txHash) as any;

      assert.equal(cert.blockchain_confirmed, 1);
    });
  });

  describe('CertificateRevoked Event Handling', () => {
    it('should mark revoked certificate as blockchain_confirmed', async () => {
      const txHash = '0xtxhash_cert_revoked';
      db.prepare('INSERT INTO optical_certifications (blockchain_tx_hash) VALUES (?)').run(
        txHash,
      );

      const mockEvent = {
        address: '0xcertregistry',
        transactionHash: txHash,
        blockNumber: 104,
        args: {
          certificateHash: '0xcerthash_revoked',
          revokedAt: BigInt(1004),
          revokedBy: '0xrevoker',
          reason: 'Test revocation',
        },
        getBlock: async () => ({ timestamp: 1004 }),
      } as any;

      await (listener as any).handleCertificateRevoked(mockEvent);

      const cert = db
        .prepare('SELECT * FROM optical_certifications WHERE blockchain_tx_hash = ?')
        .get(txHash) as any;

      assert.equal(cert.blockchain_confirmed, 1);
    });
  });

  describe('Start/Stop Lifecycle', () => {
    it('should not start if already running', async () => {
      (listener as any).isRunning = true;
      await listener.start();
      // Should not throw, just log warning
      (listener as any).isRunning = false;
    });

    it('should not stop if not running', () => {
      (listener as any).isRunning = false;
      listener.stop();
      // Should not throw, just log warning
    });

    it('should clear timer on stop', async () => {
      (listener as any).isRunning = true;
      const timer = setTimeout(() => {}, 10000);
      (listener as any).pollTimer = timer;
      listener.stop();
      assert.equal((listener as any).isRunning, false);
      assert.equal((listener as any).pollTimer, undefined);
    });
  });
});
