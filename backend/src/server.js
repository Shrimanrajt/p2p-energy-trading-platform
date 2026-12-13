require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { WebSocketServer } = require("ws");

const logger = require("./utils/logger");
const db = require("./config/database");
const authRoutes = require("./routes/auth");
const listingRoutes = require("./routes/listings");
const historyRoutes = require("./routes/history");
const dashboardRoutes = require("./routes/dashboard");
const userRoutes = require("./routes/users");
const { router: auctionRoutes } = require("./routes/auction");
const { startBlockchainListener, pollForEvents } = require("./services/blockchainListener");
const { setupWebSocket } = require("./services/websocket");

const app = express();
const server = http.createServer(app);

// ============================================================
// SECURITY MIDDLEWARE
// ============================================================
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

// Global rate limiter
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: "Too many requests, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Trade-specific rate limiter
const tradeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: "Too many trade actions, please slow down." },
});

app.use(globalLimiter);
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true }));

// ============================================================
// REQUEST LOGGING
// ============================================================
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get("User-Agent"),
  });
  next();
});

// ============================================================
// ROUTES
// ============================================================
app.use("/auth", authRoutes);
app.use("/listings", tradeLimiter, listingRoutes);
app.use("/history", historyRoutes);
app.use("/dashboard", dashboardRoutes);
app.use("/users", userRoutes);
app.use("/auction", tradeLimiter, auctionRoutes);

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString(), version: "1.0.0" });
});

// ============================================================
// ERROR HANDLING
// ============================================================
app.use((err, req, res, next) => {
  logger.error("Unhandled error:", err);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === "production" ? "Internal server error" : err.message,
  });
});

app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// ============================================================
// WEBSOCKET SERVER
// ============================================================
const wss = new WebSocketServer({ server });
setupWebSocket(wss);

// ============================================================
// START SERVER
// ============================================================
const PORT = process.env.PORT || 3001;

async function startServer() {
  try {
    await db.query("SELECT 1");
    logger.info("✅ PostgreSQL connected");

    server.listen(PORT, () => {
      logger.info(`🚀 Server running on port ${PORT}`);
      logger.info(`🌐 Frontend URL: ${process.env.FRONTEND_URL || "http://localhost:5173"}`);
    });

    // Start background services
    startBlockchainListener().catch((err) =>
      logger.error("Blockchain listener error:", err)
    );
    
  } catch (err) {
    logger.error("❌ Failed to start server:", err);
    process.exit(1);
  }
}

startServer();

module.exports = { app, server };
