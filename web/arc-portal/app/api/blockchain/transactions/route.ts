import { NextResponse } from 'next/server';

/**
 * GET /api/blockchain/transactions
 *
 * Returns recent blockchain transactions
 *
 * Query parameters:
 * - limit: Number of transactions to return (default: 20, max: 100)
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100);

  try {
    // TODO: Replace with actual blockchain queries
    const transactions = generateMockTransactions(limit);

    return NextResponse.json({
      ok: true,
      transactions,
      count: transactions.length,
    });
  } catch (error) {
    console.error('[Blockchain Transactions API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch blockchain transactions',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock blockchain transactions for development
 * TODO: Replace with actual blockchain queries
 */
function generateMockTransactions(limit: number) {
  const types = ['mint', 'transfer', 'list', 'sale'] as const;
  const statuses = ['pending', 'confirmed', 'failed'] as const;

  const transactions = [];
  const now = Date.now();

  for (let i = 0; i < limit; i++) {
    const type = types[Math.floor(Math.random() * types.length)];

    // Most transactions are confirmed
    let status: typeof statuses[number];
    const rand = Math.random();
    if (rand > 0.95) status = 'failed';
    else if (rand > 0.9) status = 'pending';
    else status = 'confirmed';

    const timestamp = new Date(now - Math.random() * 24 * 60 * 60 * 1000);

    const fromAddress = `0x${Math.random().toString(16).slice(2, 42)}`;
    const toAddress = (type === 'transfer' || type === 'sale')
      ? `0x${Math.random().toString(16).slice(2, 42)}`
      : undefined;

    const gasPrice = (Math.random() * 100 + 10).toFixed(2);
    const gasUsed = status === 'confirmed' ? Math.floor(Math.random() * 200000 + 50000).toString() : undefined;
    const blockNumber = status === 'confirmed' ? Math.floor(Math.random() * 1000000 + 18000000) : undefined;

    transactions.push({
      id: `blockchain_tx_${Date.now()}_${i}`,
      type,
      transaction_hash: `0x${Math.random().toString(16).slice(2, 66)}`,
      status,
      from_address: fromAddress,
      to_address: toAddress,
      token_id: Math.floor(Math.random() * 10000),
      gas_used: gasUsed,
      gas_price: gasPrice,
      block_number: blockNumber,
      timestamp: timestamp.toISOString(),
    });
  }

  // Sort by timestamp descending (newest first)
  return transactions.sort((a, b) =>
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}
