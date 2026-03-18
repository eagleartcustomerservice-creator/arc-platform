import { JsonRpcProvider } from 'ethers';
import type { EvmRpc } from './EvmRpc.js';

/**
 * ethers v6 implementation of EvmRpc.
 * Creates a short-lived provider per call (appropriate for infrequent anchor operations).
 */
export class EthersEvmRpc implements EvmRpc {
  private provider(rpcUrl: string): JsonRpcProvider {
    return new JsonRpcProvider(rpcUrl);
  }

  async call(
    rpcUrl: string,
    to: string,
    dataHex: string,
    from?: string
  ): Promise<string> {
    return this.provider(rpcUrl).call({ to, data: dataHex, from });
  }

  async estimateGas(
    rpcUrl: string,
    from: string,
    to: string,
    dataHex: string,
    valueWei = '0'
  ): Promise<number> {
    const estimate = await this.provider(rpcUrl).estimateGas({
      from,
      to,
      data: dataHex,
      value: BigInt(valueWei),
    });
    return Number(estimate);
  }

  async getPendingNonce(rpcUrl: string, from: string): Promise<number> {
    return this.provider(rpcUrl).getTransactionCount(from, 'pending');
  }

  async getBaseFeeAndTip(
    rpcUrl: string
  ): Promise<{ baseFeeWei: string; suggestedPriorityWei: string }> {
    const provider = this.provider(rpcUrl);
    const [feeData, block] = await Promise.all([
      provider.getFeeData(),
      provider.send('eth_getBlockByNumber', ['latest', false]) as Promise<{ baseFeePerGas?: string } | null>,
    ]);

    // Prefer baseFeePerGas from block header (EIP-1559 chains).
    // Fall back to gasPrice on legacy chains, then to 1 gwei.
    const baseFeeWei = block?.baseFeePerGas
      ? BigInt(block.baseFeePerGas).toString()
      : (feeData.gasPrice ?? 1_000_000_000n).toString();

    // maxPriorityFeePerGas: miner tip suggested by the provider
    const suggestedPriorityWei = (
      feeData.maxPriorityFeePerGas ?? 1_000_000_000n
    ).toString();

    return { baseFeeWei, suggestedPriorityWei };
  }

  async sendRawTx(rpcUrl: string, rawTxHex: string): Promise<string> {
    const response = await this.provider(rpcUrl).broadcastTransaction(rawTxHex);
    return response.hash;
  }

  async getTransactionReceipt(rpcUrl: string, txHash: string): Promise<any | null> {
    const receipt = await this.provider(rpcUrl).getTransactionReceipt(txHash);
    return receipt ?? null;
  }

  async getTransactionByHash(rpcUrl: string, txHash: string): Promise<any | null> {
    const tx = await this.provider(rpcUrl).getTransaction(txHash);
    return tx ?? null;
  }
}
