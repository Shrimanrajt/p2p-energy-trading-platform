import React, { useState } from "react";
import useStore from "../store/useStore";
import { getContract, explorerTxLink, contractData } from "../hooks/useContract";
import api from "../config/api";

export default function BuyModal({ listing, onClose }) {
  const { walletAddress, addToast, addToHistory, removeListing } = useStore();
  const [loading, setLoading] = useState(false);
  const [txState, setTxState] = useState("idle");

  if (!listing) return null;

  const total = (parseFloat(listing.amount_kwh) * parseFloat(listing.price_per_kwh_matic)).toFixed(4);
  const shortSeller = listing.seller_address
    ? listing.seller_address.slice(0, 6) + "..." + listing.seller_address.slice(-4)
    : "Unknown";

  const handleBuy = async () => {
    if (loading) return;
    if (!walletAddress) { addToast({ type: "error", title: "Not Connected", message: "Connect your wallet first." }); return; }
    if (listing.blockchain_id === undefined || listing.blockchain_id === null) {
      addToast({ type: "error", title: "Invalid Listing", message: "This listing has no on-chain ID." }); return;
    }
    setLoading(true);
    setTxState("pending");
    try {
      const contract = await getContract();
      const totalPrice = await contract.calculateTotalPrice(listing.blockchain_id);
      addToast({ type: "info", title: "MetaMask Opening", message: "Confirm the transaction in MetaMask..." });
      const tx = await contract.buyEnergy(listing.blockchain_id, { value: totalPrice });
      addToast({ type: "info", title: "Transaction Sent", message: "Hash: " + tx.hash.slice(0, 10) + "... awaiting confirmation", duration: 8000 });
      const receipt = await tx.wait(1);
      setTxState("confirmed");

      addToHistory({
        id: Date.now(),
        trade_type: "bought",
        amount_kwh: listing.amount_kwh,
        total_paid_matic: total,
        status: "completed",
        created_at: new Date().toISOString(),
        tx_hash: receipt.hash,
      });

      removeListing(listing.blockchain_id);

      try {
        const token = localStorage.getItem("jwt_token");
        await api.post("/history", {
          txHash: receipt.hash,
          blockchainListingId: listing.blockchain_id,
          sellerAddress: listing.seller_address,
          amountKwh: listing.amount_kwh,
          pricePerKwhMatic: listing.price_per_kwh_matic,
          totalPaidMatic: total,
        }, { headers: { Authorization: "Bearer " + token } });
      } catch {}

      addToast({ type: "success", title: "Purchase Confirmed!", message: parseFloat(listing.amount_kwh).toFixed(3) + " kWh bought for " + total + " MATIC", duration: 8000 });
      addToast({ type: "info", title: "View on Polygonscan", message: explorerTxLink(receipt.hash), duration: 12000 });
      onClose();
    } catch (err) {
      setTxState("error");
      if (err.code === 4001 || err.code === "ACTION_REJECTED") {
        addToast({ type: "warning", title: "Rejected", message: "Transaction rejected in MetaMask." });
      } else {
        addToast({ type: "error", title: "Transaction Failed", message: err.reason || err.shortMessage || err.message || "Unknown error", duration: 8000 });
      }
    } finally {
      setLoading(false);
    }
  };

  const btnLabel = loading
    ? (txState === "pending" ? "Waiting for MetaMask..." : "Processing...")
    : (txState === "error" ? "Retry Payment" : "Pay via MetaMask");

  return (
    <div className="overlay" onClick={loading ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Confirm Purchase</div>
          <button onClick={loading ? undefined : onClose} disabled={loading}
            style={{ background: "none", border: "none", color: "var(--sub)", fontSize: 18, cursor: loading ? "not-allowed" : "pointer", padding: "2px 6px", borderRadius: 5, lineHeight: 1 }}>
            x
          </button>
        </div>

        <div className="crow"><span className="ck">Seller</span><span className="cv">{listing.seller_name || shortSeller}</span></div>
        <div className="crow"><span className="ck">Energy</span><span className="cv">{parseFloat(listing.amount_kwh).toFixed(3)} kWh</span></div>
        <div className="crow"><span className="ck">Rate</span><span className="cv">{parseFloat(listing.price_per_kwh_matic).toFixed(6)} MATIC/kWh</span></div>
        <div className="crow"><span className="ck">Total</span><span className="cv" style={{ color: "var(--blue)" }}>{total} MATIC</span></div>
        <div className="crow"><span className="ck">Network</span><span className="cv">Polygon Amoy</span></div>

        {!contractData.address && (
          <div style={{ marginTop: 12, padding: "10px 14px", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, fontSize: 12, color: "var(--red)" }}>
            Contract not deployed. Run: cd contracts and npm run deploy:amoy
          </div>
        )}

        <div style={{ display: "flex", gap: 9, marginTop: 18 }}>
          <button className="btn btn-ghost btn-full" onClick={loading ? undefined : onClose} disabled={loading}>Cancel</button>
          <button className="btn btn-blue btn-full" onClick={handleBuy} disabled={loading || !contractData.address}
            style={{ opacity: loading ? 0.7 : 1 }}>
            {btnLabel}
          </button>
        </div>

        {loading && (
          <div style={{ marginTop: 10, fontSize: 11, color: "var(--muted)", textAlign: "center" }}>
            Do not close this window while the transaction is pending.
          </div>
        )}
      </div>
    </div>
  );
}
