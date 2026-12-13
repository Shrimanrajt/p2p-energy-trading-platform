import React from "react";
import useStore from "../store/useStore";
import { useWallet } from "../hooks/useWallet";

export default function Navbar() {
  const { walletAddress, walletBalance, isConnected, activeTab, setActiveTab, user } = useStore();
  const { connectWallet, disconnectWallet, isConnecting } = useWallet();

  const tabs = [
    { id: "marketplace", icon: "◫", label: "Marketplace" },
    { id: "auction",    icon: "⚖", label: "Auction" },
    { id: "sell",        icon: "↗", label: "Sell Energy" },
    { id: "dashboard",  icon: "▣", label: "Dashboard" },
    { id: "history",    icon: "≡", label: "History" },
  ];

  const shortAddr = walletAddress
    ? walletAddress.slice(0, 6) + "..." + walletAddress.slice(-4)
    : "";

  return (
    <nav>
      <div className="logo" onClick={() => setActiveTab("marketplace")}>
        <div className="logo-box">⚡</div>
        <div>
          <div className="logo-name">EnergyChain</div>
          <div className="logo-sub">P2P Trading</div>
        </div>
      </div>

      <div className="nav-tabs">
        {tabs.map(t => (
          <button
            key={t.id}
            className={"ntab" + (activeTab === t.id ? " active" : "")}
            onClick={() => setActiveTab(t.id)}
          >
            <span style={{ fontSize: 13 }}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      <div className="nav-right">
        {isConnected && walletAddress && !walletAddress.startsWith("0xuser_") && (
          <div style={{ textAlign: "right" }}>
            <div className="wallet-addr">{shortAddr}</div>
            <div className="wallet-bal">{walletBalance} MATIC</div>
          </div>
        )}
        {isConnected && walletAddress && walletAddress.startsWith("0xuser_") && user?.username && (
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 12, color: "var(--green)" }}>
              {user.username}
            </div>
            <div className="wallet-bal">{user.role || "user"}</div>
          </div>
        )}
        {isConnected ? (
          <button className="disconnect-btn" onClick={disconnectWallet}>
            ↩ Disconnect
          </button>
        ) : (
          <button className="connect-btn" onClick={connectWallet} disabled={isConnecting}>
            {isConnecting ? "Connecting..." : "🦊 Connect Wallet"}
          </button>
        )}
      </div>
    </nav>
  );
}
