/**
 * TxEnvelope: all data required to sign and broadcast an EVM transaction.
 * Passed from the submit pipeline to the SignerAdapter.
 */
export type TxEnvelope = {
  chain_key: string;
  /** EVM integer chain ID (EIP-155); required for deterministic hash. */
  chainId: number;
  from: string;        // 0x-prefixed EOA
  to: string;          // 0x-prefixed contract address
  valueWei: string;    // bigint as decimal string (usually "0")
  dataHex: string;     // 0x-prefixed calldata
  nonce: number;

  gasLimit: number;

  // EIP-1559 gas fees
  maxFeePerGasWei: string;          // bigint as decimal string
  maxPriorityFeePerGasWei: string;  // bigint as decimal string
};

export type SignResult = {
  /** Full signed serialised transaction (0x-prefixed). */
  rawTxHex: string;
  /** keccak256 of rawTxHex computed by the signer. */
  txHash: string;
};

/**
 * SignerAdapter — implemented per security tier.
 *
 * Tier 0 — LocalEoaSigner: private key in env var (dev only).
 * Tier 1 — RemoteSignerAdapter: external custody / HSM endpoint (recommended prod).
 * Tier 2 — SafeProposalAdapter: multisig proposal; not auto-broadcast.
 */
export interface SignerAdapter {
  readonly signer_type: string;
  /** Derive / return the from-address. Never returns a private key. */
  getFromAddress(): Promise<string>;
  /** Sign the envelope. Returns raw signed tx + hash. */
  signTx(env: TxEnvelope): Promise<SignResult>;
}
