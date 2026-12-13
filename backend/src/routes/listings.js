const express = require("express");
const { body, query, param, validationResult } = require("express-validator");
const db = require("../config/database");
const { verifyToken } = require("../middleware/auth");
const logger = require("../utils/logger");
const { broadcastToAll } = require("../services/websocket");
const axios = require("axios");

const router = express.Router();

// GET /listings - Get listings (supports ?seller=address&status=active)
router.get("/", async (req, res) => {
  try {
    const { sort = "price_asc", limit = 50, offset = 0, seller, status = "active" } = req.query;

    const sortMap = {
      price_asc: "price_per_kwh_matic ASC",
      price_desc: "price_per_kwh_matic DESC",
      amount_desc: "amount_kwh DESC",
      amount_asc: "amount_kwh ASC",
      newest: "al.created_at DESC",
    };

    const orderBy = sortMap[sort] || "price_per_kwh_matic ASC";

    const params = [];
    const conditions = [];

    if (status) {
      params.push(status);
      conditions.push(`al.status = $${params.length}`);
    }

    if (seller) {
      params.push(seller.toLowerCase());
      conditions.push(`al.seller_address = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    params.push(parseInt(limit));
    params.push(parseInt(offset));

    const result = await db.query(
      `SELECT al.*, u.username as seller_name
       FROM active_listings al
       LEFT JOIN users u ON al.seller_address = u.wallet_address
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const countParams = seller ? [status, seller.toLowerCase()] : [status];
    const countWhere = seller
      ? "WHERE status = $1 AND seller_address = $2"
      : "WHERE status = $1";

    const countResult = await db.query(
      `SELECT COUNT(*) FROM active_listings ${countWhere}`,
      countParams
    );

    res.json({
      listings: result.rows,
      total: parseInt(countResult.rows[0].count),
      limit: parseInt(limit),
      offset: parseInt(offset),
    });
  } catch (err) {
    logger.error("Get listings error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /listings/price-suggestion - Dynamic price suggestion
router.get("/price-suggestion", async (req, res) => {
  try {
    const hour = new Date().getHours();
    const isPeak = (hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 20);
    const baseRate = parseFloat(process.env.BASE_ENERGY_RATE || "0.001");
    const multiplier = isPeak ? 1.5 : 1.0;
    const suggestedPrice = baseRate * multiplier;

    // Try to get AI prediction
    let aiPrice = null;
    try {
      const aiResponse = await axios.get(
        `${process.env.AI_SERVICE_URL || "http://localhost:8000"}/predict-price`,
        { timeout: 2000 }
      );
      aiPrice = aiResponse.data.predicted_price;
    } catch (e) {
      // AI service unavailable, use rule-based
    }

    res.json({
      suggestedPrice: aiPrice || suggestedPrice,
      baseRate,
      multiplier,
      isPeak,
      hour,
      demandLevel: isPeak ? "high" : "normal",
    });
  } catch (err) {
    logger.error("Price suggestion error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /listings/my - Get user's own listings
router.get("/my", verifyToken, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM active_listings WHERE seller_address = $1 ORDER BY created_at DESC`,
      [req.user.walletAddress]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    logger.error("Get my listings error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /listings - Create a new listing (synced from blockchain event)
router.post(
  "/",
  verifyToken,
  [
    body("blockchainId").isInt({ min: 0 }).withMessage("Invalid blockchain ID"),
    body("amountKwh").isFloat({ min: 0.001 }).withMessage("Amount must be > 0"),
    body("pricePerKwhMatic").isFloat({ min: 0 }).withMessage("Price must be > 0"),
    body("txHash").notEmpty().withMessage("Transaction hash required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { blockchainId, amountKwh, pricePerKwhMatic, txHash } = req.body;
      const sellerAddress = req.user.walletAddress;

      // Ensure user exists
      await db.query(
        `INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING`,
        [sellerAddress]
      );

      const result = await db.query(
        `INSERT INTO active_listings (blockchain_id, seller_address, amount_kwh, price_per_kwh_matic, tx_hash)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (blockchain_id) DO NOTHING
         RETURNING *`,
        [blockchainId, sellerAddress, amountKwh, pricePerKwhMatic, txHash]
      );

      if (result.rows.length > 0) {
        broadcastToAll({ type: "NEW_LISTING", data: result.rows[0] });
      }

      res.status(201).json({ listing: result.rows[0] || null });
    } catch (err) {
      logger.error("Create listing error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// DELETE /listings/:id - Cancel a listing
router.delete(
  "/:id",
  verifyToken,
  [param("id").isInt({ min: 0 }).withMessage("Invalid listing ID")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { id } = req.params;
      const result = await db.query(
        `UPDATE active_listings SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
         WHERE blockchain_id = $1 AND seller_address = $2 AND status = 'active'
         RETURNING *`,
        [id, req.user.walletAddress]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Listing not found or not authorized" });
      }

      broadcastToAll({ type: "LISTING_CANCELLED", data: { id } });
      res.json({ success: true, listing: result.rows[0] });
    } catch (err) {
      logger.error("Cancel listing error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// POST /listings/cleanup - Remove listings older than 10 minutes
router.post("/cleanup", async (req, res) => {
  try {
    const result = await db.query(
      "UPDATE active_listings SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE status = 'active' AND created_at < NOW() - INTERVAL '10 minutes'"
    );
    
    logger.info(`🧹 Cleaned up ${result.rowCount} expired listings`);
    res.json({ message: `Cleaned up ${result.rowCount} expired listings` });
  } catch (err) {
    logger.error("Cleanup error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
