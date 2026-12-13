import numpy as np
import pandas as pd
import tensorflow as tf
from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import LSTM, Dense, Dropout, BatchNormalization
from tensorflow.keras.optimizers import Adam
from tensorflow.keras.callbacks import EarlyStopping, ReduceLROnPlateau
from sklearn.preprocessing import MinMaxScaler
from sklearn.model_selection import train_test_split
import joblib
import os
from datetime import datetime, timedelta
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class EnergyPriceLSTM:
    def __init__(self, sequence_length=24, model_path="models/lstm_model.h5"):
        self.sequence_length = sequence_length  # Use last 24 hours of data
        self.model_path = model_path
        self.scaler = MinMaxScaler()
        self.price_scaler = MinMaxScaler()
        self.model = None
        self.feature_columns = [
            'price_per_kwh_matic',
            'amount_kwh',
            'hour_of_day',
            'day_of_week',
            'is_weekend',
            'is_peak_hour',
            'active_listings_count',
            'demand_level_encoded'
        ]
        
    def prepare_data(self, df):
        """Prepare data for LSTM training"""
        logger.info(f"Preparing data with {len(df)} records")
        
        # Convert timestamps
        df['created_at'] = pd.to_datetime(df['created_at'])
        df = df.sort_values('created_at')
        
        # Extract time features
        df['hour_of_day'] = df['created_at'].dt.hour
        df['day_of_week'] = df['created_at'].dt.dayofweek
        df['is_weekend'] = (df['created_at'].dt.dayofweek >= 5).astype(int)
        df['is_peak_hour'] = ((df['hour_of_day'] >= 7) & (df['hour_of_day'] <= 9) | 
                             (df['hour_of_day'] >= 17) & (df['hour_of_day'] <= 20)).astype(int)
        
        # Encode demand level
        demand_map = {'low': 0, 'normal': 1, 'high': 2}
        df['demand_level_encoded'] = df['demand_level'].map(demand_map).fillna(1)
        
        # Fill missing values
        df['active_listings_count'] = df['active_listings_count'].fillna(df['active_listings_count'].median())
        df['amount_kwh'] = df['amount_kwh'].fillna(df['amount_kwh'].median())
        
        # Select features
        features = df[self.feature_columns].copy()
        
        # Handle missing values in features
        features = features.fillna(method='ffill').fillna(method='bfill')
        
        logger.info(f"Features prepared: {list(features.columns)}")
        return features
    
    def create_sequences(self, data):
        """Create sequences for LSTM training"""
        X, y = [], []
        
        # Scale features
        scaled_features = self.scaler.fit_transform(data)
        
        # Scale price separately for inverse transform
        price_data = data[['price_per_kwh_matic']].values
        scaled_prices = self.price_scaler.fit_transform(price_data)
        
        for i in range(self.sequence_length, len(scaled_features)):
            # Input sequence: all features for past sequence_length hours
            X.append(scaled_features[i-self.sequence_length:i])
            
            # Target: next hour price
            y.append(scaled_prices[i])
        
        return np.array(X), np.array(y)
    
    def build_model(self, input_shape):
        """Build LSTM model architecture"""
        model = Sequential([
            LSTM(128, return_sequences=True, input_shape=input_shape, dropout=0.2),
            BatchNormalization(),
            LSTM(64, return_sequences=True, dropout=0.2),
            BatchNormalization(),
            LSTM(32, dropout=0.2),
            BatchNormalization(),
            Dense(16, activation='relu'),
            Dropout(0.1),
            Dense(8, activation='relu'),
            Dense(1, activation='linear')  # Predict price
        ])
        
        optimizer = Adam(learning_rate=0.001)
        model.compile(
            optimizer=optimizer,
            loss='mse',
            metrics=['mae', 'mape']
        )
        
        return model
    
    def train(self, df, epochs=100, batch_size=32):
        """Train the LSTM model"""
        logger.info("Starting LSTM model training...")
        
        # Prepare data
        features = self.prepare_data(df)
        
        if len(features) < self.sequence_length + 1:
            logger.error(f"Not enough data. Need at least {self.sequence_length + 1} records, got {len(features)}")
            return False
        
        # Create sequences
        X, y = self.create_sequences(features)
        
        if len(X) == 0:
            logger.error("No sequences created. Check your data.")
            return False
        
        logger.info(f"Created {len(X)} sequences")
        
        # Split data
        X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)
        
        # Build model
        self.model = self.build_model((X_train.shape[1], X_train.shape[2]))
        
        # Callbacks
        early_stopping = EarlyStopping(
            monitor='val_loss',
            patience=20,
            restore_best_weights=True,
            verbose=1
        )
        
        reduce_lr = ReduceLROnPlateau(
            monitor='val_loss',
            factor=0.5,
            patience=10,
            min_lr=1e-7,
            verbose=1
        )
        
        # Train model
        logger.info("Training LSTM model...")
        history = self.model.fit(
            X_train, y_train,
            validation_data=(X_val, y_val),
            epochs=epochs,
            batch_size=batch_size,
            callbacks=[early_stopping, reduce_lr],
            verbose=1
        )
        
        # Save model and scalers
        self.save_model()
        
        # Evaluate
        train_loss, train_mae, train_mape = self.model.evaluate(X_train, y_train, verbose=0)
        val_loss, val_mae, val_mape = self.model.evaluate(X_val, y_val, verbose=0)
        
        logger.info(f"Training - Loss: {train_loss:.6f}, MAE: {train_mae:.6f}, MAPE: {train_mape:.2f}%")
        logger.info(f"Validation - Loss: {val_loss:.6f}, MAE: {val_mae:.6f}, MAPE: {val_mape:.2f}%")
        
        return True
    
    def predict(self, current_data, steps_ahead=1):
        """Predict future prices"""
        if self.model is None:
            logger.error("Model not trained or loaded")
            return None
        
        # Prepare current data
        features = self.prepare_data(current_data)
        
        if len(features) < self.sequence_length:
            logger.error(f"Need at least {self.sequence_length} data points for prediction")
            return None
        
        # Get the last sequence_length records
        last_sequence = features.tail(self.sequence_length)
        scaled_sequence = self.scaler.transform(last_sequence)
        
        # Reshape for LSTM
        X_pred = scaled_sequence.reshape(1, self.sequence_length, len(self.feature_columns))
        
        # Predict
        predictions = []
        current_sequence = scaled_sequence.copy()
        
        for _ in range(steps_ahead):
            pred_scaled = self.model.predict(current_sequence.reshape(1, self.sequence_length, len(self.feature_columns)), verbose=0)
            pred_price = self.price_scaler.inverse_transform(pred_scaled)[0][0]
            predictions.append(pred_price)
            
            # Update sequence for next prediction (simplified approach)
            # In practice, you'd update with actual features, not just price
            new_row = current_sequence[-1].copy()
            new_row[0] = pred_scaled[0][0]  # Update price feature
            current_sequence = np.vstack([current_sequence[1:], new_row])
        
        return predictions
    
    def save_model(self):
        """Save model and scalers"""
        os.makedirs(os.path.dirname(self.model_path), exist_ok=True)
        
        # Save Keras model
        self.model.save(self.model_path)
        
        # Save scalers
        joblib.dump(self.scaler, self.model_path.replace('.h5', '_scaler.pkl'))
        joblib.dump(self.price_scaler, self.model_path.replace('.h5', '_price_scaler.pkl'))
        
        logger.info(f"Model saved to {self.model_path}")
    
    def load_model(self):
        """Load trained model and scalers"""
        try:
            # Load Keras model
            self.model = tf.keras.models.load_model(self.model_path)
            
            # Load scalers
            self.scaler = joblib.load(self.model_path.replace('.h5', '_scaler.pkl'))
            self.price_scaler = joblib.load(self.model_path.replace('.h5', '_price_scaler.pkl'))
            
            logger.info(f"Model loaded from {self.model_path}")
            return True
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            return False
    
    def get_model_info(self):
        """Get model information"""
        if self.model is None:
            return None
        
        return {
            "model_type": "LSTM",
            "sequence_length": self.sequence_length,
            "features": self.feature_columns,
            "total_params": self.model.count_params(),
            "model_path": self.model_path
        }
