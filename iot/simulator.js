require("dotenv").config();
const mqtt = require("mqtt");

const BROKER_URL = process.env.MQTT_BROKER_URL || "mqtt://localhost:1883";
const PUBLISH_INTERVAL = parseInt(process.env.PUBLISH_INTERVAL_MS) || 3000;

// Simulated wallets (replace with real wallet addresses)
const WALLETS = (process.env.SIMULATOR_WALLETS || "").split(",").filter(Boolean);

if (WALLETS.length === 0) {
  console.warn("⚠️  No wallets configured. Set SIMULATOR_WALLETS in .env");
  console.warn("   Example: SIMULATOR_WALLETS=0xabc123...,0xdef456...");
}

const client = mqtt.connect(BROKER_URL, {
  clientId: `iot-simulator-${Date.now()}`,
  reconnectPeriod: 5000,
});

// Per-wallet state
const meterState = {};

function initMeterState(wallet) {
  meterState[wallet] = {
    solar_generation: 2.5 + Math.random() * 3,
    home_consumption: 1.2 + Math.random() * 1.5,
    battery_percentage: 40 + Math.random() * 40,
    grid_export_rate: 0.5 + Math.random(),
  };
}

function updateMeterState(wallet) {
  const s = meterState[wallet];
  const hour = new Date().getHours();
  // Solar peaks midday
  const solarFactor = Math.sin(((hour - 6) / 12) * Math.PI);
  const baseSolar = Math.max(0, solarFactor * 5);

  s.solar_generation = Math.max(0, baseSolar + (Math.random() - 0.5) * 0.5);
  s.home_consumption = Math.max(0.3, s.home_consumption + (Math.random() - 0.5) * 0.15);
  s.battery_percentage = Math.min(100, Math.max(0, s.battery_percentage + (Math.random() - 0.45) * 1.5));
  s.grid_export_rate = Math.max(0, s.solar_generation - s.home_consumption) * 0.6;

  return {
    wallet,
    solar_generation: parseFloat(s.solar_generation.toFixed(3)),
    home_consumption: parseFloat(s.home_consumption.toFixed(3)),
    available_surplus: parseFloat(Math.max(0, s.solar_generation - s.home_consumption).toFixed(3)),
    battery_percentage: parseFloat(s.battery_percentage.toFixed(1)),
    grid_export_rate: parseFloat(s.grid_export_rate.toFixed(3)),
    timestamp: new Date().toISOString(),
  };
}

client.on("connect", () => {
  console.log(`✅ IoT Simulator connected to ${BROKER_URL}`);

  if (WALLETS.length === 0) {
    console.log("ℹ️  No wallets to simulate. Exiting.");
    return;
  }

  WALLETS.forEach(initMeterState);
  console.log(`📡 Simulating ${WALLETS.length} smart meter(s):`);
  WALLETS.forEach((w) => console.log(`   → meter/${w}/reading`));

  setInterval(() => {
    WALLETS.forEach((wallet) => {
      const reading = updateMeterState(wallet);
      const topic = `meter/${wallet}/reading`;
      const payload = JSON.stringify(reading);

      client.publish(topic, payload, { qos: 1 }, (err) => {
        if (err) {
          console.error(`❌ Publish error for ${wallet}:`, err.message);
        } else {
          console.log(`📤 [${new Date().toLocaleTimeString()}] ${topic}: solar=${reading.solar_generation}kWh surplus=${reading.available_surplus}kWh`);
        }
      });
    });
  }, PUBLISH_INTERVAL);
});

client.on("error", (err) => {
  console.error("MQTT error:", err.message);
});

client.on("reconnect", () => {
  console.log("🔄 Reconnecting to MQTT broker...");
});

process.on("SIGINT", () => {
  console.log("\n🛑 Stopping IoT simulator...");
  client.end();
  process.exit(0);
});
