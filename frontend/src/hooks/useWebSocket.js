import { useEffect, useRef } from "react";
import useStore from "../store/useStore";
import { WS_URL } from "../config/api";

export function useWebSocket() {
  const wsRef = useRef(null);
  const { isConnected, addListing, removeListing, addToHistory, addToast, setMeterData } = useStore();

  useEffect(() => {
    if (!isConnected) return;

    function connect() {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log("WebSocket connected");
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          handleMessage(msg);
        } catch (e) {}
      };

      ws.onclose = () => {
        setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    function handleMessage(msg) {
      switch (msg.type) {
        case "NEW_LISTING":
          addListing(msg.data);
          addToast({ type: "success", title: "New Listing", message: `${msg.data.amount_kwh} kWh listed at ${msg.data.price_per_kwh_matic} MATIC/kWh` });
          break;
        case "TRADE_COMPLETED":
          removeListing(msg.data.listingId);
          addToast({ type: "success", title: "Trade Completed", message: `${msg.data.amountKwh} kWh traded for ${msg.data.totalPaidMatic} MATIC` });
          break;
        case "LISTING_CANCELLED":
          removeListing(msg.data.id);
          break;
        case "METER_UPDATE":
          setMeterData(msg.data);
          break;
        default:
          break;
      }
    }

    connect();

    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [isConnected]);
}
