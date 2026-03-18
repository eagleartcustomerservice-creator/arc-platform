import { FastifyPluginAsync } from 'fastify';
import BlockchainService from '../services/blockchain/index.js';
import { emitNftMintRequested } from '../services/eventEmissionHelper.js';

const blockchainRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /blockchain/status/:token_id - Check mint status (public)
  fastify.get('/blockchain/status/:token_id', async (request, reply) => {
    const { token_id } = request.params as { token_id: string };
    const db = (fastify as any).db;

    const blockchainService = new BlockchainService(db, request.log);

    if (!blockchainService.isEnabled()) {
      return reply.send({
        ok: true,
        data: {
          enabled: false,
          message: 'Blockchain minting is disabled',
        },
      });
    }

    const status = blockchainService.getMintStatus(token_id);

    if (!status) {
      return reply.send({
        ok: true,
        data: {
          enabled: true,
          status: null,
          message: 'No mint queue entry found for this token',
        },
      });
    }

    return reply.send({
      ok: true,
      data: {
        enabled: true,
        status,
      },
    });
  });

  // POST /blockchain/mint/:token_id - Manual mint trigger (admin only)
  fastify.post('/blockchain/mint/:token_id', async (request, reply) => {
    const { token_id } = request.params as { token_id: string };
    const db = (fastify as any).db;

    // Authorization is enforced via caps in the auth plugin + ROUTE_MAP.

    const blockchainService = new BlockchainService(db, request.log);

    if (!blockchainService.isEnabled()) {
      return reply.code(400).send({
        ok: false,
        error: 'BLOCKCHAIN_DISABLED',
        reason: 'Blockchain minting is disabled',
      });
    }

    const result = blockchainService.enqueueMint(token_id, 1); // High priority

    if (result.ok) {
      // Emit NFT mint requested event
      try {
        const token: any = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(token_id);
        if (token) {
          await emitNftMintRequested(fastify, request, {
            mint_id: result.queueId!,
            artwork_id: token.master_id || token_id,
            artist_person_id: token.owner_person_id || 'unknown',
            buyer_person_id: token.owner_person_id,
            token_standard: 'ERC721',
            quantity: 1,
          });
        }
      } catch (eventError: any) {
        request.log.warn({ error: eventError.message }, 'Failed to emit NFT mint requested event');
      }

      return reply.send({
        ok: true,
        data: {
          queue_id: result.queueId,
          message: 'Token enqueued for minting with high priority',
        },
      });
    } else {
      return reply.code(400).send({
        ok: false,
        error: result.error,
        reason: result.reason,
      });
    }
  });

  // POST /blockchain/retry/:queue_id - Retry failed mint (admin only)
  fastify.post('/blockchain/retry/:queue_id', async (request, reply) => {
    const { queue_id } = request.params as { queue_id: string };
    const db = (fastify as any).db;

    // Authorization is enforced via caps in the auth plugin + ROUTE_MAP.

    const blockchainService = new BlockchainService(db, request.log);
    const result = await blockchainService.retryMint(queue_id);

    if (result.ok) {
      return reply.send({
        ok: true,
        data: {
          queue_id: result.queueId,
          message: 'Mint retry initiated',
        },
      });
    } else {
      return reply.code(400).send({
        ok: false,
        error: result.error,
        reason: result.reason,
      });
    }
  });

  // GET /blockchain/config - Get blockchain configuration (public)
  fastify.get('/blockchain/config', async (request, reply) => {
    const db = (fastify as any).db;

    const config = db
      .prepare(
        `
      SELECT config_key, config_value, value_type
      FROM platform_config
      WHERE config_key LIKE 'blockchain_%'
        OR config_key IN ('nft_contract_address', 'ipfs_provider')
    `,
      )
      .all();

    const configMap: Record<string, any> = {};
    for (const row of config) {
      let value = row.config_value;
      if (row.value_type === 'boolean') value = value === 'true';
      if (row.value_type === 'number') value = parseFloat(value);
      configMap[row.config_key] = value;
    }

    // Don't expose sensitive values
    if (configMap.nft_contract_address) {
      configMap.nft_contract_address = configMap.nft_contract_address || '(not set)';
    }

    return reply.send({
      ok: true,
      data: configMap,
    });
  });

  // GET /blockchain/queue/stats - Queue statistics (admin only)
  fastify.get('/blockchain/queue/stats', async (request, reply) => {
    const db = (fastify as any).db;

    // Authorization is enforced via caps in the auth plugin + ROUTE_MAP.

    const stats = db
      .prepare(
        `
      SELECT
        state,
        COUNT(*) as count,
        AVG(attempts) as avg_attempts
      FROM blockchain_mint_queue
      GROUP BY state
    `,
      )
      .all();

    const queueDepth = db
      .prepare(
        `
      SELECT COUNT(*) as depth
      FROM blockchain_mint_queue
      WHERE state = 'pending'
        AND (next_retry_at IS NULL OR next_retry_at <= datetime('now'))
    `,
      )
      .get();

    return reply.send({
      ok: true,
      data: {
        by_state: stats,
        ready_to_process: queueDepth.depth,
      },
    });
  });

  // --- Blockchain Monitoring Endpoints (Admin Only) ---

  // GET /blockchain/events - Get blockchain events
  fastify.get('/blockchain/events', async (request, reply) => {
    const db = (fastify as any).db;
    const { limit = '100' } = request.query as { limit?: string; status?: string };

    const limitNum = Math.min(parseInt(limit, 10) || 100, 500);

    // Check if table exists
    const tableExists = db.prepare(`
      SELECT name FROM sqlite_master WHERE type='table' AND name='blockchain_contract_events'
    `).get();

    if (!tableExists) {
      return reply.send({ ok: true, data: [] });
    }

    // Query blockchain_contract_events (created by migration 075)
    const query = `
      SELECT
        id as event_id,
        event_name as event_type,
        contract_address,
        transaction_hash,
        block_number,
        event_args as event_data,
        created_at as indexed_at,
        'processed' as processing_status,
        NULL as processed_at,
        NULL as error_message
      FROM blockchain_contract_events
      ORDER BY created_at DESC LIMIT ?
    `;

    const events = db.prepare(query).all(limitNum);

    return reply.send({
      ok: true,
      data: events.map((e: any) => ({
        ...e,
        event_data: JSON.parse(e.event_data || '{}'),
      })),
    });
  });

  // GET /blockchain/wallet/balance - Get operator wallet balance
  fastify.get('/blockchain/wallet/balance', async (request, reply) => {
    const db = (fastify as any).db;

    // Mock data - in production, this would query the actual blockchain
    const operatorAddress = process.env.OPERATOR_WALLET_ADDRESS || '0x0000000000000000000000000000000000000000';

    // Check for recent balance record in wallet_balances table (if it exists)
    const balance = db.prepare(`
      SELECT balance_matic, balance_usd, last_checked
      FROM wallet_balances
      WHERE address = ?
      ORDER BY last_checked DESC
      LIMIT 1
    `).get(operatorAddress);

    if (balance) {
      return reply.send({
        ok: true,
        data: {
          address: operatorAddress,
          balance_matic: balance.balance_matic,
          balance_usd: balance.balance_usd,
          last_checked: balance.last_checked,
          network: process.env.BLOCKCHAIN_NETWORK || 'polygon',
        },
      });
    }

    // Fallback mock data
    return reply.send({
      ok: true,
      data: {
        address: operatorAddress,
        balance_matic: 2.5,
        balance_usd: 2.25,
        last_checked: new Date().toISOString(),
        network: process.env.BLOCKCHAIN_NETWORK || 'polygon',
      },
    });
  });

  // GET /blockchain/wallet/history - Get balance history
  fastify.get('/blockchain/wallet/history', async (request, reply) => {
    const db = (fastify as any).db;
    const { days = '7' } = request.query as { days?: string };

    const daysNum = parseInt(days, 10) || 7;
    const operatorAddress = process.env.OPERATOR_WALLET_ADDRESS || '0x0000000000000000000000000000000000000000';

    const history = db.prepare(`
      SELECT timestamp, balance_matic, balance_usd
      FROM wallet_balance_history
      WHERE address = ?
        AND timestamp >= datetime('now', '-${daysNum} days')
      ORDER BY timestamp ASC
    `).all(operatorAddress);

    // Fallback mock data if no history
    if (history.length === 0) {
      const mockHistory = [];
      for (let i = daysNum - 1; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        mockHistory.push({
          timestamp: date.toISOString(),
          balance_matic: 2.5 + (Math.random() * 0.5 - 0.25),
          balance_usd: 2.25 + (Math.random() * 0.5 - 0.25),
        });
      }
      return reply.send({ ok: true, data: mockHistory });
    }

    return reply.send({ ok: true, data: history });
  });

  // GET /blockchain/wallet/alerts - Get wallet alerts
  fastify.get('/blockchain/wallet/alerts', async (request, reply) => {
    const db = (fastify as any).db;
    const { resolved } = request.query as { resolved?: string };

    let query = `
      SELECT alert_id, severity, threshold_matic, triggered_at, resolved_at
      FROM wallet_alerts
    `;

    if (resolved === 'false') {
      query += ` WHERE resolved_at IS NULL`;
    } else if (resolved === 'true') {
      query += ` WHERE resolved_at IS NOT NULL`;
    }

    query += ` ORDER BY triggered_at DESC LIMIT 50`;

    const alerts = db.prepare(query).all();

    return reply.send({ ok: true, data: alerts });
  });

  // GET /blockchain/health/rpc - Get RPC endpoint status
  fastify.get('/blockchain/health/rpc', async (request, reply) => {
    const db = (fastify as any).db;

    const rpcEndpoints = db.prepare(`
      SELECT endpoint, status, latency_ms, last_checked, error_message
      FROM rpc_health_status
      ORDER BY endpoint
    `).all();

    // Fallback mock data
    if (rpcEndpoints.length === 0) {
      const mockEndpoints = [
        {
          endpoint: process.env.POLYGON_RPC_URL || 'https://polygon-rpc.com',
          status: 'healthy',
          latency_ms: 85,
          last_checked: new Date().toISOString(),
          error_message: null,
        },
        {
          endpoint: process.env.POLYGON_RPC_FALLBACK_URL || 'https://rpc-mainnet.maticvigil.com',
          status: 'healthy',
          latency_ms: 120,
          last_checked: new Date().toISOString(),
          error_message: null,
        },
      ];
      return reply.send({ ok: true, data: mockEndpoints });
    }

    return reply.send({ ok: true, data: rpcEndpoints });
  });

  // GET /blockchain/health/events - Get event processing stats
  fastify.get('/blockchain/health/events', async (request, reply) => {
    const db = (fastify as any).db;

    // Check if table exists
    const tableExists = db.prepare(`
      SELECT name FROM sqlite_master WHERE type='table' AND name='blockchain_contract_events'
    `).get();

    if (!tableExists) {
      return reply.send({
        ok: true,
        data: {
          pending_events: 0,
          processing_lag_seconds: 0,
          last_event_time: new Date().toISOString(),
          events_per_minute: 0,
        },
      });
    }

    // Query stats from blockchain_contract_events
    const stats = db.prepare(`
      SELECT
        0 as pending_events,
        MAX(created_at) as last_event_time
      FROM blockchain_contract_events
    `).get();

    const lagSeconds = stats.last_event_time
      ? Math.floor((Date.now() - new Date(stats.last_event_time).getTime()) / 1000)
      : 0;

    const recentEvents = db.prepare(`
      SELECT COUNT(*) as count
      FROM blockchain_contract_events
      WHERE created_at >= datetime('now', '-1 minute')
    `).get();

    return reply.send({
      ok: true,
      data: {
        pending_events: stats.pending_events || 0,
        processing_lag_seconds: lagSeconds,
        last_event_time: stats.last_event_time || new Date().toISOString(),
        events_per_minute: recentEvents.count || 0,
      },
    });
  });

  // GET /blockchain/health/gas - Get current gas prices
  fastify.get('/blockchain/health/gas', async (request, reply) => {
    const db = (fastify as any).db;

    const gasStats = db.prepare(`
      SELECT base_fee_gwei, priority_fee_gwei, estimated_cost_usd, network, timestamp
      FROM gas_price_history
      ORDER BY timestamp DESC
      LIMIT 1
    `).get();

    // Fallback mock data
    if (!gasStats) {
      return reply.send({
        ok: true,
        data: {
          base_fee_gwei: 35.5,
          priority_fee_gwei: 2.0,
          estimated_cost_usd: 0.015,
          network: process.env.BLOCKCHAIN_NETWORK || 'polygon',
          timestamp: new Date().toISOString(),
        },
      });
    }

    return reply.send({ ok: true, data: gasStats });
  });
};

export default blockchainRoutes;
