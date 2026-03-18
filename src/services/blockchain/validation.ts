/**
 * Blockchain Configuration Validation
 *
 * Validates blockchain configuration at startup to fail fast
 * if required settings are missing when blockchain is enabled
 */

export interface BlockchainValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function readPlatformConfig(db: any, key: string): { value: string; valueType: string } | null {
  try {
    const row: any = db
      .prepare(
        `
        SELECT config_value, value_type
        FROM platform_config
        WHERE config_key = ?
      `,
      )
      .get(key);
    if (!row) return null;
    return { value: String(row.config_value ?? ''), valueType: String(row.value_type ?? 'string') };
  } catch {
    return null;
  }
}

function asBoolean(value: string | null | undefined): boolean {
  return (
    String(value ?? '')
      .trim()
      .toLowerCase() === 'true'
  );
}

function asString(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

export function validateBlockchainConfig(logger?: any, db?: any): BlockchainValidationResult {
  const log = logger || console;
  const result: BlockchainValidationResult = {
    valid: true,
    errors: [],
    warnings: [],
  };

  // Check if blockchain is enabled
  let enabled = false;
  let enabledSource: 'platform_config' | 'env' = 'platform_config';
  if (db) {
    const config = readPlatformConfig(db, 'blockchain_enabled');
    enabled = asBoolean(config?.value);
  } else {
    enabledSource = 'env';
    enabled = (process.env.BLOCKCHAIN_ENABLED || 'false').toLowerCase() === 'true';
    result.warnings.push('No DB handle provided; using BLOCKCHAIN_ENABLED env flag (legacy behavior)');
  }

  if (!enabled) {
    log.info({ enabled_source: enabledSource }, 'Blockchain disabled - skipping validation');
    return result;
  }

  log.info({ enabled_source: enabledSource }, 'Blockchain enabled - validating configuration...');

  // Required: RPC URL
  if (!process.env.POLYGON_RPC_URL) {
    result.valid = false;
    result.errors.push('POLYGON_RPC_URL is required when blockchain is enabled');
  }

  // Required: Private key
  if (!process.env.PLATFORM_WALLET_PRIVATE_KEY) {
    result.valid = false;
    result.errors.push('PLATFORM_WALLET_PRIVATE_KEY is required when blockchain is enabled');
  } else {
    // Validate format (should start with 0x and be 66 chars)
    const key = process.env.PLATFORM_WALLET_PRIVATE_KEY;
    if (!key.startsWith('0x') || key.length !== 66) {
      result.valid = false;
      result.errors.push('PLATFORM_WALLET_PRIVATE_KEY must be a valid hex private key (0x + 64 hex chars)');
    }
  }

  // Required: Contract address (prefer platform_config, fallback to env for back-compat)
  const contractConfig = db ? readPlatformConfig(db, 'nft_contract_address') : null;
  const contractAddress = asString(contractConfig?.value) || asString(process.env.NFT_CONTRACT_ADDRESS);
  if (!contractAddress) {
    result.valid = false;
    result.errors.push(
      'nft_contract_address (platform_config) or NFT_CONTRACT_ADDRESS (env) is required when blockchain is enabled',
    );
  } else if (!contractAddress.startsWith('0x') || contractAddress.length !== 42) {
    result.valid = false;
    result.errors.push('nft_contract_address must be a valid Ethereum address (0x + 40 hex chars)');
  }

  if (!asString(contractConfig?.value) && asString(process.env.NFT_CONTRACT_ADDRESS)) {
    result.warnings.push(
      'Using NFT_CONTRACT_ADDRESS from env; prefer platform_config.nft_contract_address for canonical config',
    );
  }

  // Required: IPFS configuration
  const ipfsProviderConfig = db ? readPlatformConfig(db, 'ipfs_provider') : null;
  const ipfsProvider = asString(ipfsProviderConfig?.value) || asString(process.env.IPFS_PROVIDER) || 'pinata';
  if (ipfsProvider !== 'pinata') {
    result.valid = false;
    result.errors.push(`Unsupported ipfs_provider '${ipfsProvider}' (only 'pinata' is implemented today)`);
  }

  if (!process.env.PINATA_API_KEY || !process.env.PINATA_SECRET_KEY) {
    result.valid = false;
    result.errors.push('PINATA_API_KEY and PINATA_SECRET_KEY are required for IPFS uploads');
  }

  // Optional: Network validation
  const networkConfig = db ? readPlatformConfig(db, 'blockchain_network') : null;
  const network = asString(networkConfig?.value) || asString(process.env.BLOCKCHAIN_NETWORK);
  const validNetworks = ['polygon-amoy', 'polygon-mumbai', 'polygon', 'ethereum', 'base'];
  if (network && !validNetworks.includes(network)) {
    result.valid = false;
    result.errors.push(
      `blockchain_network '${network}' is not a supported network (expected one of: ${validNetworks.join(', ')})`,
    );
  }

  // Log results
  if (result.errors.length > 0) {
    log.error(
      {
        errors: result.errors,
        warnings: result.warnings,
      },
      'Blockchain configuration validation FAILED',
    );
  } else if (result.warnings.length > 0) {
    log.warn(
      {
        warnings: result.warnings,
      },
      'Blockchain configuration has warnings',
    );
  } else {
    log.info('Blockchain configuration validation PASSED');
  }

  return result;
}

/**
 * Validate and throw if invalid
 * Use this at server startup to fail fast
 */
export function validateBlockchainConfigOrThrow(logger?: any, db?: any): void {
  const result = validateBlockchainConfig(logger, db);

  if (!result.valid) {
    throw new Error(`Blockchain configuration invalid:\n${result.errors.join('\n')}`);
  }
}

export default { validateBlockchainConfig, validateBlockchainConfigOrThrow };
