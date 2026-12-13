import React, { useEffect, useState, useCallback } from "react";
import useStore from "../store/useStore";
import api from "../config/api";
import BuyModal from "../components/BuyModal";

const AV_COLORS = ["#22c55e","#3b8ef0","#f59e0b","#a78bfa","#06b6d4","#f43f5e"];

export default function MarketplacePage() {
  const { walletAddress, listings, setListings, setLoadingListings, loadingListings } = useStore();
  const [sort, setSort] = useState("price-asc");
  const [selectedListing, setSelectedListing] = useState(null);

  const fetchListings = useCallback(async () => {
    setLoadingListings(true);
    try {
      const sortParam = sort === "price-asc" ? "price_asc" : sort === "price-desc" ? "price_desc" : "amount_desc";
      const res = await api.get(`/listings?status=active&limit=100&sort=${sortParam}`);
      const all = res.data.listings || [];
      const others = all.filter(
        l => !walletAddress || l.seller_address?.toLowerCase() !== walletAddress.toLowerCase()
      );
      setListings(others);
    } catch (err) {
      console.error("Failed to fetch listings:", err);
      // Do NOT clear listings on error — keep showing stale data
    } finally {
      setLoadingListings(false);
    }
  }, [setListings, setLoadingListings, walletAddress, sort]);

  useEffect(() => { fetchListings(); }, [fetchListings]);

  const sorted = [...listings].sort((a, b) => {
    if (sort === "price-asc")  return a.price_per_kwh_matic - b.price_per_kwh_matic;
    if (sort === "price-desc") return b.price_per_kwh_matic - a.price_per_kwh_matic;
    if (sort === "kwh-desc")   return b.amount_kwh - a.amount_kwh;
    return 0;
  });

  const handleBuy = (listing) => {
    if (!walletAddress) {
      useStore.getState().addToast({ type: "warning", title: "Not Connected", message: "Connect your wallet to buy energy." });
      return;
    }
    setSelectedListing(listing);
  };

  return (
    <div className="vc-fade-in">
      <div className="mp-header">
        <div>
          <div className="mp-title">Energy Marketplace</div>
          <div className="mp-sub">
            {loadingListings ? "Loading..." : sorted.length + " listing" + (sorted.length !== 1 ? "s" : "") + " available"}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <select className="sort-select" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="price-asc">Sort: Lowest Price</option>
            <option value="price-desc">Highest Price</option>
            <option value="kwh-desc">Most Energy</option>
          </select>
          <button className="refresh-btn" onClick={fetchListings}>
            {loadingListings ? "..." : "↺ Refresh"}
          </button>
        </div>
      </div>

      {!loadingListings && sorted.length === 0 ? (
        <div className="empty-state">
          <div style={{ fontSize: 32, marginBottom: 12 }}>⚡</div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>No listings yet</div>
          <div>Be the first to list energy for sale.</div>
        </div>
      ) : (
        <div className="listings">
          {sorted.map((l, i) => {
            const color = AV_COLORS[i % AV_COLORS.length];
            const sellerName = l.seller_name || l.username || (l.seller_address ? l.seller_address.slice(0, 6) + "..." + l.seller_address.slice(-4) : "Unknown");
            const shortAddr = l.seller_address ? l.seller_address.slice(0, 6) + "..." + l.seller_address.slice(-4) : "";
            const isPeak = l.is_peak || false;
            const total = (parseFloat(l.amount_kwh) * parseFloat(l.price_per_kwh_matic)).toFixed(4);

            return (
              <div key={l.id} className="lcard" onClick={() => handleBuy(l)}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 36, height: 36, borderRadius: "50%", background: color + "22", color, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, flexShrink: 0 }}>
                      {sellerName[0].toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{sellerName}</div>
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "var(--sub)", marginTop: 1 }}>{shortAddr}</div>
                    </div>
                  </div>
                  <span className={"badge " + (isPeak ? "b-amber" : "b-green")}>{isPeak ? "Peak" : "Active"}</span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0, marginBottom: 14 }}>
                  <div>
                    <div className="lcm-lbl">Available</div>
                    <div className="lcm-val">
                      {parseFloat(l.amount_kwh).toFixed(2)}
                      <span style={{ fontSize: 12, color: "var(--sub)", marginLeft: 3 }}>kWh</span>
                    </div>
                  </div>
                  <div>
                    <div className="lcm-lbl">Price / KWH</div>
                    <div className="lcm-val">{parseFloat(l.price_per_kwh_matic).toFixed(4)}</div>
                    <div style={{ fontSize: 10, color: "var(--sub)", marginTop: 1 }}>MATIC</div>
                  </div>
                </div>

                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 12, color: "var(--sub)", marginBottom: 14, paddingTop: 12, borderTop: "1px solid var(--border2)" }}>
                  Total: <span style={{ color: "var(--text)" }}>{total} MATIC</span>
                </div>

                <button className="buy-btn">Buy Now</button>
              </div>
            );
          })}
        </div>
      )}

      {selectedListing && (
        <BuyModal listing={selectedListing} onClose={() => setSelectedListing(null)} />
      )}
    </div>
  );
}
