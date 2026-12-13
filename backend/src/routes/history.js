const express = require("express");
const { param, validationResult } = require("express-validator");
const db = require("../config/database");
const { verifyToken } = require("../middleware/auth");
const logger = require("../utils/logger");

const router = express.Router();

// GET /history - Get trade history for the authenticated wallet (via JWT)
router.get("/", verifyToken, async (req, res) => {
  try {
    const wallet = req.user.walletAddress.toLowerCase();
    const { limit = 50, offset = 0 } = req.query;

    const result = await db.query(
      `SELECT th.*,
        CASE WHEN th.buyer_address = $1 THEN 'bought' ELSE 'sold' END as trade_type,
        ub.username as buyer_name,
        us.username as seller_name
       FROM trade_history th
       LEFT JOIN users ub ON th.buyer_address = ub.wallet_address
       LEFT JOIN users us ON th.seller_address = us.wallet_address
       WHERE th.buyer_address = $1 OR th.seller_address = $1
       ORDER BY th.created_at DESC
       LIMIT $2 OFFSET $3`,
      [wallet, parseInt(limit), parseInt(offset)]
    );

    const countResult = await db.query(
      `SELECT COUNT(*) FROM trade_history WHERE buyer_address = $1 OR seller_address = $1`,
      [wallet]
    );

    res.json({
      history: result.rows,
      total: parseInt(countResult.rows[0].count),
    });
  } catch (err) {
    logger.error("Get history error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /history/:wallet - Get trade history for a specific wallet (kept for compatibility)
router.get("/:wallet", verifyToken, async (req, res) => {
  try {
    const { wallet } = req.params;
    const { limit = 50, offset = 0 } = req.query;

    if (req.user.walletAddress !== wallet.toLowerCase()) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const result = await db.query(
      `SELECT th.*,
        CASE WHEN th.buyer_address = $1 THEN 'bought' ELSE 'sold' END as trade_type,
        ub.username as buyer_name,
        us.username as seller_name
       FROM trade_history th
       LEFT JOIN users ub ON th.buyer_address = ub.wallet_address
       LEFT JOIN users us ON th.seller_address = us.wallet_address
       WHERE th.buyer_address = $1 OR th.seller_address = $1
       ORDER BY th.created_at DESC
       LIMIT $2 OFFSET $3`,
      [wallet.toLowerCase(), parseInt(limit), parseInt(offset)]
    );

    const countResult = await db.query(
      `SELECT COUNT(*) FROM trade_history WHERE buyer_address = $1 OR seller_address = $1`,
      [wallet.toLowerCase()]
    );

    res.json({
      history: result.rows,
      total: parseInt(countResult.rows[0].count),
    });
  } catch (err) {
    logger.error("Get history error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
