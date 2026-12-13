import React, { useEffect, useState, useCallback } from "react";
import useStore from "../store/useStore";
import api from "../config/api";

const EXPLORER = "https://amoy.polygonscan.com";

export default function HistoryPage() {
  const { walletAddress } = useStore();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [filter, setFilter] = useState("all");

  const fetchHistory = useCallback(async () => {
    if (!walletAddress) { setLoading(false); return; }
    setLoading(true);
    try {
      const token = localStorage.getItem("jwt_token");
      const res = await api.get("/history", {
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      setHistory(res.data.history || []);
      setHasLoaded(true);
    } catch (err) {
      console.error("Failed to fetch history:", err);
      // Do NOT clear history on error — keep showing stale data
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  const filtered = filter === "all" ? history : history.filter(h => h.trade_type === filter);

  const fmt = (dt) => {
    if (!dt) return "—";
    const d = new Date(dt);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " +
      d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="vc-fade-in">
      <div className="mp-header">
        <div>
          <div className="mp-title">Transaction History</div>
          <div className="mp-sub">All your completed and pending trades</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <select className="sort-select" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All Trades</option>
            <option value="bought">Bought</option>
            <option value="sold">Sold</option>
          </select>
          <button className="refresh-btn" onClick={fetchHistory}>↺ Refresh</button>
        </div>
      </div>

      <div className="ec-card" style={{ padding: 0, overflow: "hidden" }}>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Amount</th>
                <th>Total</th>
                <th>Date</th>
                <th>Status</th>
                <th>Explorer</th>
              </tr>
            </thead>
            <tbody>
              {loading && !hasLoaded ? (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: 32 }}>Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: 32 }}>No transactions yet.</td></tr>
              ) : (
                filtered.map((h, i) => (
                  <tr key={h.id || i}>
                    <td>
                      <span className={"badge " + (h.trade_type === "bought" ? "b-blue" : "b-green")}>
                        {h.trade_type === "bought" ? "Bought" : "Sold"}
                      </span>
                    </td>
                    <td className="mono">{parseFloat(h.amount_kwh || 0).toFixed(3)} kWh</td>
                    <td className="mono">{parseFloat(h.total_paid_matic || 0).toFixed(4)} MATIC</td>
                    <td style={{ color: "var(--sub)" }}>{fmt(h.created_at)}</td>
                    <td>
                      <span className={"badge " + (h.status === "completed" ? "b-green" : h.status === "pending" ? "b-amber" : "b-red")}>
                        {h.status ? h.status.charAt(0).toUpperCase() + h.status.slice(1) : "—"}
                      </span>
                    </td>
                    <td>
                      {h.tx_hash ? (
                        <a className="elink" href={EXPLORER + "/tx/" + h.tx_hash} target="_blank" rel="noreferrer">
                          {h.tx_hash.slice(0, 10)}... ↗
                        </a>
                      ) : (
                        <span style={{ color: "var(--muted)", fontSize: 11 }}>—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
