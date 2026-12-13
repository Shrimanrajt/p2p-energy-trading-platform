import React, { useEffect, useState, useCallback } from "react";
import useStore from "../store/useStore";
import api from "../config/api";

export default function AuctionPage() {
  const { walletAddress } = useStore();
  const [activeTab, setActiveTab] = useState("market");
  const [bids, setBids] = useState([]);
  const [asks, setAsks] = useState([]);
  const [matches, setMatches] = useState([]);
  const [myBids, setMyBids] = useState([]);
  const [myAsks, setMyAsks] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form states
  const [bidForm, setBidForm] = useState({ amountKwh: "", maxPrice: "", expiresInMinutes: "60" });
  const [askForm, setAskForm] = useState({ amountKwh: "", minPrice: "", expiresInMinutes: "60" });
  const [submitting, setSubmitting] = useState(false);

  const fetchAuctionData = useCallback(async () => {
    try {
      const [bidsRes, asksRes, matchesRes] = await Promise.all([
        api.get("/auction/bids"),
        api.get("/auction/asks"),
        api.get("/auction/matches?limit=20")
      ]);

      setBids(bidsRes.data.bids || []);
      setAsks(asksRes.data.asks || []);
      setMatches(matchesRes.data.matches || []);
    } catch (err) {
      console.error("Failed to fetch auction data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMyOrders = useCallback(async () => {
    if (!walletAddress) return;
    try {
      const token = localStorage.getItem("jwt_token");
      const [bidsRes, asksRes] = await Promise.all([
        api.get("/auction/my-bids", { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
        api.get("/auction/my-asks", { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      ]);

      setMyBids(bidsRes.data.bids || []);
      setMyAsks(asksRes.data.asks || []);
    } catch (err) {
      console.error("Failed to fetch my orders:", err);
    }
  }, [walletAddress]);

  useEffect(() => { fetchAuctionData(); }, [fetchAuctionData]);
  useEffect(() => { fetchMyOrders(); }, [fetchMyOrders]);

  // WebSocket for real-time updates
  useEffect(() => {
    const ws = new WebSocket("ws://localhost:3001");
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      switch (data.type) {
        case "NEW_BID":
          setBids(prev => [data.data, ...prev]);
          break;
        case "NEW_ASK":
          setAsks(prev => [data.data, ...prev]);
          break;
        case "AUCTION_MATCH":
          setMatches(prev => [data.data, ...prev.slice(0, 19)]);
          fetchAuctionData(); // Refresh bids/asks after match
          fetchMyOrders();
          break;
        case "BID_CANCELLED":
          setBids(prev => prev.filter(b => b.id !== data.data.id));
          break;
        case "ASK_CANCELLED":
          setAsks(prev => prev.filter(a => a.id !== data.data.id));
          break;
      }
    };

    return () => ws.close();
  }, [fetchAuctionData, fetchMyOrders]);

  const handlePlaceBid = async (e) => {
    e.preventDefault();
    if (!walletAddress) {
      alert("Please connect your wallet first");
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem("jwt_token");
      await api.post("/auction/bid", {
        amountKwh: parseFloat(bidForm.amountKwh),
        maxPricePerKwhMatic: parseFloat(bidForm.maxPrice),
        expiresInMinutes: parseInt(bidForm.expiresInMinutes)
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });

      setBidForm({ amountKwh: "", maxPrice: "", expiresInMinutes: "60" });
      fetchMyOrders();
      alert("Bid placed successfully!");
    } catch (err) {
      console.error("Failed to place bid:", err);
      alert(err.response?.data?.error || "Failed to place bid");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceAsk = async (e) => {
    e.preventDefault();
    if (!walletAddress) {
      alert("Please connect your wallet first");
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem("jwt_token");
      await api.post("/auction/ask", {
        amountKwh: parseFloat(askForm.amountKwh),
        minPricePerKwhMatic: parseFloat(askForm.minPrice),
        expiresInMinutes: parseInt(askForm.expiresInMinutes)
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });

      setAskForm({ amountKwh: "", minPrice: "", expiresInMinutes: "60" });
      fetchMyOrders();
      alert("Ask placed successfully!");
    } catch (err) {
      console.error("Failed to place ask:", err);
      alert(err.response?.data?.error || "Failed to place ask");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBid = async (bidId) => {
    if (!confirm("Cancel this bid?")) return;
    
    try {
      const token = localStorage.getItem("jwt_token");
      await api.delete(`/auction/bid/${bidId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      fetchMyOrders();
      alert("Bid cancelled");
    } catch (err) {
      console.error("Failed to cancel bid:", err);
      alert("Failed to cancel bid");
    }
  };

  const handleCancelAsk = async (askId) => {
    if (!confirm("Cancel this ask?")) return;
    
    try {
      const token = localStorage.getItem("jwt_token");
      await api.delete(`/auction/ask/${askId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      fetchMyOrders();
      alert("Ask cancelled");
    } catch (err) {
      console.error("Failed to cancel ask:", err);
      alert("Failed to cancel ask");
    }
  };

  const formatTime = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const formatAddress = (addr) => addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : "Unknown";

  return (
    <div className="vc-fade-in">
      <div className="mp-header">
        <div>
          <div className="mp-title">Energy Auction</div>
          <div className="mp-sub">Double auction marketplace for energy trading</div>
        </div>
        <button className="refresh-btn" onClick={() => { fetchAuctionData(); fetchMyOrders(); }}>
          ↺ Refresh
        </button>
      </div>

      <div className="ec-tabs">
        <button className={`ec-tab ${activeTab === "market" ? "active" : ""}`} onClick={() => setActiveTab("market")}>
          Market
        </button>
        <button className={`ec-tab ${activeTab === "place-order" ? "active" : ""}`} onClick={() => setActiveTab("place-order")}>
          Place Order
        </button>
        <button className={`ec-tab ${activeTab === "my-orders" ? "active" : ""}`} onClick={() => setActiveTab("my-orders")}>
          My Orders
        </button>
        <button className={`ec-tab ${activeTab === "matches" ? "active" : ""}`} onClick={() => setActiveTab("matches")}>
          Recent Matches
        </button>
      </div>

      {activeTab === "market" && (
        <div className="ec-grid">
          <div className="ec-card">
            <h3 style={{ marginBottom: 16, color: "var(--text)" }}>🔨 Highest Bids (Buy Orders)</h3>
            {loading ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>Loading...</div>
            ) : bids.length === 0 ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>No active bids</div>
            ) : (
              <div className="order-list">
                {bids.slice(0, 10).map((bid) => (
                  <div key={bid.id} className="order-item bid">
                    <div className="order-header">
                      <span className="order-price">{parseFloat(bid.max_price_per_kwh_matic).toFixed(6)} MATIC/kWh</span>
                      <span className="order-amount">{parseFloat(bid.amount_kwh).toFixed(2)} kWh</span>
                    </div>
                    <div className="order-details">
                      <span className="order-user">{bid.buyer_name || formatAddress(bid.buyer_address)}</span>
                      <span className="order-time">Expires: {formatTime(bid.expires_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="ec-card">
            <h3 style={{ marginBottom: 16, color: "var(--text)" }}>📢 Lowest Asks (Sell Orders)</h3>
            {loading ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>Loading...</div>
            ) : asks.length === 0 ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>No active asks</div>
            ) : (
              <div className="order-list">
                {asks.slice(0, 10).map((ask) => (
                  <div key={ask.id} className="order-item ask">
                    <div className="order-header">
                      <span className="order-price">{parseFloat(ask.min_price_per_kwh_matic).toFixed(6)} MATIC/kWh</span>
                      <span className="order-amount">{parseFloat(ask.amount_kwh).toFixed(2)} kWh</span>
                    </div>
                    <div className="order-details">
                      <span className="order-user">{ask.seller_name || formatAddress(ask.seller_address)}</span>
                      <span className="order-time">Expires: {formatTime(ask.expires_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "place-order" && (
        <div className="ec-grid">
          <div className="ec-card">
            <h3 style={{ marginBottom: 16, color: "var(--text)" }}>🔨 Place Bid (Buy Order)</h3>
            <form onSubmit={handlePlaceBid} className="order-form">
              <div className="form-group">
                <label>Amount (kWh)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="10000"
                  value={bidForm.amountKwh}
                  onChange={(e) => setBidForm({ ...bidForm, amountKwh: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Max Price (MATIC/kWh)</label>
                <input
                  type="number"
                  step="0.000001"
                  min="0.000001"
                  max="1"
                  value={bidForm.maxPrice}
                  onChange={(e) => setBidForm({ ...bidForm, maxPrice: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Expires In</label>
                <select
                  value={bidForm.expiresInMinutes}
                  onChange={(e) => setBidForm({ ...bidForm, expiresInMinutes: e.target.value })}
                >
                  <option value="5">5 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">1 hour</option>
                  <option value="240">4 hours</option>
                  <option value="1440">24 hours</option>
                </select>
              </div>
              <button type="submit" className="submit-btn bid-btn" disabled={submitting}>
                {submitting ? "Placing..." : "Place Bid"}
              </button>
            </form>
          </div>

          <div className="ec-card">
            <h3 style={{ marginBottom: 16, color: "var(--text)" }}>📢 Place Ask (Sell Order)</h3>
            <form onSubmit={handlePlaceAsk} className="order-form">
              <div className="form-group">
                <label>Amount (kWh)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="10000"
                  value={askForm.amountKwh}
                  onChange={(e) => setAskForm({ ...askForm, amountKwh: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Min Price (MATIC/kWh)</label>
                <input
                  type="number"
                  step="0.000001"
                  min="0.000001"
                  max="1"
                  value={askForm.minPrice}
                  onChange={(e) => setAskForm({ ...askForm, minPrice: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Expires In</label>
                <select
                  value={askForm.expiresInMinutes}
                  onChange={(e) => setAskForm({ ...askForm, expiresInMinutes: e.target.value })}
                >
                  <option value="5">5 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">1 hour</option>
                  <option value="240">4 hours</option>
                  <option value="1440">24 hours</option>
                </select>
              </div>
              <button type="submit" className="submit-btn ask-btn" disabled={submitting}>
                {submitting ? "Placing..." : "Place Ask"}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === "my-orders" && (
        <div className="ec-grid">
          <div className="ec-card">
            <h3 style={{ marginBottom: 16, color: "var(--text)" }}>My Bids</h3>
            {myBids.length === 0 ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>No bids placed</div>
            ) : (
              <div className="order-list">
                {myBids.map((bid) => (
                  <div key={bid.id} className={`order-item bid ${bid.status}`}>
                    <div className="order-header">
                      <span className="order-price">{parseFloat(bid.max_price_per_kwh_matic).toFixed(6)} MATIC/kWh</span>
                      <span className="order-amount">{parseFloat(bid.amount_kwh).toFixed(2)} kWh</span>
                    </div>
                    <div className="order-details">
                      <span className={`badge ${bid.status === 'active' ? 'b-green' : bid.status === 'matched' ? 'b-blue' : 'b-red'}`}>
                        {bid.status}
                      </span>
                      <span className="order-time">Created: {formatDate(bid.created_at)} {formatTime(bid.created_at)}</span>
                      {bid.status === 'active' && (
                        <button className="cancel-btn" onClick={() => handleCancelBid(bid.id)}>Cancel</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="ec-card">
            <h3 style={{ marginBottom: 16, color: "var(--text)" }}>My Asks</h3>
            {myAsks.length === 0 ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>No asks placed</div>
            ) : (
              <div className="order-list">
                {myAsks.map((ask) => (
                  <div key={ask.id} className={`order-item ask ${ask.status}`}>
                    <div className="order-header">
                      <span className="order-price">{parseFloat(ask.min_price_per_kwh_matic).toFixed(6)} MATIC/kWh</span>
                      <span className="order-amount">{parseFloat(ask.amount_kwh).toFixed(2)} kWh</span>
                    </div>
                    <div className="order-details">
                      <span className={`badge ${ask.status === 'active' ? 'b-green' : ask.status === 'matched' ? 'b-blue' : 'b-red'}`}>
                        {ask.status}
                      </span>
                      <span className="order-time">Created: {formatDate(ask.created_at)} {formatTime(ask.created_at)}</span>
                      {ask.status === 'active' && (
                        <button className="cancel-btn" onClick={() => handleCancelAsk(ask.id)}>Cancel</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "matches" && (
        <div className="ec-card" style={{ padding: 0, overflow: "hidden" }}>
          <h3 style={{ padding: 20, marginBottom: 0, color: "var(--text)" }}>🤝 Recent Matches</h3>
          {matches.length === 0 ? (
            <div style={{ textAlign: "center", padding: 32, color: "var(--muted)" }}>No matches yet</div>
          ) : (
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Buyer</th>
                    <th>Seller</th>
                    <th>Amount</th>
                    <th>Price</th>
                    <th>Total</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((match) => (
                    <tr key={match.id}>
                      <td>{match.buyer_name || formatAddress(match.buyer_address)}</td>
                      <td>{match.seller_name || formatAddress(match.seller_address)}</td>
                      <td className="mono">{parseFloat(match.amount_kwh).toFixed(3)} kWh</td>
                      <td className="mono">{parseFloat(match.match_price_per_kwh_matic).toFixed(6)} MATIC/kWh</td>
                      <td className="mono">{parseFloat(match.total_price_matic).toFixed(4)} MATIC</td>
                      <td style={{ color: "var(--sub)" }}>
                        {formatDate(match.created_at)} {formatTime(match.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
