import { NextResponse } from 'next/server';

/**
 * GET /api/blockchain/gas-metrics
 *
 * Returns current gas price metrics
 *
 * Authentication: None (development only)
 * TODO: Add authentication check for production deployment
 * TODO: Integrate with real gas price oracle (e.g., Etherscan, EthGasStation)
 */
export async function GET() {
  try {
    // TODO: Replace with actual gas price oracle API
    const metrics = generateMockGasMetrics();

    return NextResponse.json({
      ok: true,
      metrics,
    });
  } catch (error) {
    console.error('[Gas Metrics API] Error:', error);
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to fetch gas metrics',
      },
      { status: 500 }
    );
  }
}

/**
 * Generate mock gas metrics for development
 * TODO: Replace with actual gas price oracle integration
 */
function generateMockGasMetrics() {
  // Base gas price with some randomness
  const baseGasPrice = 20 + Math.random() * 30; // 20-50 Gwei base

  return {
    current_gas_price: parseFloat(baseGasPrice.toFixed(2)),
    safe_gas_price: parseFloat((baseGasPrice * 0.8).toFixed(2)),
    fast_gas_price: parseFloat((baseGasPrice * 1.2).toFixed(2)),
    instant_gas_price: parseFloat((baseGasPrice * 1.5).toFixed(2)),
    last_updated: new Date().toISOString(),
  };
}
