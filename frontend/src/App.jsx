import React from "react";
import useStore from "./store/useStore";
import Navbar from "./components/Navbar";
import TickerBar from "./components/TickerBar";
import ToastContainer from "./components/ToastContainer";
import LoginPage from "./pages/LoginPage";
import MarketplacePage from "./pages/MarketplacePage";
import SellEnergyPage from "./pages/SellEnergyPage";
import DashboardPage from "./pages/DashboardPage";
import HistoryPage from "./pages/HistoryPage";
import AuctionPage from "./pages/AuctionPage";
import { useWebSocket } from "./hooks/useWebSocket";
import { useContractEvents } from "./hooks/useContractEvents";
import { useWallet } from "./hooks/useWallet";

export default function App() {
  const { isConnected, activeTab } = useStore();
  useWebSocket();
  useContractEvents();
  useWallet();

  if (!isConnected) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <TickerBar />
      <Navbar />
      <div className="page">
        {activeTab === "marketplace" && <MarketplacePage />}
        {activeTab === "sell"        && <SellEnergyPage />}
        {activeTab === "dashboard"   && <DashboardPage />}
        {activeTab === "history"     && <HistoryPage />}
        {activeTab === "auction"     && <AuctionPage />}
      </div>
      <ToastContainer />
    </div>
  );
}
