import { LocalEoaSigner } from './LocalEoaSigner.js';
import type { SignerAdapter } from './SignerAdapter.js';

/**
 * Instantiates a SignerAdapter from an efos_signers DB row.
 *
 * Dispatch rules:
 *   local_eoa — reads privateKey from process.env[config.key_env_var]
 *               (default env var: EFOS_LOCAL_EOA_PRIVATE_KEY)
 *
 * Extend here to add Tier 1 (remote custody) and Tier 2 (Safe multisig) adapters.
 */
export function loadSignerAdapter(signerRow: {
  id: string;
  signer_type: string;
  config_json: string;
}): SignerAdapter {
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(signerRow.config_json || '{}');
  } catch {
    throw new Error(
      `efos_signers[${signerRow.id}]: config_json is not valid JSON`
    );
  }

  switch (signerRow.signer_type) {
    case 'local_eoa': {
      const keyEnvVar =
        typeof config.key_env_var === 'string'
          ? config.key_env_var
          : 'EFOS_LOCAL_EOA_PRIVATE_KEY';

      const privateKey = process.env[keyEnvVar];
      if (!privateKey) {
        throw Object.assign(
          new Error(
            `local_eoa signer requires env var ${keyEnvVar} — set it before using EFOS-managed signing`
          ),
          { code: 'efos.signer.key_not_configured', status: 400 }
        );
      }

      return new LocalEoaSigner(privateKey);
    }

    default:
      throw Object.assign(
        new Error(`Unknown signer_type: ${signerRow.signer_type}`),
        { code: 'efos.signer.unsupported_type', status: 400 }
      );
  }
}
