import React, { useEffect, useState, useCallback } from "react";
import { ethers } from "ethers";
import useStore from "../store/useStore";
import api from "../config/api";
import { getContract, explorerTxLink, contractData } from "../hooks/useContract";

const PEAK_HOURS = [7, 8, 9, 17, 18, 19, 20];
const BASE_RATE = 0.001;

export default function SellEnergyPage() {
  const { walletAddress, addToast } = useStore();
  const [kwh, setKwh] = useState("");
  const [price, setPrice] = useState(BASE_RATE);
  const [isPeak, setIsPeak] = useState(false);
  const [myListings, setMyListings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [posting, setPosting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  useEffect(() => {
    const h = new Date().getHours();
    const peak = PEAK_HOURS.includes(h);
    setIsPeak(peak);
    setPrice(parseFloat((BASE_RATE * (peak ? 1.5 : 1.0)).toFixed(6)));
  }, []);

  const fetchMyListings = useCallback(async () => {
    if (!walletAddress) return;
    setLoading(true);
    try {
      const token = localStorage.getItem("jwt_token");
      const res = await api.get(
        `/listings?seller=${walletAddress}&status=active&limit=50`,
        token ? { headers: { Authorization: `Bearer ${token}` } } : {}
      );
      setMyListings(res.data.listings || []);
      setHasLoaded(true);
    } catch (err) {
      console.error("Failed to fetch my listings:", err);
      // Do NOT clear listings on error — keep showing stale data
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => { fetchMyListings(); }, [fetchMyListings]);

  const totalPrice = kwh ? (parseFloat(kwh) * price).toFixed(6) : "0.000000";

  const handlePost = async () => {
    if (posting) return;
    const amount = parseFloat(kwh);
    if (!amount || amount <= 0) { addToast({ type: "warning", title: "Invalid Amount", message: "Enter a valid kWh amount greater than 0." }); return; }
    if (amount > 10000) { addToast({ type: "warning", title: "Too Large", message: "Maximum listing is 10,000 kWh." }); return; }
    if (!walletAddress) { addToast({ type: "error", title: "Not Connected", message: "Connect your wallet first." }); return; }
    if (!contractData.address) { addToast({ type: "error", title: "Contract Not Deployed", message: "Deploy the contract first: cd contracts && npm run deploy:amoy" }); return; }

    setPosting(true);
    try {
      const contract = await getContract();
      const amountWh = BigInt(Math.round(amount * 1000));
      const priceWei = ethers.parseEther(price.toFixed(18));
      addToast({ type: "info", title: "MetaMask Opening", message: "Confirm the listing transaction..." });
      const tx = await contract.listEnergy(amountWh, priceWei);
      addToast({ type: "info", title: "Transaction Sent", message: "Hash: " + tx.hash.slice(0, 10) + "... awaiting confirmation", duration: 8000 });
      const receipt = await tx.wait(1);

      let blockchainId = null;
      try {
        for (const log of receipt.logs) {
          try {
            const parsed = contract.interface.parseLog(log);
            if (parsed && parsed.name === "EnergyListed") { blockchainId = Number(parsed.args.id); break; }
          } catch {}
        }
      } catch {}

      try {
        const token = localStorage.getItem("jwt_token");
        await api.post("/listings", { blockchainId, amountKwh: amount, pricePerKwhMatic: price, txHash: receipt.hash }, { headers: { Authorization: "Bearer " + token } });
      } catch {}

      addToast({ type: "success", title: "Energy Listed!", message: amount + " kWh at " + price.toFixed(6) + " MATIC/kWh", duration: 8000 });
      addToast({ type: "info", title: "View on Polygonscan", message: explorerTxLink(receipt.hash), duration: 12000 });
      setKwh("");
      fetchMyListings();
    } catch (err) {
      if (err.code === 4001 || err.code === "ACTION_REJECTED") { addToast({ type: "warning", title: "Rejected", message: "Transaction rejected in MetaMask." }); }
      else { addToast({ type: "error", title: "Listing Failed", message: err.reason || err.shortMessage || err.message, duration: 8000 }); }
    } finally { setPosting(false); }
  };

  const handleCancel = async (listing) => {
    if (cancellingId === listing.id) return;
    if (!contractData.address) { addToast({ type: "error", title: "Contract Not Deployed", message: "Deploy the contract first." }); return; }
    setCancellingId(listing.id);
    try {
      const contract = await getContract();
      addToast({ type: "info", title: "MetaMask Opening", message: "Confirm the cancellation..." });
      const tx = await contract.cancelListing(listing.blockchain_id);
      addToast({ type: "info", title: "Cancellation Sent", message: "Hash: " + tx.hash.slice(0, 10) + "...", duration: 8000 });
      const receipt = await tx.wait(1);
      try {
        const token = localStorage.getItem("jwt_token");
        await api.delete("/listings/" + listing.id, { headers: { Authorization: "Bearer " + token } });
      } catch {}
      addToast({ type: "success", title: "Listing Cancelled", message: "Removed from blockchain.", duration: 6000 });
      addToast({ type: "info", title: "View on Polygonscan", message: explorerTxLink(receipt.hash), duration: 10000 });
      fetchMyListings();
    } catch (err) {
      if (err.code === 4001 || err.code === "ACTION_REJECTED") { addToast({ type: "warning", title: "Rejected", message: "Cancellation rejected." }); }
      else { addToast({ type: "error", title: "Cancel Failed", message: err.reason || err.shortMessage || err.message, duration: 8000 }); }
    } finally { setCancellingId(null); }
  };

  return (
    <div className="vc-fade-in">
      <div className="mp-header">
        <div>
          <div className="mp-title">Sell Energy</div>
          <div className="mp-sub">List surplus energy on the marketplace</div>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        {/* New Listing */}
        <div className="ec-card">
          <div className="card-ttl">New Listing</div>
          <div className="fg">
            <label className="fl">Amount (kWh)</label>
            <input type="number" className="fi" value={kwh} onChange={e => setKwh(e.target.value)} placeholder="0.00" min="0.1" max="10000" step="0.1" disabled={posting} />
          </div>
          <div className="pbox">
            <div className="pbox-lbl">Auto-Calculated Price</div>
            <div className="pbox-val">{price.toFixed(4)} MATIC / kWh</div>
            <div className="pbox-sub">
              {kwh && parseFloat(kwh) > 0 ? "Total: " + totalPrice + " MATIC" : "Enter an amount above"}
            </div>
            {isPeak && (
              <div style={{ marginTop: 9 }}>
                <span className="badge b-amber">Peak hour — 1.5x rate</span>
              </div>
            )}
          </div>

          {!contractData.address && (
            <div style={{ marginBottom: 14, padding: "10px 14px", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, fontSize: 12, color: "var(--red)" }}>
              Contract not deployed. Run: cd contracts and npm run deploy:amoy
            </div>
          )}

          <button className="btn btn-green btn-full" onClick={handlePost} disabled={posting || !contractData.address}>
            {posting ? "Submitting to Blockchain..." : "Post Listing"}
          </button>
        </div>

      </div>

      {/* My Active Listings */}
      <div className="ec-card">
        <div className="card-ttl">
          My Active Listings
          <span style={{ marginLeft: 8, fontWeight: 400, color: "var(--muted)" }}>({myListings.length})</span>
        </div>
        {loading ? (
          <div style={{ color: "var(--muted)", fontSize: 13 }}>Loading...</div>
        ) : myListings.length === 0 ? (
          <div className="empty-state">No active listings. Post your first listing above.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {myListings.map(l => (
              <div key={l.id} className="mrow">
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 17, fontWeight: 500 }}>
                      {parseFloat(l.amount_kwh).toFixed(2)}<small style={{ fontSize: 11, color: "var(--sub)", marginLeft: 2 }}>kWh</small>
                    </div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: "var(--sub)", marginTop: 2 }}>
                      {parseFloat(l.price_per_kwh_matic).toFixed(4)} MATIC/kWh
                    </div>
                  </div>
                  <span className={"badge " + (l.status === "active" ? "b-green" : "b-amber")}>
                    {l.status === "active" ? "Open" : l.status}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 10, color: "var(--muted)" }}>Value</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 12 }}>
                      {(parseFloat(l.amount_kwh) * parseFloat(l.price_per_kwh_matic)).toFixed(4)} MATIC
                    </div>
                  </div>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => handleCancel(l)}
                    disabled={cancellingId === l.id || !contractData.address}
                  >
                    {cancellingId === l.id ? "Cancelling..." : "Cancel"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
