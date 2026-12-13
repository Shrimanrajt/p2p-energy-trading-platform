from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import os
import math
import random
from datetime import datetime
import psycopg2
import psycopg2.extras
from dotenv import load_dotenv
import logging
from lstm_model import EnergyPriceLSTM

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

load_dotenv()

app = FastAPI(
    title="Energy Trading AI Price Prediction Service",
    description="Predicts optimal energy prices based on demand, time, and historical data",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", 5432)),
    "database": os.getenv("DB_NAME", "energy_trading"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "your_local_db_password"),
}

BASE_RATE = float(os.getenv("BASE_ENERGY_RATE", "0.001"))

# Initialize LSTM model
lstm_model = EnergyPriceLSTM()
model_loaded = lstm_model.load_model()
use_lstm = model_loaded  # Use LSTM if available, fallback to rule-based

if use_lstm:
    logger.info("✅ LSTM model loaded successfully")
else:
    logger.info("⚠️  LSTM model not found, using rule-based prediction")

def get_db_connection():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        return conn
    except Exception:
        return None


def get_historical_prices(limit: int = 100):
    conn = get_db_connection()
    if not conn:
        return []
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                """
                SELECT price_per_kwh_matic, created_at
                FROM trade_history
                ORDER BY created_at DESC
                LIMIT %s
                """,
                (limit,),
            )
            return cur.fetchall()
    except Exception:
        return []
    finally:
        conn.close()


def get_active_listing_count():
    conn = get_db_connection()
    if not conn:
        return 0
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM active_listings WHERE status = 'active'")
            return cur.fetchone()[0]
    except Exception:
        return 0
    finally:
        conn.close()

def get_lstm_prediction_data():
    """Get recent data for LSTM prediction"""
    conn = get_db_connection()
    if not conn:
        return None
    
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            # Get recent trades and listings for LSTM input
            query = """
            SELECT 
                price_per_kwh_matic,
                amount_kwh,
                created_at,
                status,
                (SELECT COUNT(*) FROM active_listings al WHERE al.status = 'active' AND al.created_at <= th.created_at) as active_listings_count,
                CASE 
                    WHEN EXTRACT(HOUR FROM th.created_at) BETWEEN 7 AND 9 OR EXTRACT(HOUR FROM th.created_at) BETWEEN 17 AND 20 
                    THEN 'high'
                    WHEN EXTRACT(HOUR FROM th.created_at) BETWEEN 22 AND 23 OR EXTRACT(HOUR FROM th.created_at) BETWEEN 0 AND 5
                    THEN 'low'
                    ELSE 'normal'
                END as demand_level
            FROM (
                SELECT price_per_kwh_matic, amount_kwh, created_at, 'trade' as status
                FROM trade_history 
                WHERE created_at >= NOW() - INTERVAL '7 days'
                    AND status = 'completed'
                UNION ALL
                SELECT price_per_kwh_matic, amount_kwh, created_at, 'listing' as status
                FROM active_listings 
                WHERE created_at >= NOW() - INTERVAL '7 days'
            ) th
            ORDER BY created_at ASC
            LIMIT 200
            """
            
            cur.execute(query)
            records = cur.fetchall()
            
            if records:
                import pandas as pd
                return pd.DataFrame(records)
            return None
            
    except Exception as e:
        logger.error(f"Error getting LSTM data: {e}")
        return None
    finally:
        conn.close()


def calculate_demand_multiplier(hour: int, active_listings: int) -> float:
    """
    Rule-based demand multiplier:
    - Morning peak (7-9 AM): 1.5x
    - Evening peak (5-8 PM): 1.5x
    - Low supply (< 3 listings): 1.3x
    - High supply (> 20 listings): 0.9x
    - Normal: 1.0x
    """
    time_multiplier = 1.0
    if 7 <= hour <= 9 or 17 <= hour <= 20:
        time_multiplier = 1.5
    elif 22 <= hour or hour <= 5:
        time_multiplier = 0.8

    supply_multiplier = 1.0
    if active_listings < 3:
        supply_multiplier = 1.3
    elif active_listings > 20:
        supply_multiplier = 0.9

    return round(time_multiplier * supply_multiplier, 3)


def simple_moving_average(prices: list, window: int = 10) -> float:
    if not prices:
        return BASE_RATE
    recent = prices[:window]
    return sum(recent) / len(recent)


def predict_price_rule_based(hour: int, active_listings: int, historical_prices: list) -> dict:
    multiplier = calculate_demand_multiplier(hour, active_listings)
    avg_historical = simple_moving_average(historical_prices)
    base = avg_historical if avg_historical > 0 else BASE_RATE
    predicted = round(base * multiplier, 6)

    demand_level = "normal"
    if multiplier >= 1.4:
        demand_level = "high"
    elif multiplier <= 0.85:
        demand_level = "low"

    is_peak = (7 <= hour <= 9) or (17 <= hour <= 20)

    return {
        "predicted_price": predicted,
        "base_rate": base,
        "multiplier": multiplier,
        "demand_level": demand_level,
        "is_peak": is_peak,
        "confidence": 0.82,
        "hour": hour,
        "active_listings": active_listings,
    }


@app.get("/")
def root():
    return {"service": "AI Price Prediction", "status": "running", "version": "1.0.0"}


@app.get("/health")
def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


@app.get("/predict-price")
def predict_price(wallet: Optional[str] = None):
    """
    Returns the AI-predicted optimal price per kWh in MATIC.
    Uses LSTM neural network when available, falls back to rule-based forecasting.
    """
    now = datetime.now()
    hour = now.hour

    # Try LSTM prediction first
    if use_lstm:
        try:
            lstm_data = get_lstm_prediction_data()
            if lstm_data is not None and len(lstm_data) >= 24:
                predictions = lstm_model.predict(lstm_data, steps_ahead=1)
                if predictions and len(predictions) > 0:
                    predicted_price = predictions[0]
                    
                    # Get additional context
                    active_listings = get_active_listing_count()
                    
                    # Determine demand level based on prediction
                    historical_prices = get_historical_prices(50)
                    avg_price = sum([float(r["price_per_kwh_matic"]) for r in historical_prices if r["price_per_kwh_matic"]]) / len(historical_prices) if historical_prices else BASE_RATE
                    
                    demand_level = "normal"
                    if predicted_price > avg_price * 1.2:
                        demand_level = "high"
                    elif predicted_price < avg_price * 0.8:
                        demand_level = "low"
                    
                    is_peak = (7 <= hour <= 9) or (17 <= hour <= 20)
                    
                    result = {
                        "predicted_price": round(predicted_price, 6),
                        "base_rate": avg_price,
                        "multiplier": round(predicted_price / avg_price, 3) if avg_price > 0 else 1.0,
                        "demand_level": demand_level,
                        "is_peak": is_peak,
                        "confidence": 0.91,  # Higher confidence for LSTM
                        "hour": hour,
                        "active_listings": active_listings,
                        "model_type": "LSTM"
                    }
                    
                    # Store prediction
                    conn = get_db_connection()
                    if conn:
                        try:
                            with conn.cursor() as cur:
                                cur.execute(
                                    """
                                    INSERT INTO price_predictions (predicted_price, demand_level, time_of_day, peak_multiplier, confidence)
                                    VALUES (%s, %s, %s, %s, %s)
                                    """,
                                    (
                                        result["predicted_price"],
                                        result["demand_level"],
                                        f"{hour:02d}:00",
                                        result["multiplier"],
                                        result["confidence"],
                                    ),
                                )
                                conn.commit()
                        except Exception:
                            pass
                        finally:
                            conn.close()
                    
                    logger.info(f"LSTM prediction: {predicted_price:.6f} MATIC/kWh")
                    return result
        except Exception as e:
            logger.error(f"LSTM prediction failed: {e}, falling back to rule-based")
    
    # Fallback to rule-based prediction
    historical = get_historical_prices(100)
    prices = [float(r["price_per_kwh_matic"]) for r in historical if r["price_per_kwh_matic"]]
    active_listings = get_active_listing_count()

    result = predict_price_rule_based(hour, active_listings, prices)
    result["model_type"] = "rule_based"

    # Store prediction
    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO price_predictions (predicted_price, demand_level, time_of_day, peak_multiplier, confidence)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        result["predicted_price"],
                        result["demand_level"],
                        f"{hour:02d}:00",
                        result["multiplier"],
                        result["confidence"],
                    ),
                )
                conn.commit()
        except Exception:
            pass
        finally:
            conn.close()

    return result


@app.get("/demand-forecast")
def demand_forecast():
    """Returns 24-hour demand forecast with predicted prices."""
    forecast = []
    for h in range(24):
        multiplier = calculate_demand_multiplier(h, 10)
        predicted = round(BASE_RATE * multiplier, 6)
        is_peak = (7 <= h <= 9) or (17 <= h <= 20)
        forecast.append({
            "hour": h,
            "label": f"{h:02d}:00",
            "predicted_price": predicted,
            "multiplier": multiplier,
            "is_peak": is_peak,
            "demand_level": "high" if multiplier >= 1.4 else ("low" if multiplier <= 0.85 else "normal"),
        })
    return {"forecast": forecast, "base_rate": BASE_RATE}


@app.get("/market-analysis")
def market_analysis():
    """Returns current market analysis summary."""
    historical = get_historical_prices(50)
    prices = [float(r["price_per_kwh_matic"]) for r in historical if r["price_per_kwh_matic"]]
    active_listings = get_active_listing_count()

    avg_price = simple_moving_average(prices) if prices else BASE_RATE
    min_price = min(prices) if prices else BASE_RATE
    max_price = max(prices) if prices else BASE_RATE

    hour = datetime.now().hour
    multiplier = calculate_demand_multiplier(hour, active_listings)

    return {
        "average_price": round(avg_price, 6),
        "min_price": round(min_price, 6),
        "max_price": round(max_price, 6),
        "current_multiplier": multiplier,
        "active_listings": active_listings,
        "total_historical_trades": len(prices),
        "recommendation": "sell" if multiplier >= 1.3 else ("buy" if multiplier <= 0.9 else "hold"),
        "model_type": "LSTM" if use_lstm else "rule_based"
    }


@app.post("/train-model")
def train_model():
    """Train the LSTM model with historical data."""
    try:
        import subprocess
        import sys
        
        logger.info("Starting LSTM model training...")
        
        # Run training script
        result = subprocess.run([sys.executable, "train_model.py"], 
                              capture_output=True, text=True, timeout=300)
        
        if result.returncode == 0:
            # Reload the model after training
            global lstm_model, use_lstm
            lstm_model = EnergyPriceLSTM()
            model_loaded = lstm_model.load_model()
            use_lstm = model_loaded
            
            if use_lstm:
                logger.info("✅ LSTM model trained and loaded successfully")
                return {"success": True, "message": "Model trained successfully", "model_type": "LSTM"}
            else:
                return {"success": False, "message": "Model trained but failed to load"}
        else:
            logger.error(f"Training failed: {result.stderr}")
            return {"success": False, "message": "Training failed", "error": result.stderr}
            
    except subprocess.TimeoutExpired:
        return {"success": False, "message": "Training timed out (5 minutes)"}
    except Exception as e:
        logger.error(f"Training error: {e}")
        return {"success": False, "message": f"Training error: {str(e)}"}


@app.get("/model-info")
def model_info():
    """Get information about the current model."""
    if use_lstm:
        info = lstm_model.get_model_info()
        return {
            "model_type": "LSTM",
            "loaded": True,
            "info": info
        }
    else:
        return {
            "model_type": "rule_based",
            "loaded": True,
            "info": {
                "algorithm": "Rule-based demand forecasting with moving average",
                "features": ["hour_of_day", "active_listings_count", "historical_prices"],
                "confidence": 0.82
            }
        }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("AI_PORT", 8000)))
