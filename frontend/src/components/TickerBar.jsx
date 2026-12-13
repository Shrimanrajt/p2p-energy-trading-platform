import React, { useEffect, useState } from "react";
import api from "../config/api";

export default function TickerBar() {
  const [stats, setStats] = useState({
    activeListings: 0,
    tradesToday: 0,
    co2Saved: "0.0",
    avgPrice: "0.0010",
    blockTime: "~2s",
  });

  useEffect(() => {
    const fetch = async () => {
      try {
        const res = await api.get("/dashboard/ticker");
        if (res.data) setStats(res.data);
      } catch {}
    };
    fetch();
    const iv = setInterval(fetch, 15000);
    return () => clearInterval(iv);
  }, []);

  const items = [
    ["IC", "Active Listings:", stats.activeListings],
    ["⚡", "Trades Today:", stats.tradesToday],
    ["🌿", "CO₂ Saved:", stats.co2Saved + " kg"],
    ["🔗", "Network:", "Polygon Amoy"],
    ["⏱", "Block Time:", stats.blockTime],
    ["💎", "POL/USD:", "$0.89"],
    ["⚡", "Grid Demand:", "Normal"],
    ["📊", "Avg kWh/MATIC:", stats.avgPrice + " MATIC"],
  ];

  const doubled = [...items, ...items];

  return (
    <div className="ticker-bar">
      <div className="live-chip">
        <div className="ldot" />
        LIVE
      </div>
      <div style={{ overflow: "hidden", flex: 1 }}>
        <div className="ticker-scroll">
          {doubled.map(([icon, lbl, val], i) => (
            <div key={i} className="ti">
              <span>{icon}</span>
              <span style={{ color: "var(--sub)" }}>{lbl}</span>
              <span className="ti-val">{val}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
