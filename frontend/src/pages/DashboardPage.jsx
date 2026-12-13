import React, { useEffect, useState, useCallback } from "react";
import useStore from "../store/useStore";
import api from "../config/api";

export default function DashboardPage() {
  const { walletAddress, walletBalance, user } = useStore();
  const [dash, setDash] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = useCallback(async () => {
    try {
      const token = localStorage.getItem("jwt_token");
      const res = await api.get("/dashboard", { headers: { Authorization: "Bearer " + token } });
      setDash(res.data);
    } catch {
      setDash(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  const shortAddr = walletAddress && !walletAddress.startsWith("0xuser_")
    ? walletAddress.slice(0, 6) + "..." + walletAddress.slice(-4)
    : user?.username || "Not connected";

  const stats = [
    {
      lbl: "Available to Trade",
      num: dash ? parseFloat(dash.availableKwh || 0).toFixed(1) : "0.0",
      unit: "kWh",
      sub: dash?.availableChange ? (parseFloat(dash.availableChange) >= 0 ? "up" : "") : "",
      subText: dash?.availableChange ? (parseFloat(dash.availableChange) >= 0 ? "+" : "") + dash.availableChange + "% from yesterday" : "No change",
    },
    {
      lbl: "Sold Today",
      num: dash ? parseFloat(dash.soldToday || 0).toFixed(1) : "0.0",
      unit: "kWh",
      sub: "",
      subText: dash ? parseFloat(dash.earnedToday || 0).toFixed(4) + " MATIC earned" : "0.0000 MATIC earned",
    },
    {
      lbl: "Carbon Saved",
      num: dash ? parseFloat(dash.carbonSaved || 0).toFixed(1) : "0.0",
      unit: "kg",
      sub: "",
      subText: "CO\u2082 offset this month",
    },
    {
      lbl: "RECs Issued",
      num: dash ? (dash.recsIssued || 0) : "0",
      unit: "GOs",
      sub: "",
      subText: "Green certificates",
    },
  ];

  return (
    <div className="vc-fade-in">
      <div className="mp-header">
        <div>
          <div className="mp-title">Dashboard</div>
          <div className="mp-sub">Your energy trading overview</div>
        </div>
      </div>

      {/* Stats Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 18 }}>
        {stats.map((s, i) => (
          <div key={i} className="stat">
            <div className="stat-lbl">{s.lbl}</div>
            <div className="stat-num">
              {loading ? "..." : s.num}
              <span className="u">{s.unit}</span>
            </div>
            <div className={"stat-s" + (s.sub === "up" ? " up" : "")}>{s.subText}</div>
          </div>
        ))}
      </div>

      <div>
        {/* Wallet */}
        <div className="ec-card">
          <div className="card-ttl">Wallet &amp; Tokens</div>
          <div className="irow">
            <span className="ik">Wallet Address</span>
            <span className="iv" style={{ fontSize: 11, color: walletAddress && !walletAddress.startsWith("0xuser_") ? "var(--blue)" : "var(--sub)" }}>
              {shortAddr}
            </span>
          </div>
          <div className="irow">
            <span className="ik">MATIC Balance</span>
            <span className="iv" style={{ color: "var(--green)", fontSize: 20, fontWeight: 500 }}>
              {walletAddress && !walletAddress.startsWith("0xuser_") ? walletBalance : "—"}
              <span style={{ fontSize: 12, color: "var(--sub)", marginLeft: 4 }}>MATIC</span>
            </span>
          </div>
          <div className="irow">
            <span className="ik">Network</span>
            <span className="iv">Polygon Amoy</span>
          </div>
          <div className="wgrid">
            <div className="wmini">
              <div className="wmini-lbl">Total Earned</div>
              <div className="wmini-val" style={{ color: "var(--green)" }}>
                {dash ? parseFloat(dash.totalEarned || 0).toFixed(4) : "0.0000"} MATIC
              </div>
            </div>
            <div className="wmini">
              <div className="wmini-lbl">Total Spent</div>
              <div className="wmini-val" style={{ color: "var(--blue)" }}>
                {dash ? parseFloat(dash.totalSpent || 0).toFixed(4) : "0.0000"} MATIC
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

