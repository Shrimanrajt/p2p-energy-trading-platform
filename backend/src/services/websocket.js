const logger = require("../utils/logger");

let wss = null;
const clients = new Set();

function setupWebSocket(wsServer) {
  wss = wsServer;

  wss.on("connection", (ws, req) => {
    clients.add(ws);
    logger.info(`WebSocket client connected. Total: ${clients.size}`);

    ws.send(JSON.stringify({ type: "CONNECTED", message: "WebSocket connected" }));

    ws.on("message", (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === "PING") {
          ws.send(JSON.stringify({ type: "PONG" }));
        }
      } catch (e) {
        // ignore
      }
    });

    ws.on("close", () => {
      clients.delete(ws);
      logger.info(`WebSocket client disconnected. Total: ${clients.size}`);
    });

    ws.on("error", (err) => {
      logger.error("WebSocket error:", err);
      clients.delete(ws);
    });
  });

  // Heartbeat every 30s
  setInterval(() => {
    clients.forEach((ws) => {
      if (ws.readyState === ws.OPEN) {
        ws.ping();
      } else {
        clients.delete(ws);
      }
    });
  }, 30000);
}

function broadcastToAll(data) {
  if (!wss) return;
  const message = JSON.stringify(data);
  clients.forEach((ws) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(message);
    }
  });
}

function broadcastToWallet(walletAddress, data) {
  if (!wss) return;
  const message = JSON.stringify(data);
  clients.forEach((ws) => {
    if (ws.readyState === ws.OPEN && ws.walletAddress === walletAddress.toLowerCase()) {
      ws.send(message);
    }
  });
}

module.exports = { setupWebSocket, broadcastToAll, broadcastToWallet };
