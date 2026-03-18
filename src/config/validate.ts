/**
 * Environment Configuration Validation
 *
 * Validates required environment variables on startup
 * Provides clear error messages for missing or invalid configs
 */

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateEnvironment(): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const DEV_METRICS_SCRAPE_TOKEN = 'arc-dev-prometheus-scrape-token';

  const env = String(process.env.NODE_ENV || 'development').toLowerCase();

  const jwtSecret = typeof process.env.JWT_SECRET === 'string' ? process.env.JWT_SECRET.trim() : '';
  const metricsScrapeToken =
    typeof process.env.METRICS_SCRAPE_TOKEN === 'string' ? process.env.METRICS_SCRAPE_TOKEN.trim() : '';
  const alertWebhookUrl = typeof process.env.ALERT_WEBHOOK_URL === 'string' ? process.env.ALERT_WEBHOOK_URL.trim() : '';
  const dbPath = typeof process.env.DB_PATH === 'string' ? process.env.DB_PATH.trim() : '';
  const legacyDbPath = typeof process.env.DATABASE_PATH === 'string' ? process.env.DATABASE_PATH.trim() : '';

  const databaseProvider = (process.env.DATABASE_PROVIDER || '').toLowerCase();
  const isPostgres = databaseProvider === 'postgres';
  const corsOrigins = parseOriginList(process.env.CORS_ORIGIN);
  const hasWildcardCors = corsOrigins.includes('*');
  const authBootstrapAllowInProd = process.env.AUTH_BOOTSTRAP_SECRET_ALLOW_IN_PROD === 'true';

  // Required variables (strict only in production; warn in dev)
  if (env === 'production') {
    if (!jwtSecret) errors.push('Missing required environment variable: JWT_SECRET');
    if (!isPostgres && !dbPath && !legacyDbPath) {
      errors.push('Missing DB_PATH (required in production when DATABASE_PROVIDER is not postgres)');
    }
  } else if (env !== 'test') {
    if (!jwtSecret) warnings.push('JWT_SECRET not set; using development default (do not use in production)');
    if (!dbPath && !legacyDbPath) warnings.push('DB_PATH not set; defaulting to ./db/arc.sqlite');
  }

  // Validate JWT_SECRET length
  if (jwtSecret) {
    if (jwtSecret.length < 32) {
      if (env === 'production') {
        errors.push('JWT_SECRET must be at least 32 characters for security');
      } else if (env !== 'test') {
        warnings.push('JWT_SECRET should be at least 32 characters for security');
      }
    }

    if (env === 'production' && jwtSecret === 'arc-core-dev-secret-change-in-production') {
      errors.push('JWT_SECRET must not use the development default in production');
    }
  }

  // Metrics scrape token hardening
  if (!metricsScrapeToken) {
    if (env === 'production') {
      errors.push('Missing METRICS_SCRAPE_TOKEN (required in production for authenticated metrics scraping)');
    } else if (env !== 'test') {
      warnings.push('METRICS_SCRAPE_TOKEN not set; Prometheus scraping may fail if /metrics is protected');
    }
  } else {
    if (metricsScrapeToken.length < 24) {
      if (env === 'production') {
        errors.push('METRICS_SCRAPE_TOKEN must be at least 24 characters in production');
      } else if (env !== 'test') {
        warnings.push('METRICS_SCRAPE_TOKEN should be at least 24 characters');
      }
    }

    if (env === 'production' && metricsScrapeToken === DEV_METRICS_SCRAPE_TOKEN) {
      errors.push('METRICS_SCRAPE_TOKEN must not use the development default in production');
    }
  }

  // Alert sink hardening
  if (!alertWebhookUrl) {
    if (env === 'production') {
      errors.push('Missing ALERT_WEBHOOK_URL (required in production for critical alert routing)');
    }
  } else if (!isValidUrl(alertWebhookUrl)) {
    if (env === 'production') {
      errors.push(`Invalid ALERT_WEBHOOK_URL: ${alertWebhookUrl}`);
    } else if (env !== 'test') {
      warnings.push(`Invalid ALERT_WEBHOOK_URL: ${alertWebhookUrl}`);
    }
  }

  // Stripe configuration (required for payments)
  if (!process.env.STRIPE_SECRET_KEY) {
    warnings.push('STRIPE_SECRET_KEY not set - payment features will be disabled');
  }

  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    warnings.push('STRIPE_WEBHOOK_SECRET not set - webhook verification will fail');
  }

  // OpenAI configuration (optional but recommended)
  if (!process.env.OPENAI_API_KEY) {
    warnings.push('OPENAI_API_KEY not set - AI metadata features will be disabled');
  }

  // Gmail OAuth configuration (strict gate when enabled)
  const gmailOauthEnabled = process.env.GMAIL_OAUTH_ENABLED === 'true';
  if (gmailOauthEnabled) {
    const gmailClientId = typeof process.env.GMAIL_OAUTH_CLIENT_ID === 'string'
      ? process.env.GMAIL_OAUTH_CLIENT_ID.trim()
      : '';
    const gmailClientSecret = typeof process.env.GMAIL_OAUTH_CLIENT_SECRET === 'string'
      ? process.env.GMAIL_OAUTH_CLIENT_SECRET.trim()
      : '';
    const gmailRedirectUri = typeof process.env.GMAIL_OAUTH_REDIRECT_URI === 'string'
      ? process.env.GMAIL_OAUTH_REDIRECT_URI.trim()
      : '';
    const gmailTokenPath = typeof process.env.GMAIL_OAUTH_TOKEN_PATH === 'string'
      ? process.env.GMAIL_OAUTH_TOKEN_PATH.trim()
      : '';
    const gmailScopes = typeof process.env.GMAIL_OAUTH_SCOPES === 'string'
      ? process.env.GMAIL_OAUTH_SCOPES.trim()
      : '';

    if (!gmailClientId) errors.push('Missing GMAIL_OAUTH_CLIENT_ID (required when GMAIL_OAUTH_ENABLED=true)');
    if (!gmailClientSecret) errors.push('Missing GMAIL_OAUTH_CLIENT_SECRET (required when GMAIL_OAUTH_ENABLED=true)');
    if (!gmailRedirectUri) errors.push('Missing GMAIL_OAUTH_REDIRECT_URI (required when GMAIL_OAUTH_ENABLED=true)');
    if (!gmailTokenPath) errors.push('Missing GMAIL_OAUTH_TOKEN_PATH (required when GMAIL_OAUTH_ENABLED=true)');
    if (!gmailScopes) warnings.push('GMAIL_OAUTH_SCOPES not set; default scope gmail.modify will be used');

    if (gmailRedirectUri && !isValidUrl(gmailRedirectUri)) {
      errors.push(`Invalid GMAIL_OAUTH_REDIRECT_URI: ${gmailRedirectUri}`);
    }
  }

  const authBootstrapSecret =
    typeof process.env.AUTH_BOOTSTRAP_SECRET === 'string' ? process.env.AUTH_BOOTSTRAP_SECRET.trim() : '';
  if (authBootstrapSecret) {
    if (authBootstrapSecret.length < 24) {
      warnings.push('AUTH_BOOTSTRAP_SECRET should be at least 24 characters');
    }
    if (env === 'production' && !authBootstrapAllowInProd) {
      errors.push(
        'AUTH_BOOTSTRAP_SECRET must be disabled in production (set AUTH_BOOTSTRAP_SECRET_ALLOW_IN_PROD=true only for controlled break-glass scenarios)',
      );
    }
  }

  const mediaSigningSecret =
    typeof process.env.MEDIA_SIGNING_SECRET === 'string' ? process.env.MEDIA_SIGNING_SECRET.trim() : '';
  if (!mediaSigningSecret) {
    if (env === 'production') {
      errors.push('Missing MEDIA_SIGNING_SECRET (required in production for media trust boundary)');
    } else if (env !== 'test') {
      warnings.push('MEDIA_SIGNING_SECRET not set; signed media URLs will use JWT_SECRET/development fallback');
    }
  } else if (mediaSigningSecret.length < 32) {
    if (env === 'production') {
      errors.push('MEDIA_SIGNING_SECRET must be at least 32 characters in production');
    } else if (env !== 'test') {
      warnings.push('MEDIA_SIGNING_SECRET should be at least 32 characters');
    }
  }

  const mediaStorageProvider =
    typeof process.env.MEDIA_STORAGE_PROVIDER === 'string'
      ? process.env.MEDIA_STORAGE_PROVIDER.trim().toLowerCase()
      : '';
  if (mediaStorageProvider && !['filesystem', 's3', 'r2'].includes(mediaStorageProvider)) {
    errors.push(`Invalid MEDIA_STORAGE_PROVIDER: ${process.env.MEDIA_STORAGE_PROVIDER} (must be: filesystem, s3, r2)`);
  }

  // Validate numeric configs
  if (process.env.PORT && isNaN(parseInt(process.env.PORT))) {
    errors.push(`Invalid PORT value: ${process.env.PORT} (must be a number)`);
  }

  if (process.env.RATE_LIMIT_MAX && isNaN(parseInt(process.env.RATE_LIMIT_MAX))) {
    errors.push(`Invalid RATE_LIMIT_MAX value: ${process.env.RATE_LIMIT_MAX} (must be a number)`);
  }

  if (process.env.PLATFORM_FEE_PERCENTAGE) {
    const fee = parseFloat(process.env.PLATFORM_FEE_PERCENTAGE);
    if (isNaN(fee) || fee < 0 || fee > 100) {
      errors.push(`Invalid PLATFORM_FEE_PERCENTAGE: ${process.env.PLATFORM_FEE_PERCENTAGE} (must be 0-100)`);
    }
  }

  if (process.env.PAYOUT_MINIMUM_USD) {
    const min = parseFloat(process.env.PAYOUT_MINIMUM_USD);
    if (isNaN(min) || min < 0) {
      errors.push(`Invalid PAYOUT_MINIMUM_USD: ${process.env.PAYOUT_MINIMUM_USD} (must be >= 0)`);
    }
  }

  // Validate payout schedule
  if (process.env.PAYOUT_SCHEDULE) {
    const valid = ['weekly', 'monthly', 'manual'];
    if (!valid.includes(process.env.PAYOUT_SCHEDULE)) {
      errors.push(`Invalid PAYOUT_SCHEDULE: ${process.env.PAYOUT_SCHEDULE} (must be: ${valid.join(', ')})`);
    }
  }

  // Validate URLs
  if (process.env.FRONTEND_URL && !isValidUrl(process.env.FRONTEND_URL)) {
    errors.push(`Invalid FRONTEND_URL: ${process.env.FRONTEND_URL}`);
  }

  if (env === 'production' && !process.env.FRONTEND_URL) {
    errors.push('Missing FRONTEND_URL (required in production)');
  }

  if (process.env.CORS_ORIGIN) {
    const invalidOrigins = corsOrigins.filter((origin) => origin !== '*' && !isValidUrl(origin));
    if (invalidOrigins.length > 0) {
      const msg = `Invalid CORS_ORIGIN value(s): ${invalidOrigins.join(', ')}`;
      if (env === 'production') errors.push(msg);
      else warnings.push(msg);
    }
    if (env === 'production' && hasWildcardCors) {
      errors.push('CORS_ORIGIN must not include wildcard "*" in production');
    }
  } else if (env === 'production') {
    errors.push('Missing CORS_ORIGIN (required in production)');
  }

  // Blockchain vars (only validate when BLOCKCHAIN_ENABLED=true)
  const blockchainEnabled = process.env.BLOCKCHAIN_ENABLED === 'true';
  if (blockchainEnabled && env !== 'test') {
    if (!process.env.POLYGON_RPC_URL) {
      warnings.push('POLYGON_RPC_URL not set - blockchain transactions will fail without an RPC endpoint');
    }
    if (!process.env.PLATFORM_WALLET_PRIVATE_KEY) {
      if (env === 'production') {
        errors.push('Missing required secret: PLATFORM_WALLET_PRIVATE_KEY (required when BLOCKCHAIN_ENABLED=true)');
      } else {
        warnings.push('PLATFORM_WALLET_PRIVATE_KEY not set - minting will be disabled');
      }
    }
    if (!process.env.NFT_CONTRACT_ADDRESS) {
      warnings.push('NFT_CONTRACT_ADDRESS not set - NFT operations will fail');
    }
    const ipfsProvider = (process.env.IPFS_PROVIDER || '').toLowerCase();
    if (ipfsProvider === 'pinata') {
      if (!process.env.PINATA_API_KEY || !process.env.PINATA_SECRET_KEY) {
        warnings.push('PINATA_API_KEY/PINATA_SECRET_KEY not set - IPFS uploads via Pinata will fail');
      }
    }
  }

  // Storage credentials (required in production for cloud providers)
  if (mediaStorageProvider === 's3' || mediaStorageProvider === 'r2') {
    if (!process.env.S3_ACCESS_KEY_ID || !process.env.S3_SECRET_ACCESS_KEY) {
      if (env === 'production') {
        errors.push(
          `Missing S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY (required for MEDIA_STORAGE_PROVIDER=${mediaStorageProvider})`,
        );
      } else if (env !== 'test') {
        warnings.push(`S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY not set for ${mediaStorageProvider} storage provider`);
      }
    }
  }

  // Database provider validation
  if (databaseProvider === 'postgres') {
    if (!process.env.POSTGRES_URL) {
      if (env === 'production') {
        errors.push('Missing POSTGRES_URL (required when DATABASE_PROVIDER=postgres)');
      } else if (env !== 'test') {
        warnings.push('POSTGRES_URL not set - DATABASE_PROVIDER=postgres requires a connection URL');
      }
    }
  }

  // Stripe: upgrade warnings to errors in production when STRIPE_ENABLED=true
  const stripeEnabled = process.env.STRIPE_ENABLED === 'true';
  if (stripeEnabled && env === 'production') {
    if (!process.env.STRIPE_SECRET_KEY) {
      errors.push('Missing STRIPE_SECRET_KEY (required when STRIPE_ENABLED=true in production)');
    }
    if (!process.env.STRIPE_WEBHOOK_SECRET) {
      errors.push('Missing STRIPE_WEBHOOK_SECRET (required when STRIPE_ENABLED=true in production)');
    }
  }

  // CDC format validation
  if (process.env.CDC_EXPORT_FORMAT) {
    const validFormats = ['ndjson', 'csv', 'json'];
    if (!validFormats.includes(process.env.CDC_EXPORT_FORMAT.toLowerCase())) {
      errors.push(`Invalid CDC_EXPORT_FORMAT: ${process.env.CDC_EXPORT_FORMAT} (must be: ndjson, csv, json)`);
    }
  }

  // Additional numeric env var validation
  if (process.env.MINT_DAILY_CAP) {
    const cap = parseInt(process.env.MINT_DAILY_CAP, 10);
    if (isNaN(cap) || cap <= 0 || !Number.isInteger(cap) || String(cap) !== process.env.MINT_DAILY_CAP.trim()) {
      errors.push(`Invalid MINT_DAILY_CAP: ${process.env.MINT_DAILY_CAP} (must be a positive integer)`);
    }
  }

  if (process.env.AI_MONTHLY_BUDGET) {
    const budget = parseFloat(process.env.AI_MONTHLY_BUDGET);
    if (isNaN(budget) || budget <= 0) {
      errors.push(`Invalid AI_MONTHLY_BUDGET: ${process.env.AI_MONTHLY_BUDGET} (must be a positive number)`);
    }
  }

  if (process.env.AI_CONFIDENCE_THRESHOLD) {
    const threshold = parseFloat(process.env.AI_CONFIDENCE_THRESHOLD);
    if (isNaN(threshold) || threshold < 0 || threshold > 1) {
      errors.push(`Invalid AI_CONFIDENCE_THRESHOLD: ${process.env.AI_CONFIDENCE_THRESHOLD} (must be between 0 and 1)`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function isValidUrl(urlString: string): boolean {
  try {
    new URL(urlString);
    return true;
  } catch {
    return false;
  }
}

function parseOriginList(value: string | undefined): string[] {
  return (value || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function printValidationResults(result: ValidationResult) {
  if (result.errors.length > 0) {
    console.error('\n❌ Environment Configuration Errors:');
    result.errors.forEach((err) => console.error(`  - ${err}`));
    console.error('\nPlease check your .env file and fix the errors above.\n');
  }

  if (result.warnings.length > 0) {
    console.warn('\n⚠️  Environment Configuration Warnings:');
    result.warnings.forEach((warn) => console.warn(`  - ${warn}`));
    console.warn('');
  }

  if (result.valid && result.warnings.length === 0) {
    // eslint-disable-next-line no-console
    console.log('✅ Environment configuration valid');
  }
}

export function ensureValidEnvironment() {
  const env = String(process.env.NODE_ENV || 'development').toLowerCase();
  if (env === 'test') return;

  const result = validateEnvironment();
  printValidationResults(result);

  if (!result.valid) {
    process.exit(1);
  }
}
