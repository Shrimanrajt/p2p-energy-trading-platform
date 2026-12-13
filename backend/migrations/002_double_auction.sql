-- Double Auction Mechanism Schema
-- Allows buyers to submit bids and sellers to submit asks with automatic matching

-- Bids table (buy orders)
CREATE TABLE IF NOT EXISTS bids (
    id SERIAL PRIMARY KEY,
    buyer_address VARCHAR(42) NOT NULL,
    amount_kwh DECIMAL(10,3) NOT NULL,
    max_price_per_kwh_matic DECIMAL(10,6) NOT NULL,
    total_budget_matic DECIMAL(10,6) GENERATED ALWAYS AS (amount_kwh * max_price_per_kwh_matic) STORED,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'matched', 'cancelled', 'expired')),
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Asks table (sell orders)
CREATE TABLE IF NOT EXISTS asks (
    id SERIAL PRIMARY KEY,
    seller_address VARCHAR(42) NOT NULL,
    amount_kwh DECIMAL(10,3) NOT NULL,
    min_price_per_kwh_matic DECIMAL(10,6) NOT NULL,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'matched', 'cancelled', 'expired')),
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Matches table (executed trades)
CREATE TABLE IF NOT EXISTS auction_matches (
    id SERIAL PRIMARY KEY,
    bid_id INTEGER NOT NULL REFERENCES bids(id) ON DELETE CASCADE,
    ask_id INTEGER NOT NULL REFERENCES asks(id) ON DELETE CASCADE,
    buyer_address VARCHAR(42) NOT NULL,
    seller_address VARCHAR(42) NOT NULL,
    amount_kwh DECIMAL(10,3) NOT NULL,
    match_price_per_kwh_matic DECIMAL(10,6) NOT NULL,
    total_price_matic DECIMAL(10,6) GENERATED ALWAYS AS (amount_kwh * match_price_per_kwh_matic) STORED,
    tx_hash VARCHAR(66),
    block_number INTEGER,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_bids_buyer_status ON bids(buyer_address, status);
CREATE INDEX IF NOT EXISTS idx_bids_price_desc ON bids(max_price_per_kwh_matic DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_asks_seller_status ON asks(seller_address, status);
CREATE INDEX IF NOT EXISTS idx_asks_price_asc ON asks(min_price_per_kwh_matic ASC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_matches_status ON auction_matches(status);
CREATE INDEX IF NOT EXISTS idx_matches_buyer ON auction_matches(buyer_address);
CREATE INDEX IF NOT EXISTS idx_matches_seller ON auction_matches(seller_address);

-- Update timestamps trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_bids_updated_at BEFORE UPDATE ON bids
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_asks_updated_at BEFORE UPDATE ON asks
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_matches_updated_at BEFORE UPDATE ON auction_matches
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Function to automatically match bids and asks
CREATE OR REPLACE FUNCTION match_auction_orders()
RETURNS TABLE(match_id INTEGER, bid_id INTEGER, ask_id INTEGER, amount_kwh DECIMAL, price DECIMAL) AS $$
DECLARE
    best_bid RECORD;
    best_ask RECORD;
    match_amount DECIMAL;
    match_price DECIMAL;
    new_match_id INTEGER;
BEGIN
    -- Find the highest bid (active, not expired)
    SELECT b.id, b.buyer_address, b.amount_kwh, b.max_price_per_kwh_matic
    INTO best_bid
    FROM bids b
    WHERE b.status = 'active' 
      AND b.expires_at > CURRENT_TIMESTAMP
      AND b.amount_kwh > 0
    ORDER BY b.max_price_per_kwh_matic DESC, b.created_at ASC
    LIMIT 1;
    
    -- Find the lowest ask (active, not expired)
    SELECT a.id, a.seller_address, a.amount_kwh, a.min_price_per_kwh_matic
    INTO best_ask
    FROM asks a
    WHERE a.status = 'active'
      AND a.expires_at > CURRENT_TIMESTAMP
      AND a.amount_kwh > 0
    ORDER BY a.min_price_per_kwh_matic ASC, a.created_at ASC
    LIMIT 1;
    
    -- Check if we have a match (bid price >= ask price)
    IF best_bid.id IS NOT NULL AND best_ask.id IS NOT NULL 
       AND best_bid.max_price_per_kwh_matic >= best_ask.min_price_per_kwh_matic THEN
       
        -- Calculate match amount (minimum of bid and ask amounts)
        match_amount := LEAST(best_bid.amount_kwh, best_ask.amount_kwh);
        
        -- Calculate match price (ask price favors seller, but could use midpoint)
        match_price := best_ask.min_price_per_kwh_matic;
        
        -- Create the match
        INSERT INTO auction_matches (bid_id, ask_id, buyer_address, seller_address, amount_kwh, match_price_per_kwh_matic)
        VALUES (best_bid.id, best_ask.id, best_bid.buyer_address, best_ask.seller_address, match_amount, match_price)
        RETURNING id INTO new_match_id;
        
        -- Update bid status and amount
        IF best_bid.amount_kwh > match_amount THEN
            UPDATE bids SET amount_kwh = amount_kwh - match_amount WHERE id = best_bid.id;
        ELSE
            UPDATE bids SET status = 'matched' WHERE id = best_bid.id;
        END IF;
        
        -- Update ask status and amount
        IF best_ask.amount_kwh > match_amount THEN
            UPDATE asks SET amount_kwh = amount_kwh - match_amount WHERE id = best_ask.id;
        ELSE
            UPDATE asks SET status = 'matched' WHERE id = best_ask.id;
        END IF;
        
        -- Return the match result
        RETURN QUERY SELECT new_match_id, best_bid.id, best_ask.id, match_amount, match_price;
    END IF;
    
    RETURN;
END;
$$ LANGUAGE plpgsql;
