const express = require("express");
const { body, query, validationResult } = require("express-validator");
const db = require("../config/database");
const { verifyToken } = require("../middleware/auth");
const logger = require("../utils/logger");
const { broadcastToAll } = require("../services/websocket");

const router = express.Router();

// POST /auction/bid - Place a bid (buy order)
router.post(
  "/bid",
  verifyToken,
  [
    body("amountKwh").isFloat({ min: 0.001, max: 10000 }).withMessage("Amount must be between 0.001 and 10000 kWh"),
    body("maxPricePerKwhMatic").isFloat({ min: 0.000001, max: 1 }).withMessage("Price must be between 0.000001 and 1 MATIC/kWh"),
    body("expiresInMinutes").isInt({ min: 5, max: 1440 }).withMessage("Expiration must be between 5 minutes and 24 hours"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { amountKwh, maxPricePerKwhMatic, expiresInMinutes } = req.body;
      const buyerAddress = req.user.walletAddress;

      // Calculate expiration time
      const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

      // Insert the bid
      const result = await db.query(
        `INSERT INTO bids (buyer_address, amount_kwh, max_price_per_kwh_matic, expires_at)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [buyerAddress, amountKwh, maxPricePerKwhMatic, expiresAt]
      );

      const bid = result.rows[0];

      // Try to match immediately
      await tryMatchOrders();

      // Broadcast new bid
      broadcastToAll({
        type: "NEW_BID",
        data: {
          id: bid.id,
          buyerAddress: bid.buyer_address,
          amountKwh: bid.amount_kwh,
          maxPrice: bid.max_price_per_kwh_matic,
          expiresAt: bid.expires_at
        }
      });

      logger.info(`🔨 New bid placed: ${amountKwh} kWh at max ${maxPricePerKwhMatic} MATIC/kWh by ${buyerAddress}`);

      res.status(201).json({ bid });
    } catch (err) {
      logger.error("Place bid error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// POST /auction/ask - Place an ask (sell order)
router.post(
  "/ask",
  verifyToken,
  [
    body("amountKwh").isFloat({ min: 0.001, max: 10000 }).withMessage("Amount must be between 0.001 and 10000 kWh"),
    body("minPricePerKwhMatic").isFloat({ min: 0.000001, max: 1 }).withMessage("Price must be between 0.000001 and 1 MATIC/kWh"),
    body("expiresInMinutes").isInt({ min: 5, max: 1440 }).withMessage("Expiration must be between 5 minutes and 24 hours"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { amountKwh, minPricePerKwhMatic, expiresInMinutes } = req.body;
      const sellerAddress = req.user.walletAddress;

      // Calculate expiration time
      const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

      // Insert the ask
      const result = await db.query(
        `INSERT INTO asks (seller_address, amount_kwh, min_price_per_kwh_matic, expires_at)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [sellerAddress, amountKwh, minPricePerKwhMatic, expiresAt]
      );

      const ask = result.rows[0];

      // Try to match immediately
      await tryMatchOrders();

      // Broadcast new ask
      broadcastToAll({
        type: "NEW_ASK",
        data: {
          id: ask.id,
          sellerAddress: ask.seller_address,
          amountKwh: ask.amount_kwh,
          minPrice: ask.min_price_per_kwh_matic,
          expiresAt: ask.expires_at
        }
      });

      logger.info(`📢 New ask placed: ${amountKwh} kWh at min ${minPricePerKwhMatic} MATIC/kWh by ${sellerAddress}`);

      res.status(201).json({ ask });
    } catch (err) {
      logger.error("Place ask error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// GET /auction/bids - Get active bids
router.get("/bids", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT b.*, u.username as buyer_name
       FROM bids b
       LEFT JOIN users u ON b.buyer_address = u.wallet_address
       WHERE b.status = 'active' AND b.expires_at > CURRENT_TIMESTAMP
       ORDER BY b.max_price_per_kwh_matic DESC, b.created_at ASC`
    );

    res.json({ bids: result.rows });
  } catch (err) {
    logger.error("Get bids error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /auction/asks - Get active asks
router.get("/asks", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT a.*, u.username as seller_name
       FROM asks a
       LEFT JOIN users u ON a.seller_address = u.wallet_address
       WHERE a.status = 'active' AND a.expires_at > CURRENT_TIMESTAMP
       ORDER BY a.min_price_per_kwh_matic ASC, a.created_at ASC`
    );

    res.json({ asks: result.rows });
  } catch (err) {
    logger.error("Get asks error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /auction/matches - Get recent matches
router.get("/matches", async (req, res) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    
    const result = await db.query(
      `SELECT am.*, 
              ub.username as buyer_name,
              us.username as seller_name
       FROM auction_matches am
       LEFT JOIN users ub ON am.buyer_address = ub.wallet_address
       LEFT JOIN users us ON am.seller_address = us.wallet_address
       ORDER BY am.created_at DESC
       LIMIT $1 OFFSET $2`,
      [parseInt(limit), parseInt(offset)]
    );

    res.json({ matches: result.rows });
  } catch (err) {
    logger.error("Get matches error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /auction/my-bids - Get user's bids
router.get("/my-bids", verifyToken, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM bids 
       WHERE buyer_address = $1 
       ORDER BY created_at DESC`,
      [req.user.walletAddress]
    );

    res.json({ bids: result.rows });
  } catch (err) {
    logger.error("Get my bids error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /auction/my-asks - Get user's asks
router.get("/my-asks", verifyToken, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM asks 
       WHERE seller_address = $1 
       ORDER BY created_at DESC`,
      [req.user.walletAddress]
    );

    res.json({ asks: result.rows });
  } catch (err) {
    logger.error("Get my asks error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// DELETE /auction/bid/:id - Cancel a bid
router.delete("/bid/:id", verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      `UPDATE bids 
       SET status = 'cancelled' 
       WHERE id = $1 AND buyer_address = $2 AND status = 'active'
       RETURNING *`,
      [id, req.user.walletAddress]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Bid not found or not authorized" });
    }

    broadcastToAll({
      type: "BID_CANCELLED",
      data: { id: parseInt(id) }
    });

    logger.info(`❌ Bid ${id} cancelled by ${req.user.walletAddress}`);

    res.json({ success: true, bid: result.rows[0] });
  } catch (err) {
    logger.error("Cancel bid error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// DELETE /auction/ask/:id - Cancel an ask
router.delete("/ask/:id", verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      `UPDATE asks 
       SET status = 'cancelled' 
       WHERE id = $1 AND seller_address = $2 AND status = 'active'
       RETURNING *`,
      [id, req.user.walletAddress]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Ask not found or not authorized" });
    }

    broadcastToAll({
      type: "ASK_CANCELLED",
      data: { id: parseInt(id) }
    });

    logger.info(`❌ Ask ${id} cancelled by ${req.user.walletAddress}`);

    res.json({ success: true, ask: result.rows[0] });
  } catch (err) {
    logger.error("Cancel ask error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /auction/match - Manually trigger matching (for testing/admin)
router.post("/match", verifyToken, async (req, res) => {
  try {
    const matches = await tryMatchOrders();
    res.json({ matches, message: `Created ${matches.length} matches` });
  } catch (err) {
    logger.error("Manual match error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Core matching algorithm
async function tryMatchOrders() {
  const matches = [];
  
  try {
    // Keep matching while we have compatible orders
    while (true) {
      const result = await db.query('SELECT * FROM match_auction_orders()');
      
      if (result.rows.length === 0) {
        break; // No more matches possible
      }
      
      const match = result.rows[0];
      matches.push(match);
      
      // Get full match details for broadcasting
      const matchDetails = await db.query(
        `SELECT am.*, ub.username as buyer_name, us.username as seller_name
         FROM auction_matches am
         LEFT JOIN users ub ON am.buyer_address = ub.wallet_address
         LEFT JOIN users us ON am.seller_address = us.wallet_address
         WHERE am.id = $1`,
        [match.match_id]
      );
      
      if (matchDetails.rows.length > 0) {
        const details = matchDetails.rows[0];
        
        // Broadcast the match
        broadcastToAll({
          type: "AUCTION_MATCH",
          data: {
            id: details.id,
            bidId: details.bid_id,
            askId: details.ask_id,
            buyerAddress: details.buyer_address,
            sellerAddress: details.seller_address,
            amountKwh: details.amount_kwh,
            pricePerKwh: details.match_price_per_kwh_matic,
            totalPrice: details.total_price_matic,
            buyerName: details.buyer_name,
            sellerName: details.seller_name,
            createdAt: details.created_at
          }
        });
        
        logger.info(`🤝 Auction match: ${details.amount_kwh} kWh at ${details.match_price_per_kwh_matic} MATIC/kWh between ${details.buyer_address} and ${details.seller_address}`);
      }
    }
    
    return matches;
  } catch (err) {
    logger.error("Match orders error:", err);
    return [];
  }
}

// Auto-match every 30 seconds
setInterval(async () => {
  try {
    await tryMatchOrders();
  } catch (err) {
    logger.error("Auto-match error:", err);
  }
}, 30000);

module.exports = { router, tryMatchOrders };
