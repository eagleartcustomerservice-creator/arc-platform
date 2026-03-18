-- Migration: Blockchain Monitoring Tables
-- Purpose: Add wallet/RPC/gas monitoring tables
-- Created: 2026-02-15
-- Note: blockchain_events table already exists from migration 075, wallet_balance_history from 076

-- Wallet balances (current state)
CREATE TABLE IF NOT EXISTS wallet_balances (
  address TEXT PRIMARY KEY,
  balance_matic REAL NOT NULL,
  balance_usd REAL NOT NULL,
  last_checked TEXT NOT NULL DEFAULT (datetime('now')),
  network TEXT NOT NULL DEFAULT 'polygon'
);

-- Wallet alerts (balance threshold violations)
CREATE TABLE IF NOT EXISTS wallet_alerts (
  alert_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address TEXT NOT NULL,
  severity TEXT NOT NULL, -- 'warning', 'critical'
  threshold_matic REAL NOT NULL,
  triggered_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  CHECK (severity IN ('warning', 'critical'))
);

CREATE INDEX IF NOT EXISTS idx_wallet_alerts_resolved ON wallet_alerts(resolved_at);
CREATE INDEX IF NOT EXISTS idx_wallet_alerts_triggered ON wallet_alerts(triggered_at DESC);

-- RPC health status (endpoint monitoring)
CREATE TABLE IF NOT EXISTS rpc_health_status (
  endpoint TEXT PRIMARY KEY,
  status TEXT NOT NULL, -- 'healthy', 'degraded', 'down'
  latency_ms INTEGER NOT NULL,
  last_checked TEXT NOT NULL DEFAULT (datetime('now')),
  error_message TEXT,
  CHECK (status IN ('healthy', 'degraded', 'down'))
);

-- Gas price history (time series)
CREATE TABLE IF NOT EXISTS gas_price_history (
  price_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  base_fee_gwei REAL NOT NULL,
  priority_fee_gwei REAL NOT NULL,
  estimated_cost_usd REAL NOT NULL,
  network TEXT NOT NULL DEFAULT 'polygon',
  timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_gas_history_timestamp ON gas_price_history(timestamp DESC);

-- Seed mock data for development/testing
INSERT OR IGNORE INTO wallet_balances (address, balance_matic, balance_usd, last_checked, network)
VALUES ('0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb', 2.5, 2.25, datetime('now'), 'polygon');

INSERT OR IGNORE INTO rpc_health_status (endpoint, status, latency_ms, last_checked)
VALUES
  ('https://polygon-rpc.com', 'healthy', 85, datetime('now')),
  ('https://rpc-mainnet.maticvigil.com', 'healthy', 120, datetime('now'));

INSERT OR IGNORE INTO gas_price_history (base_fee_gwei, priority_fee_gwei, estimated_cost_usd, network, timestamp)
VALUES (35.5, 2.0, 0.015, 'polygon', datetime('now'));
