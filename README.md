# ⚡ EnergyChain — AI-Powered Blockchain P2P Energy Trading Platform

A full-stack, production-ready decentralized web application for peer-to-peer renewable energy trading using blockchain smart contracts, IoT smart meter integration, real-time dashboards, and AI-powered price prediction.

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    FRONTEND (React + Vite)               │
│  Login → Marketplace → Sell → Dashboard → History       │
└──────────────────────┬──────────────────────────────────┘
                       │ HTTP + WebSocket
┌──────────────────────▼──────────────────────────────────┐
│              BACKEND API (Node.js + Express)             │
│  Auth │ Listings │ History │ Dashboard │ Users           │
│  WebSocket Server │ Blockchain Event Listener            │
│  MQTT IoT Subscriber                                     │
└──────┬──────────────────────────┬───────────────────────┘
       │                          │
┌──────▼──────┐         ┌─────────▼────────┐
│  PostgreSQL  │         │  Polygon Amoy    │
│  (Port 5432) │         │  Smart Contract  │
└─────────────┘         └──────────────────┘
       │
┌──────▼──────────────────────────────────────────────────┐
│  AI Engine (Python FastAPI) │ IoT Simulator (MQTT)       │
└─────────────────────────────────────────────────────────┘
```

---

## 📦 Project Structure

```
energy-trading-platform/
├── frontend/               # React + Vite + TailwindCSS
│   ├── src/
│   │   ├── pages/          # MarketplacePage, SellEnergyPage, DashboardPage, HistoryPage, LoginPage
│   │   ├── components/     # Navbar, TickerBar, BuyModal, ToastContainer
│   │   ├── hooks/          # useWallet, useWebSocket
│   │   ├── store/          # Zustand global state
│   │   └── config/         # API config, contract ABI
│   └── package.json
├── backend/                # Node.js + Express API
│   ├── src/
│   │   ├── routes/         # auth, listings, history, dashboard, users
│   │   ├── services/       # blockchainListener, websocket, mqttSubscriber
│   │   ├── middleware/     # auth (JWT + signature verification)
│   │   ├── config/         # database, contract ABI
│   │   └── utils/          # logger (Winston)
│   ├── tests/              # Jest API tests
│   └── package.json
├── contracts/              # Solidity + Hardhat
│   ├── EnergyMarketplace.sol
│   ├── scripts/deploy.js
│   ├── test/EnergyMarketplace.test.js
│   └── hardhat.config.js
├── ai-engine/              # Python FastAPI price prediction
│   ├── main.py
│   └── requirements.txt
├── iot/                    # MQTT IoT smart meter simulator
│   ├── simulator.js
│   └── package.json
├── database/
│   ├── schema.sql          # Full PostgreSQL schema
│   └── init.sql            # Seed data for development
└── package.json            # Root scripts
```

---

## 🚀 Quick Start

### Prerequisites

| Tool | Version | Download |
|------|---------|----------|
| Node.js | ≥ 18.x | https://nodejs.org |
| PostgreSQL | ≥ 14.x | https://postgresql.org |
| Python | ≥ 3.10 | https://python.org |
| MetaMask | Latest | https://metamask.io |

---

### Step 1 — PostgreSQL Database Setup

```bash
# Connect to PostgreSQL (password: your_local_db_password)
psql -U postgres

# Create the database
CREATE DATABASE energy_trading;
\q

# Run the schema
psql -U postgres -d energy_trading -f database/schema.sql

# (Optional) Seed demo data
psql -U postgres -d energy_trading -f database/init.sql
```

---

### Step 2 — Backend Setup

```bash
cd backend
npm install
# .env is pre-configured with DB password: your_local_db_password
npm run dev
# Server starts on http://localhost:3001
```

---

### Step 3 — Frontend Setup

```bash
cd frontend
npm install
npm run dev
# App starts on http://localhost:5173
```

---

### Step 4 — Smart Contract (Optional — for full blockchain mode)

```bash
cd contracts
npm install

# Option A: Local Hardhat node
npm run node
# In a new terminal:
npm run deploy:local

# Option B: Deploy to Polygon Amoy testnet
# 1. Copy .env.example to .env and fill in your PRIVATE_KEY
cp .env.example .env
# 2. Get test MATIC from https://faucet.polygon.technology/
npm run deploy:amoy
```

After deployment, the ABI and contract address are automatically copied to:
- `backend/src/config/contract.json`
- `frontend/src/config/contract.json`

---

### Step 5 — AI Price Prediction Service (Optional)

```bash
cd ai-engine
pip install -r requirements.txt
python main.py
# Service starts on http://localhost:8000
```

---

### Step 6 — IoT Simulator (Optional)

```bash
cd iot
npm install
# Edit .env: set SIMULATOR_WALLETS=0xYourWalletAddress
npm start
# Publishes simulated meter readings every 3 seconds via MQTT
```

---

## 🔑 MetaMask Configuration

Add **Polygon Amoy Testnet** to MetaMask:

| Field | Value |
|-------|-------|
| Network Name | Polygon Amoy Testnet |
| RPC URL | https://rpc-amoy.polygon.technology/ |
| Chain ID | 80002 |
| Currency Symbol | MATIC |
| Block Explorer | https://amoy.polygonscan.com |

Get free test MATIC: https://faucet.polygon.technology/

---

## 🌐 API Documentation

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/auth/nonce/:wallet` | Get signing nonce for wallet |
| POST | `/auth/login` | Wallet signature login → JWT |
| POST | `/auth/verify` | Verify JWT token |

### Listings

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/listings` | No | Get all active listings |
| GET | `/listings/price-suggestion` | No | AI-powered price suggestion |
| GET | `/listings/my` | JWT | Get my listings |
| POST | `/listings` | JWT | Sync new listing from blockchain |
| DELETE | `/listings/:id` | JWT | Cancel a listing |

### History & Dashboard

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/history/:wallet` | JWT | Get trade history |
| GET | `/dashboard` | JWT | Get full dashboard data |
| GET | `/users/:wallet` | No | Get user profile |
| PUT | `/users/profile` | JWT | Update username |

### AI Engine

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/predict-price` | Current price prediction |
| GET | `/demand-forecast` | 24-hour demand forecast |
| GET | `/market-analysis` | Market analysis summary |

---

## ⛓️ Smart Contract

**EnergyMarketplace.sol** — Deployed on Polygon Amoy

### Functions

| Function | Description |
|----------|-------------|
| `listEnergy(amount, price)` | Create energy listing on-chain |
| `buyEnergy(id)` payable | Buy energy — MATIC sent directly to seller |
| `cancelListing(id)` | Cancel active listing |
| `getListing(id)` | Get listing details |
| `calculateTotalPrice(id)` | Calculate total cost |

### Events

| Event | Trigger |
|-------|---------|
| `EnergyListed` | New listing created |
| `EnergyBought` | Trade executed |
| `ListingCancelled` | Listing cancelled |

---

## 🔐 Security Features

- **JWT Authentication** — 24h expiry, rotated nonces
- **Wallet Signature Verification** — EIP-191 message signing
- **Replay Attack Prevention** — Nonce rotation after each login
- **Rate Limiting** — 100 req/15min global, 10 trades/min per IP
- **Helmet.js** — Hardened HTTP security headers
- **CORS** — Restricted to frontend origin only
- **Input Validation** — express-validator on all routes
- **SQL Injection Protection** — Parameterized queries via pg
- **Reentrancy Guard** — OpenZeppelin ReentrancyGuard on contract

---

## 🤖 AI Pricing Engine

The Python FastAPI service calculates dynamic prices:

- **Peak Hours** (7–9 AM, 5–8 PM): 1.5× multiplier
- **Off-Peak** (10 PM–5 AM): 0.8× multiplier
- **Low Supply** (< 3 listings): 1.3× multiplier
- **High Supply** (> 20 listings): 0.9× multiplier
- **Historical Average**: Moving average of last 100 trades

---

## 📡 IoT Integration

MQTT topic format: `meter/{wallet_address}/reading`

Message payload:
```json
{
  "wallet": "0x...",
  "solar_generation": 3.5,
  "home_consumption": 1.8,
  "available_surplus": 1.7,
  "battery_percentage": 75.0,
  "grid_export_rate": 1.0,
  "timestamp": "2025-01-01T12:00:00.000Z"
}
```

---

## 🧪 Running Tests

```bash
# Smart contract tests
cd contracts && npm test

# Backend API tests
cd backend && npm test
```

---

## 🔧 Environment Variables

### Backend (`backend/.env`)
```env
PORT=3001
DB_HOST=localhost
DB_PORT=5432
DB_NAME=energy_trading
DB_USER=postgres
DB_PASSWORD=your_local_db_password
JWT_SECRET=your_secret_here
POLYGON_AMOY_RPC_URL=https://rpc-amoy.polygon.technology/
```

### Frontend (`frontend/.env`)
```env
VITE_API_URL=http://localhost:3001
VITE_WS_URL=ws://localhost:3001
```

---

## 🎨 UI Features

| Feature | Description |
|---------|-------------|
| Live Ticker Bar | Scrolling real-time market data |
| Wallet Connect | MetaMask integration with Polygon Amoy auto-switch |
| Marketplace | Grid of listing cards with sort + search |
| Buy Modal | Confirmation dialog with MetaMask transaction |
| Sell Panel | Auto-priced form with peak hour detection |
| Active Listings | Cancel button calls smart contract |
| Dashboard | Live smart meter gauges updating every 3s |
| History Table | Full ledger with Polygonscan explorer links |
| Toast Notifications | Success/error/warning toasts |
| Responsive Design | Mobile-first TailwindCSS layout |

---

## 📊 Success Criteria Checklist

- [x] User can connect MetaMask wallet
- [x] Wallet auto-switches to Polygon Amoy
- [x] JWT authentication via wallet signature
- [x] Seller can list energy (on-chain + DB sync)
- [x] Buyer can purchase energy (MATIC → seller instantly)
- [x] Blockchain events sync to PostgreSQL
- [x] UI updates live via WebSocket
- [x] Transaction history recorded with explorer links
- [x] AI price prediction based on demand/time
- [x] IoT meter data via MQTT
- [x] Cancel listing calls smart contract
- [x] Rate limiting and security headers
- [x] Responsive mobile layout

---

## 📝 License

MIT — Built for educational and demonstration purposes on Polygon Amoy Testnet.
