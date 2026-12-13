-- ============================================================
-- P2P Energy Trading Platform - Database Initialization
-- Run this script to create the database and user
-- ============================================================

-- Create database (run as superuser)
-- CREATE DATABASE energy_trading;

-- Connect to energy_trading database before running schema.sql
-- \c energy_trading

-- Then run: \i schema.sql

-- ============================================================
-- Seed data for development/testing
-- ============================================================

-- Insert demo users (only for development)
INSERT INTO users (wallet_address, username, total_energy_sold, carbon_saved, rec_issued)
VALUES
  ('0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', 'alice_solar', 45.5, 22.75, 4),
  ('0x70997970c51812dc3a010c7d01b50e0d17dc79c8', 'bob_wind', 32.0, 16.0, 3),
  ('0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc', 'carol_green', 18.2, 9.1, 1)
ON CONFLICT (wallet_address) DO NOTHING;

-- Insert demo listings
INSERT INTO active_listings (blockchain_id, seller_address, amount_kwh, price_per_kwh_matic, status)
VALUES
  (0, '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', 5.5, 0.001, 'active'),
  (1, '0x70997970c51812dc3a010c7d01b50e0d17dc79c8', 10.0, 0.0009, 'active'),
  (2, '0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc', 3.2, 0.0012, 'active')
ON CONFLICT (blockchain_id) DO NOTHING;

-- Insert demo trade history
INSERT INTO trade_history (tx_hash, blockchain_listing_id, buyer_address, seller_address, amount_kwh, price_per_kwh_matic, total_paid_matic, status)
VALUES
  ('0xabc123def456abc123def456abc123def456abc123def456abc123def456abc1', 0, '0x70997970c51812dc3a010c7d01b50e0d17dc79c8', '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', 5.0, 0.001, 0.005, 'completed'),
  ('0xdef456abc123def456abc123def456abc123def456abc123def456abc123def4', 1, '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', '0x70997970c51812dc3a010c7d01b50e0d17dc79c8', 8.0, 0.0009, 0.0072, 'completed')
ON CONFLICT (tx_hash) DO NOTHING;

-- Insert demo meter readings
INSERT INTO meter_readings (wallet_address, solar_generation, home_consumption, available_surplus, battery_percentage, grid_export_rate)
VALUES
  ('0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', 3.5, 1.8, 1.7, 75.0, 1.0),
  ('0x70997970c51812dc3a010c7d01b50e0d17dc79c8', 2.1, 1.2, 0.9, 60.0, 0.5)
ON CONFLICT DO NOTHING;
