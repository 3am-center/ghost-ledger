PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  xpub TEXT NOT NULL,
  created_at INTEGER DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS raw_usage_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  license_id TEXT NOT NULL,
  licenser_id TEXT NOT NULL,
  device_timestamp INTEGER NOT NULL,
  canonical_hour TEXT NOT NULL,
  derived_address TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  xrpl_tx_hash TEXT,
  inserted_at INTEGER DEFAULT (strftime('%s','now')),
  FOREIGN KEY (license_id) REFERENCES licenses(id)
);

CREATE TABLE IF NOT EXISTS hourly_usage_rollups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  license_id TEXT NOT NULL,
  licenser_id TEXT NOT NULL,
  canonical_hour TEXT NOT NULL,
  derived_address TEXT NOT NULL,
  total_seconds INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting',
  last_tx_hash TEXT,
  UNIQUE (license_id, licenser_id, canonical_hour, derived_address)
);

CREATE TABLE IF NOT EXISTS xrpl_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_hour TEXT NOT NULL,
  tx_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  hash TEXT,
  created_at INTEGER DEFAULT (strftime('%s','now')),
  status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS paychan_channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_hour TEXT NOT NULL,
  channel_id TEXT,
  opener_wallet TEXT NOT NULL,
  receiver_wallet TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  metadata TEXT,
  opened_at INTEGER DEFAULT (strftime('%s','now')),
  closed_at INTEGER
);

CREATE TABLE IF NOT EXISTS licensor_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_hour TEXT NOT NULL,
  claim_blob TEXT NOT NULL,
  signature TEXT NOT NULL,
  verification_result TEXT,
  created_at INTEGER DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS ui_stream_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER DEFAULT (strftime('%s','now'))
);
