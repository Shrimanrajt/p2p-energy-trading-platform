const express = require("express");
const { body, validationResult } = require("express-validator");
const db = require("../config/database");
const { verifyToken } = require("../middleware/auth");
const logger = require("../utils/logger");

const router = express.Router();

// GET /users/:wallet - Get user profile
router.get("/:wallet", async (req, res) => {
  try {
    const { wallet } = req.params;
    const result = await db.query(
      `SELECT wallet_address, username, total_energy_sold, total_energy_bought, carbon_saved, rec_issued, created_at
       FROM users WHERE wallet_address = $1`,
      [wallet.toLowerCase()]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    logger.error("Get user error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// PUT /users/profile - Update username
router.put(
  "/profile",
  verifyToken,
  [
    body("username")
      .trim()
      .isLength({ min: 3, max: 30 })
      .withMessage("Username must be 3-30 characters")
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage("Username can only contain letters, numbers, and underscores"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { username } = req.body;
      const result = await db.query(
        `UPDATE users SET username = $1, updated_at = CURRENT_TIMESTAMP
         WHERE wallet_address = $2 RETURNING wallet_address, username`,
        [username, req.user.walletAddress]
      );
      res.json({ user: result.rows[0] });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "Username already taken" });
      }
      logger.error("Update profile error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

module.exports = router;
