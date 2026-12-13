-- ============================================================
-- P2P Energy Trading Platform - PostgreSQL Schema
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- USERS TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    wallet_address TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    email TEXT,
    total_energy_sold FLOAT DEFAULT 0,
    total_energy_bought FLOAT DEFAULT 0,
    total_earned_matic FLOAT DEFAULT 0,
    total_spent_matic FLOAT DEFAULT 0,
    carbon_saved FLOAT DEFAULT 0,
    rec_issued INTEGER DEFAULT 0,
    nonce TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

-- ============================================================
-- ACTIVE LISTINGS TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS active_listings (
    id SERIAL PRIMARY KEY,
    blockchain_id INTEGER UNIQUE,
    seller_address TEXT NOT NULL REFERENCES users(wallet_address) ON DELETE CASCADE,
    amount_kwh FLOAT NOT NULL CHECK (amount_kwh > 0),
    price_per_kwh_matic FLOAT NOT NULL CHECK (price_per_kwh_matic > 0),
    total_price_matic FLOAT GENERATED ALWAYS AS (amount_kwh * price_per_kwh_matic) STORED,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled', 'partially_filled')),
    filled_kwh FLOAT DEFAULT 0,
    tx_hash TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_listings_seller ON active_listings(seller_address);
CREATE INDEX IF NOT EXISTS idx_listings_status ON active_listings(status);
CREATE INDEX IF NOT EXISTS idx_listings_price ON active_listings(price_per_kwh_matic);
CREATE INDEX IF NOT EXISTS idx_listings_blockchain_id ON active_listings(blockchain_id);
CREATE INDEX IF NOT EXISTS idx_listings_created_at ON active_listings(created_at);

-- ============================================================
-- TRADE HISTORY TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS trade_history (
    id SERIAL PRIMARY KEY,
    tx_hash TEXT UNIQUE NOT NULL,
    blockchain_listing_id INTEGER,
    buyer_address TEXT NOT NULL,
    seller_address TEXT NOT NULL,
    amount_kwh FLOAT NOT NULL CHECK (amount_kwh > 0),
    price_per_kwh_matic FLOAT NOT NULL,
    total_paid_matic FLOAT NOT NULL CHECK (total_paid_matic > 0),
    status TEXT DEFAULT 'completed' CHECK (status IN ('completed', 'pending', 'failed')),
    block_number BIGINT,
    network TEXT DEFAULT 'polygon-amoy',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_history_buyer ON trade_history(buyer_address);
CREATE INDEX IF NOT EXISTS idx_history_seller ON trade_history(seller_address);
CREATE INDEX IF NOT EXISTS idx_history_tx_hash ON trade_history(tx_hash);
CREATE INDEX IF NOT EXISTS idx_history_created_at ON trade_history(created_at);
CREATE INDEX IF NOT EXISTS idx_history_status ON trade_history(status);

-- ============================================================
-- METER READINGS TABLE (IoT)
-- ============================================================
CREATE TABLE IF NOT EXISTS meter_readings (
    id SERIAL PRIMARY KEY,
    wallet_address TEXT NOT NULL REFERENCES users(wallet_address) ON DELETE CASCADE,
    solar_generation FLOAT DEFAULT 0,
    home_consumption FLOAT DEFAULT 0,
    available_surplus FLOAT DEFAULT 0,
    battery_percentage FLOAT DEFAULT 0,
    grid_export_rate FLOAT DEFAULT 0,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_meter_wallet ON meter_readings(wallet_address);
CREATE INDEX IF NOT EXISTS idx_meter_timestamp ON meter_readings(timestamp);

-- ============================================================
-- PRICE PREDICTIONS TABLE (AI Engine)
-- ============================================================
CREATE TABLE IF NOT EXISTS price_predictions (
    id SERIAL PRIMARY KEY,
    predicted_price FLOAT NOT NULL,
    demand_level TEXT,
    time_of_day TEXT,
    peak_multiplier FLOAT DEFAULT 1.0,
    confidence FLOAT,
    valid_until TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_predictions_created_at ON price_predictions(created_at);

-- ============================================================
-- BLOCKCHAIN EVENTS LOG TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS blockchain_events (
    id SERIAL PRIMARY KEY,
    event_name TEXT NOT NULL,
    tx_hash TEXT UNIQUE NOT NULL,
    block_number BIGINT,
    contract_address TEXT,
    event_data JSONB,
    processed BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_events_tx_hash ON blockchain_events(tx_hash);
CREATE INDEX IF NOT EXISTS idx_events_processed ON blockchain_events(processed);
CREATE INDEX IF NOT EXISTS idx_events_event_name ON blockchain_events(event_name);

-- ============================================================
-- RENEWABLE ENERGY CERTIFICATES TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS rec_certificates (
    id SERIAL PRIMARY KEY,
    certificate_id TEXT UNIQUE DEFAULT uuid_generate_v4()::TEXT,
    wallet_address TEXT NOT NULL REFERENCES users(wallet_address) ON DELETE CASCADE,
    energy_kwh FLOAT NOT NULL,
    carbon_offset FLOAT NOT NULL,
    issued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    valid_until TIMESTAMP DEFAULT (CURRENT_TIMESTAMP + INTERVAL '1 year'),
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked'))
);

CREATE INDEX IF NOT EXISTS idx_rec_wallet ON rec_certificates(wallet_address);
CREATE INDEX IF NOT EXISTS idx_rec_status ON rec_certificates(status);

-- ============================================================
-- UPDATE TIMESTAMP TRIGGER FUNCTION
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_listings_updated_at
    BEFORE UPDATE ON active_listings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
