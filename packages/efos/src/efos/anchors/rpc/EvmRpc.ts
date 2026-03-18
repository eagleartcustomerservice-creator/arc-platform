/**
 * Minimal EVM JSON-RPC interface.
 * Only the methods needed by the anchor submit + confirm pipeline.
 */
export interface EvmRpc {
  /** eth_call — simulate a read/write call; returns hex result or throws on revert. */
  call(rpcUrl: string, to: string, dataHex: string, from?: string): Promise<string>;

  /** eth_estimateGas — estimate gas for a call; throws if simulation reverts. */
  estimateGas(
    rpcUrl: string,
    from: string,
    to: string,
    dataHex: string,
    valueWei?: string
  ): Promise<number>;

  /**
   * eth_getTransactionCount with 'pending' tag.
   * Returns the next nonce the network would accept right now.
   */
  getPendingNonce(rpcUrl: string, from: string): Promise<number>;

  /**
   * Returns the latest base fee (from latest block) and a suggested priority fee.
   * Used to compute EIP-1559 maxFeePerGas / maxPriorityFeePerGas.
   */
  getBaseFeeAndTip(
    rpcUrl: string
  ): Promise<{ baseFeeWei: string; suggestedPriorityWei: string }>;

  /** eth_sendRawTransaction — broadcast a signed tx; returns tx hash. */
  sendRawTx(rpcUrl: string, rawTxHex: string): Promise<string>;

  /**
   * eth_getTransactionReceipt — returns the receipt object or null if not yet mined.
   * A non-null return means the tx landed in a block (check .status for success/fail).
   */
  getTransactionReceipt(rpcUrl: string, txHash: string): Promise<any | null>;

  /**
   * eth_getTransactionByHash — returns the pending/confirmed tx object or null if unknown.
   * Null means the tx was dropped from the mempool.
   */
  getTransactionByHash(rpcUrl: string, txHash: string): Promise<any | null>;
}
