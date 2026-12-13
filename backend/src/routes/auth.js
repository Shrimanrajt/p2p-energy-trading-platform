const express = require("express");
const jwt = require("jsonwebtoken");
const { body, validationResult } = require("express-validator");
const { ethers } = require("ethers");
const db = require("../config/database");
const { verifyWalletSignature, validateWalletAddress } = require("../middleware/auth");
const logger = require("../utils/logger");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const router = express.Router();

// POST /auth/register - Email + password registration
router.post(
  "/register",
  [
    body("username").trim().isLength({ min: 2, max: 30 }).withMessage("Username must be 2-30 chars"),
    body("email").isEmail().normalizeEmail().withMessage("Valid email required"),
    body("password").isLength({ min: 8 }).withMessage("Password must be 8+ characters"),
    body("role").optional().isIn(["buyer", "seller", "both"]).withMessage("Invalid role"),
    body("placeType").optional().isIn(["house", "apartment", "farm", "school", "factory", "office"]).withMessage("Invalid place type"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    try {
      const { username, email, password, role = "both", placeType = "house", walletAddress } = req.body;

      // Check username/email uniqueness
      const existing = await db.query(
        "SELECT wallet_address FROM users WHERE username = $1 OR email = $2",
        [username, email]
      );
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: "Username or email already taken" });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const nonce = crypto.randomBytes(16).toString("hex");

      // Use wallet address if provided, else generate a placeholder key
      const addr = walletAddress ? walletAddress.toLowerCase() : ("0xuser_" + crypto.randomBytes(8).toString("hex"));

      await db.query(
        `INSERT INTO users (wallet_address, username, email, password_hash, role, place_type, nonce)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (wallet_address) DO UPDATE
           SET username = $2, email = $3, password_hash = $4, role = $5, place_type = $6`,
        [addr, username, email, passwordHash, role, placeType, nonce]
      );

      const token = jwt.sign(
        { walletAddress: addr },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "24h" }
      );

      const user = await db.query(
        "SELECT wallet_address, username, email, role, place_type, total_energy_sold, total_energy_bought, carbon_saved, rec_issued FROM users WHERE wallet_address = $1",
        [addr]
      );

      res.status(201).json({ token, user: user.rows[0] });
    } catch (err) {
      logger.error("Register error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// POST /auth/login-password - Email/username + password login
router.post(
  "/login-password",
  [
    body("identifier").notEmpty().withMessage("Email or username required"),
    body("password").notEmpty().withMessage("Password required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    try {
      const { identifier, password } = req.body;

      const result = await db.query(
        "SELECT * FROM users WHERE email = $1 OR username = $1",
        [identifier]
      );

      if (result.rows.length === 0) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const user = result.rows[0];
      if (!user.password_hash) {
        return res.status(401).json({ error: "This account uses wallet login only" });
      }

      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const token = jwt.sign(
        { walletAddress: user.wallet_address },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "24h" }
      );

      res.json({
        token,
        user: {
          wallet_address: user.wallet_address,
          username: user.username,
          email: user.email,
          role: user.role,
          place_type: user.place_type,
          total_energy_sold: user.total_energy_sold,
          total_energy_bought: user.total_energy_bought,
          carbon_saved: user.carbon_saved,
          rec_issued: user.rec_issued,
        },
      });
    } catch (err) {
      logger.error("Password login error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// GET /auth/nonce/:wallet - Get nonce for wallet signature
router.get("/nonce/:wallet", async (req, res) => {
  try {
    const { wallet } = req.params;

    if (!validateWalletAddress(wallet)) {
      return res.status(400).json({ error: "Invalid wallet address" });
    }

    const walletLower = wallet.toLowerCase();
    const nonce = crypto.randomBytes(16).toString("hex");

    // Upsert user with new nonce
    await db.query(
      `INSERT INTO users (wallet_address, nonce) VALUES ($1, $2)
       ON CONFLICT (wallet_address) DO UPDATE SET nonce = $2`,
      [walletLower, nonce]
    );

    res.json({ nonce, message: `Sign this message to authenticate with Energy Trading Platform.\n\nNonce: ${nonce}\nWallet: ${walletLower}` });
  } catch (err) {
    logger.error("Nonce error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /auth/login - Wallet signature login
router.post(
  "/login",
  [
    body("walletAddress").custom((val) => {
      if (!validateWalletAddress(val)) throw new Error("Invalid wallet address");
      return true;
    }),
    body("signature").notEmpty().withMessage("Signature required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { walletAddress, signature } = req.body;
      const walletLower = walletAddress.toLowerCase();

      // Get stored nonce
      const userResult = await db.query(
        "SELECT nonce FROM users WHERE wallet_address = $1",
        [walletLower]
      );

      if (userResult.rows.length === 0) {
        return res.status(400).json({ error: "Request a nonce first" });
      }

      const { nonce } = userResult.rows[0];

      // Verify signature
      const isValid = await verifyWalletSignature(walletLower, signature, nonce);
      if (!isValid) {
        return res.status(401).json({ error: "Invalid signature" });
      }

      // Rotate nonce after successful login (replay attack prevention)
      const newNonce = crypto.randomBytes(16).toString("hex");
      await db.query(
        "UPDATE users SET nonce = $1, updated_at = CURRENT_TIMESTAMP WHERE wallet_address = $2",
        [newNonce, walletLower]
      );

      // Issue JWT
      const token = jwt.sign(
        { walletAddress: walletLower },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "24h" }
      );

      const user = await db.query(
        "SELECT wallet_address, username, total_energy_sold, total_energy_bought, carbon_saved, rec_issued FROM users WHERE wallet_address = $1",
        [walletLower]
      );

      res.json({ token, user: user.rows[0] });
    } catch (err) {
      logger.error("Login error:", err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// POST /auth/verify - Verify JWT token
router.post("/verify", async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: "Token required" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    res.json({ valid: true, walletAddress: decoded.walletAddress });
  } catch (err) {
    res.json({ valid: false });
  }
});

module.exports = router;
