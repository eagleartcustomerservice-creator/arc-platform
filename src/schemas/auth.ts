/**
 * JSON Schema definitions for auth routes
 *
 * Covers: login (token issuance), bootstrap, refresh, MFA, logout,
 * password rotation, wallet update.
 */

export const authTokenSchema = {
  $id: 'authToken',
  type: 'object',
  required: ['person_id', 'password'],
  properties: {
    person_id: {
      type: 'string',
      minLength: 1,
      description: 'Person ID to authenticate',
    },
    password: {
      type: 'string',
      minLength: 1,
      description: 'Account password',
    },
    roles: {
      type: 'array',
      items: { type: 'string' },
      description: 'Optional role subset to request',
    },
    tier: {
      type: 'string',
      description: 'Tier override (must match person record)',
    },
    email: {
      type: 'string',
      format: 'email',
      description: 'Email override (must match person record)',
    },
    caps_requested: {
      type: 'array',
      items: { type: 'string' },
      description: 'Optional capability subset to request',
    },
  },
  additionalProperties: false,
};

export const authBootstrapSchema = {
  $id: 'authBootstrap',
  type: 'object',
  required: ['person_id', 'password'],
  properties: {
    person_id: {
      type: 'string',
      minLength: 1,
      description: 'Person ID to provision credentials for',
    },
    password: {
      type: 'string',
      minLength: 8,
      description: 'Initial password (must meet strength requirements)',
    },
    email: {
      type: 'string',
      format: 'email',
      description: 'Optional email for verification against person record',
    },
  },
  additionalProperties: false,
};

export const authRefreshSchema = {
  $id: 'authRefresh',
  type: 'object',
  required: ['refresh_token'],
  properties: {
    refresh_token: {
      type: 'string',
      minLength: 1,
      description: 'Refresh token to rotate',
    },
  },
  additionalProperties: false,
};

export const authLogoutSchema = {
  $id: 'authLogout',
  type: 'object',
  properties: {
    refresh_token: {
      type: 'string',
      description: 'Refresh token to revoke',
    },
    session_id: {
      type: 'string',
      format: 'uuid',
      description: 'Session ID to revoke',
    },
  },
  additionalProperties: false,
};

export const authPasswordRotateSchema = {
  $id: 'authPasswordRotate',
  type: 'object',
  required: ['current_password', 'new_password'],
  properties: {
    current_password: {
      type: 'string',
      minLength: 1,
      description: 'Current password for verification',
    },
    new_password: {
      type: 'string',
      minLength: 8,
      description: 'New password (must meet strength requirements)',
    },
  },
  additionalProperties: false,
};

export const authWalletUpdateSchema = {
  $id: 'authWalletUpdate',
  type: 'object',
  required: ['wallet_address'],
  properties: {
    wallet_address: {
      type: ['string', 'null'],
      pattern: '^0x[a-fA-F0-9]{40}$',
      description: 'EVM wallet address (0x + 40 hex chars) or null to clear',
    },
  },
  additionalProperties: false,
};

export const authMfaEnableSchema = {
  $id: 'authMfaEnable',
  type: 'object',
  properties: {},
  additionalProperties: false,
};

export const authMfaVerifySetupSchema = {
  $id: 'authMfaVerifySetup',
  type: 'object',
  required: ['code'],
  properties: {
    code: {
      type: 'string',
      minLength: 6,
      maxLength: 6,
      pattern: '^[0-9]{6}$',
      description: 'TOTP code from authenticator app',
    },
  },
  additionalProperties: false,
};

export const authMfaVerifySchema = {
  $id: 'authMfaVerify',
  type: 'object',
  required: ['challenge_id', 'code'],
  properties: {
    challenge_id: {
      type: 'string',
      minLength: 1,
      description: 'MFA challenge ID from login response',
    },
    code: {
      type: 'string',
      minLength: 6,
      maxLength: 10,
      description: 'TOTP code or backup code',
    },
  },
  additionalProperties: false,
};

export const authMfaDisableSchema = {
  $id: 'authMfaDisable',
  type: 'object',
  required: ['password'],
  properties: {
    password: {
      type: 'string',
      minLength: 1,
      description: 'Password confirmation to disable MFA',
    },
  },
  additionalProperties: false,
};

export const authRevokeAllSessionsSchema = {
  $id: 'authRevokeAllSessions',
  type: 'object',
  properties: {
    except_current: {
      type: 'boolean',
      default: false,
      description: 'Keep current session active while revoking others',
    },
  },
  additionalProperties: false,
};

export const authPasswordRequestResetSchema = {
  $id: 'authPasswordRequestReset',
  type: 'object' as const,
  required: ['email'],
  properties: {
    email: {
      type: 'string',
      format: 'email',
      description: 'Account email address for password reset',
    },
  },
  additionalProperties: false,
};

export const authPasswordResetSchema = {
  $id: 'authPasswordReset',
  type: 'object' as const,
  required: ['token', 'new_password'],
  properties: {
    token: {
      type: 'string',
      minLength: 1,
      description: 'Password reset token from email link',
    },
    new_password: {
      type: 'string',
      minLength: 8,
      description: 'New password (must meet strength requirements)',
    },
  },
  additionalProperties: false,
};
