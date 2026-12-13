const mqtt = require("mqtt");
const db = require("../config/database");
const logger = require("../utils/logger");
const { broadcastToAll } = require("./websocket");

let mqttClient = null;

async function startMqttSubscriber() {
  const brokerUrl = process.env.MQTT_BROKER_URL || "mqtt://localhost:1883";

  try {
    mqttClient = mqtt.connect(brokerUrl, {
      clientId: `energy-trading-backend-${Date.now()}`,
      username: process.env.MQTT_USERNAME || "",
      password: process.env.MQTT_PASSWORD || "",
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });

    mqttClient.on("connect", () => {
      logger.info(`📡 MQTT connected to ${brokerUrl}`);
      mqttClient.subscribe("meter/+/reading", { qos: 1 }, (err) => {
        if (err) {
          logger.error("MQTT subscribe error:", err);
        } else {
          logger.info("✅ Subscribed to meter/+/reading");
        }
      });
    });

    mqttClient.on("message", async (topic, payload) => {
      try {
        const topicParts = topic.split("/");
        const walletFromTopic = topicParts[1];

        const data = JSON.parse(payload.toString());
        const { wallet, solar_generation, home_consumption, battery_percentage, grid_export_rate, timestamp } = data;

        // Validate wallet address format
        if (!wallet || !/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
          logger.warn(`Invalid wallet in MQTT message: ${wallet}`);
          return;
        }

        const walletLower = wallet.toLowerCase();
        const solarGen = parseFloat(solar_generation) || 0;
        const homeConsumption = parseFloat(home_consumption) || 0;
        const availableSurplus = Math.max(0, solarGen - homeConsumption);
        const batteryPct = parseFloat(battery_percentage) || 0;
        const gridExport = parseFloat(grid_export_rate) || 0;

        // Anomaly detection
        if (solarGen > 50 || homeConsumption > 50) {
          logger.warn(`Anomaly detected for wallet ${walletLower}: solar=${solarGen}, consumption=${homeConsumption}`);
          return;
        }

        // Ensure user exists
        await db.query(
          `INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING`,
          [walletLower]
        );

        // Store reading
        await db.query(
          `INSERT INTO meter_readings (wallet_address, solar_generation, home_consumption, available_surplus, battery_percentage, grid_export_rate, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [walletLower, solarGen, homeConsumption, availableSurplus, batteryPct, gridExport, timestamp || new Date()]
        );

        // Broadcast live update
        broadcastToAll({
          type: "METER_UPDATE",
          data: {
            wallet: walletLower,
            solar_generation: solarGen,
            home_consumption: homeConsumption,
            available_surplus: availableSurplus,
            battery_percentage: batteryPct,
            grid_export_rate: gridExport,
            timestamp: timestamp || new Date().toISOString(),
          },
        });

      } catch (err) {
        logger.error("MQTT message handler error:", err);
      }
    });

    mqttClient.on("error", (err) => {
      logger.error("MQTT error:", err.message);
    });

    mqttClient.on("reconnect", () => {
      logger.info("MQTT reconnecting...");
    });

    mqttClient.on("offline", () => {
      logger.warn("MQTT offline");
    });

  } catch (err) {
    logger.error("MQTT startup error:", err);
  }
}

function publishMeterReading(wallet, data) {
  if (mqttClient && mqttClient.connected) {
    mqttClient.publish(`meter/${wallet}/reading`, JSON.stringify(data), { qos: 1 });
  }
}

module.exports = { startMqttSubscriber, publishMeterReading };
