import psycopg2
import psycopg2.extras
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import os
import logging
from lstm_model import EnergyPriceLSTM

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Database configuration
DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", 5432)),
    "database": os.getenv("DB_NAME", "energy_trading"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "your_local_db_password"),
}

def get_db_connection():
    """Get database connection"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        return conn
    except Exception as e:
        logger.error(f"Database connection failed: {e}")
        return None

def fetch_historical_data():
    """Fetch historical trading data for training"""
    conn = get_db_connection()
    if not conn:
        return None
    
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            # Get trade history with additional features
            query = """
            SELECT 
                th.price_per_kwh_matic,
                th.amount_kwh,
                th.created_at,
                th.status,
                (SELECT COUNT(*) FROM active_listings al WHERE al.status = 'active' AND al.created_at <= th.created_at) as active_listings_count,
                CASE 
                    WHEN EXTRACT(HOUR FROM th.created_at) BETWEEN 7 AND 9 OR EXTRACT(HOUR FROM th.created_at) BETWEEN 17 AND 20 
                    THEN 'high'
                    WHEN EXTRACT(HOUR FROM th.created_at) BETWEEN 22 AND 23 OR EXTRACT(HOUR FROM th.created_at) BETWEEN 0 AND 5
                    THEN 'low'
                    ELSE 'normal'
                END as demand_level
            FROM trade_history th
            WHERE th.created_at >= NOW() - INTERVAL '30 days'
                AND th.price_per_kwh_matic IS NOT NULL
                AND th.amount_kwh IS NOT NULL
                AND th.status = 'completed'
            ORDER BY th.created_at ASC
            """
            
            cur.execute(query)
            records = cur.fetchall()
            
            if not records:
                logger.warning("No historical data found")
                return None
            
            df = pd.DataFrame(records)
            logger.info(f"Fetched {len(df)} historical records")
            
            # If we have less than 100 records, also include listing data
            if len(df) < 100:
                logger.info("Fetching additional listing data to augment training set")
                
                # Get listing data as additional price points
                listing_query = """
                SELECT 
                    al.price_per_kwh_matic,
                    al.amount_kwh,
                    al.created_at,
                    'listed' as status,
                    (SELECT COUNT(*) FROM active_listings al2 WHERE al2.status = 'active' AND al2.created_at <= al.created_at) as active_listings_count,
                    CASE 
                        WHEN EXTRACT(HOUR FROM al.created_at) BETWEEN 7 AND 9 OR EXTRACT(HOUR FROM al.created_at) BETWEEN 17 AND 20 
                        THEN 'high'
                        WHEN EXTRACT(HOUR FROM al.created_at) BETWEEN 22 AND 23 OR EXTRACT(HOUR FROM al.created_at) BETWEEN 0 AND 5
                        THEN 'low'
                        ELSE 'normal'
                    END as demand_level
                FROM active_listings al
                WHERE al.created_at >= NOW() - INTERVAL '30 days'
                    AND al.price_per_kwh_matic IS NOT NULL
                    AND al.amount_kwh IS NOT NULL
                ORDER BY al.created_at ASC
                """
                
                cur.execute(listing_query)
                listing_records = cur.fetchall()
                
                if listing_records:
                    listing_df = pd.DataFrame(listing_records)
                    # Combine trade and listing data
                    df = pd.concat([df, listing_df], ignore_index=True)
                    df = df.sort_values('created_at')
                    logger.info(f"Combined dataset has {len(df)} records")
            
            return df
            
    except Exception as e:
        logger.error(f"Error fetching historical data: {e}")
        return None
    finally:
        conn.close()

def generate_synthetic_data(df, target_records=1000):
    """Generate synthetic data to augment training set if needed"""
    if len(df) >= target_records:
        return df
    
    logger.info(f"Generating synthetic data: {len(df)} -> {target_records} records")
    
    # Calculate statistics from real data
    price_mean = df['price_per_kwh_matic'].mean()
    price_std = df['price_per_kwh_matic'].std()
    amount_mean = df['amount_kwh'].mean()
    amount_std = df['amount_kwh'].std()
    
    # Generate synthetic records
    synthetic_records = []
    current_time = df['created_at'].max()
    
    for i in range(target_records - len(df)):
        # Generate realistic variations
        hour = (current_time.hour + i) % 24
        day_offset = (current_time.day + (current_time.hour + i) // 24) - current_time.day
        new_time = current_time + timedelta(hours=i+1)
        
        # Price with time-based patterns
        base_price = price_mean
        if 7 <= hour <= 9 or 17 <= hour <= 20:  # Peak hours
            base_price *= 1.5
        elif 22 <= hour or hour <= 5:  # Night hours
            base_price *= 0.8
        
        price = np.random.normal(base_price, price_std * 0.3)
        price = max(0.000001, min(1.0, price))  # Clamp to valid range
        
        # Amount
        amount = np.random.normal(amount_mean, amount_std * 0.5)
        amount = max(0.001, min(10000, amount))  # Clamp to valid range
        
        # Demand level based on hour
        if 7 <= hour <= 9 or 17 <= hour <= 20:
            demand_level = 'high'
        elif 22 <= hour or hour <= 5:
            demand_level = 'low'
        else:
            demand_level = 'normal'
        
        # Active listings (simulate market activity)
        base_listings = 10
        if demand_level == 'high':
            base_listings = np.random.randint(5, 15)
        elif demand_level == 'low':
            base_listings = np.random.randint(15, 30)
        else:
            base_listings = np.random.randint(8, 20)
        
        synthetic_records.append({
            'price_per_kwh_matic': price,
            'amount_kwh': amount,
            'created_at': new_time,
            'status': 'synthetic',
            'active_listings_count': base_listings,
            'demand_level': demand_level
        })
    
    synthetic_df = pd.DataFrame(synthetic_records)
    
    # Combine real and synthetic data
    combined_df = pd.concat([df, synthetic_df], ignore_index=True)
    combined_df = combined_df.sort_values('created_at')
    
    logger.info(f"Generated {len(synthetic_records)} synthetic records")
    return combined_df

def main():
    """Main training function"""
    logger.info("Starting LSTM model training...")
    
    # Fetch historical data
    df = fetch_historical_data()
    
    if df is None or len(df) == 0:
        logger.error("No data available for training")
        return False
    
    # Generate synthetic data if needed
    df = generate_synthetic_data(df, target_records=1000)
    
    # Initialize LSTM model
    lstm = EnergyPriceLSTM(sequence_length=24)
    
    # Train model
    success = lstm.train(df, epochs=100, batch_size=32)
    
    if success:
        logger.info("✅ LSTM model training completed successfully")
        
        # Test prediction
        logger.info("Testing model prediction...")
        test_predictions = lstm.predict(df.tail(50), steps_ahead=5)
        
        if test_predictions:
            logger.info(f"Sample predictions for next 5 hours: {[round(p, 6) for p in test_predictions]}")
        
        # Display model info
        model_info = lstm.get_model_info()
        if model_info:
            logger.info(f"Model info: {model_info}")
        
        return True
    else:
        logger.error("❌ Model training failed")
        return False

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
