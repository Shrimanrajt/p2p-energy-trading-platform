const express = require("express");
const db = require("../config/database");
const { verifyToken } = require("../middleware/auth");
const logger = require("../utils/logger");

const router = express.Router();

// GET /dashboard - Get dashboard data for authenticated user
router.get("/", verifyToken, async (req, res) => {
  try {
    const wallet = req.user.walletAddress;

    const [userResult, listingsResult, historyResult, meterResult, marketResult] =
      await Promise.all([
        db.query(
          `SELECT wallet_address, username, total_energy_sold, total_energy_bought,
            total_earned_matic, total_spent_matic, carbon_saved, rec_issued
           FROM users WHERE wallet_address = $1`,
          [wallet]
        ),
        db.query(
          `SELECT COUNT(*) as active_count, COALESCE(SUM(amount_kwh), 0) as total_kwh
           FROM active_listings WHERE seller_address = $1 AND status = 'active'`,
          [wallet]
        ),
        db.query(
          `SELECT COUNT(*) as total_trades,
            COALESCE(SUM(CASE WHEN buyer_address = $1 THEN total_paid_matic ELSE 0 END), 0) as total_spent,
            COALESCE(SUM(CASE WHEN seller_address = $1 THEN total_paid_matic ELSE 0 END), 0) as total_earned
           FROM trade_history WHERE buyer_address = $1 OR seller_address = $1`,
          [wallet]
        ),
        db.query(
          `SELECT solar_generation, home_consumption, available_surplus, battery_percentage, grid_export_rate, timestamp
           FROM meter_readings WHERE wallet_address = $1 ORDER BY timestamp DESC LIMIT 1`,
          [wallet]
        ),
        db.query(
          `SELECT COUNT(*) as active_listings,
            COALESCE(AVG(price_per_kwh_matic), 0) as avg_price,
            COALESCE(SUM(amount_kwh), 0) as total_available_kwh
           FROM active_listings WHERE status = 'active'`
        ),
      ]);

    const user = userResult.rows[0];
    const listings = listingsResult.rows[0];
    const history = historyResult.rows[0];
    const meter = meterResult.rows[0] || {
      solar_generation: 0,
      home_consumption: 0,
      available_surplus: 0,
      battery_percentage: 0,
      grid_export_rate: 0,
    };
    const market = marketResult.rows[0];

    const hour = new Date().getHours();
    const isPeak = (hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 20);

    res.json({
      user,
      availableKwh: parseFloat(listings.total_kwh),
      soldToday: parseFloat(user?.total_energy_sold || 0),
      earnedToday: parseFloat(history.total_earned),
      carbonSaved: parseFloat(user?.carbon_saved || 0),
      recsIssued: parseInt(user?.rec_issued || 0),
      totalEarned: parseFloat(history.total_earned),
      totalSpent: parseFloat(history.total_spent),
      listings: {
        activeCount: parseInt(listings.active_count),
        totalKwh: parseFloat(listings.total_kwh),
      },
      history: {
        totalTrades: parseInt(history.total_trades),
        totalSpent: parseFloat(history.total_spent),
        totalEarned: parseFloat(history.total_earned),
      },
      meter,
      market: {
        activeListings: parseInt(market.active_listings),
        avgPrice: parseFloat(market.avg_price),
        totalAvailableKwh: parseFloat(market.total_available_kwh),
        isPeak,
        demandLevel: isPeak ? "high" : "normal",
      },
    });
  } catch (err) {
    logger.error("Dashboard error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /dashboard/ticker - Public ticker bar stats
router.get("/ticker", async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM active_listings WHERE status = 'active') as active_listings,
        (SELECT COUNT(*) FROM trade_history WHERE created_at >= CURRENT_DATE) as trades_today,
        (SELECT COALESCE(SUM(carbon_saved), 0) FROM users) as co2_saved,
        (SELECT COALESCE(AVG(price_per_kwh_matic), 0.001) FROM active_listings WHERE status = 'active') as avg_price
    `);
    const r = result.rows[0];
    res.json({
      activeListings: parseInt(r.active_listings),
      tradesToday: parseInt(r.trades_today),
      co2Saved: parseFloat(r.co2_saved).toFixed(1),
      avgPrice: parseFloat(r.avg_price).toFixed(4),
      blockTime: "~2s",
    });
  } catch (err) {
    logger.error("Ticker error:", err);
    res.json({ activeListings: 0, tradesToday: 0, co2Saved: "0.0", avgPrice: "0.0010", blockTime: "~2s" });
  }
});

module.exports = router;
