import { Wallet, Transaction } from 'ethers';
import type { SignerAdapter, TxEnvelope, SignResult } from './SignerAdapter.js';

/**
 * Tier-0 local EOA signer (dev / CI only).
 *
 * Private key is read from an environment variable at construction time.
 * NEVER use in production — rotate the key and use a custody tier instead.
 *
 * config_json (efos_signers row):
 *   { "key_env_var": "EFOS_LOCAL_EOA_PRIVATE_KEY" }
 */
export class LocalEoaSigner implements SignerAdapter {
  readonly signer_type = 'local_eoa';
  private readonly wallet: Wallet;

  constructor(privateKeyHex: string) {
    // ethers v6 Wallet accepts 0x-prefixed or bare 64-char hex
    this.wallet = new Wallet(privateKeyHex);
  }

  async getFromAddress(): Promise<string> {
    return this.wallet.address;
  }

  async signTx(env: TxEnvelope): Promise<SignResult> {
    const rawTx = await this.wallet.signTransaction({
      to: env.to,
      data: env.dataHex,
      value: BigInt(env.valueWei),
      nonce: env.nonce,
      gasLimit: BigInt(env.gasLimit),

      // EIP-1559
      maxFeePerGas: BigInt(env.maxFeePerGasWei),
      maxPriorityFeePerGas: BigInt(env.maxPriorityFeePerGasWei),

      // EIP-155 replay protection — required for deterministic hash
      chainId: BigInt(env.chainId),
      type: 2,
    });

    // Parse the signed tx to compute the canonical tx hash
    const parsed = Transaction.from(rawTx);
    const txHash = parsed.hash;
    if (!txHash) {
      throw new Error('LocalEoaSigner: failed to compute tx hash from signed transaction');
    }

    return { rawTxHex: rawTx, txHash };
  }
}
