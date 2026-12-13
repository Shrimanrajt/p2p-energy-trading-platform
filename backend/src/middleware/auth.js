const jwt = require("jsonwebtoken");
const { ethers } = require("ethers");
const db = require("../config/database");
const logger = require("../utils/logger");

const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "No token provided" });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ error: "Token expired" });
    }
    return res.status(401).json({ error: "Invalid token" });
  }
};

const verifyWalletSignature = async (walletAddress, signature, nonce) => {
  try {
    const message = `Sign this message to authenticate with Energy Trading Platform.\n\nNonce: ${nonce}\nWallet: ${walletAddress}`;
    const recoveredAddress = ethers.verifyMessage(message, signature);
    return recoveredAddress.toLowerCase() === walletAddress.toLowerCase();
  } catch (err) {
    logger.error("Signature verification error:", err);
    return false;
  }
};

const validateWalletAddress = (address) => {
  return ethers.isAddress(address);
};

module.exports = { verifyToken, verifyWalletSignature, validateWalletAddress };
