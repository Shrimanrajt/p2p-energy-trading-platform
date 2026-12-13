/**
 * useContractEvents.js
 * ─────────────────────────────────────────────────────────────
 * Subscribes to on-chain EnergyMarketplace events via ethers.js
 * provider (read-only). Updates Zustand store in real time.
 *
 * Events listened:
 *   EnergyListed(id, seller, amount, price, timestamp)
 *   EnergyBought(id, buyer, seller, amount, totalPaid, timestamp)
 *   ListingCancelled(id, seller, timestamp)
 * ─────────────────────────────────────────────────────────────
 */
import { useEffect, useRef } from "react";
import { ethers } from "ethers";
import useStore from "../store/useStore";
import { contractData, EXPLORER_BASE } from "./useContract";

const AMOY_RPC = "https://rpc-amoy.polygon.technology/";

export function useContractEvents() {
  const { addListing, removeListing, addToHistory, addToast, walletAddress } = useStore();
  const contractRef = useRef(null);
  const providerRef = useRef(null);

  useEffect(() => {
    // Only attach if contract is deployed
    if (!contractData.address || !contractData.abi) return;

    let active = true;

    async function attach() {
      try {
        // Use a JsonRpcProvider (read-only) so we don't need MetaMask for listening
        const provider = new ethers.JsonRpcProvider(AMOY_RPC);
        providerRef.current = provider;

        const contract = new ethers.Contract(contractData.address, contractData.abi, provider);
        contractRef.current = contract;

        // ── EnergyListed ────────────────────────────────────────
        contract.on("EnergyListed", (id, seller, amount, price, timestamp) => {
          if (!active) return;
          const amountKwh = Number(amount) / 1000;
          const priceMatic = parseFloat(ethers.formatEther(price));
          const newListing = {
            blockchain_id: Number(id),
            seller_address: seller.toLowerCase(),
            amount_kwh: amountKwh,
            price_per_kwh_matic: priceMatic,
            total_price_matic: amountKwh * priceMatic,
            status: "active",
            filled_kwh: 0,
            created_at: new Date(Number(timestamp) * 1000).toISOString(),
          };
          addListing(newListing);
          // Only toast if it's not our own listing (we already toast on submit)
          const myAddr = useStore.getState().walletAddress;
          if (seller.toLowerCase() !== myAddr) {
            addToast({
              type: "success",
              title: "New Listing On-Chain",
              message: amountKwh.toFixed(3) + " kWh at " + priceMatic.toFixed(6) + " MATIC/kWh",
            });
          }
        });

        // ── EnergyBought ────────────────────────────────────────
        contract.on("EnergyBought", (id, buyer, seller, amount, totalPaid, timestamp) => {
          if (!active) return;
          const amountKwh = Number(amount) / 1000;
          const totalMatic = parseFloat(ethers.formatEther(totalPaid));
          const myAddr = useStore.getState().walletAddress;

          // Remove listing from marketplace
          removeListing(Number(id));

          // If current user is buyer or seller, add to history
          if (buyer.toLowerCase() === myAddr || seller.toLowerCase() === myAddr) {
            addToHistory({
              id: Date.now(),
              trade_type: buyer.toLowerCase() === myAddr ? "bought" : "sold",
              amount_kwh: amountKwh,
              total_paid_matic: totalMatic.toFixed(6),
              status: "completed",
              created_at: new Date(Number(timestamp) * 1000).toISOString(),
              tx_hash: null,
            });
          }

          // Toast for seller when their listing gets bought
          if (seller.toLowerCase() === myAddr) {
            addToast({
              type: "success",
              title: "Your Energy Was Sold!",
              message: amountKwh.toFixed(3) + " kWh sold for " + totalMatic.toFixed(6) + " MATIC",
              duration: 8000,
            });
          }
        });

        // ── ListingCancelled ────────────────────────────────────
        contract.on("ListingCancelled", (id, seller, timestamp) => {
          if (!active) return;
          removeListing(Number(id));
        });

      } catch (err) {
        // Provider connection failed — silently skip event listening
        console.warn("Contract event listener failed to attach:", err.message);
      }
    }

    attach();

    return () => {
      active = false;
      if (contractRef.current) {
        contractRef.current.removeAllListeners();
        contractRef.current = null;
      }
      if (providerRef.current) {
        providerRef.current.destroy();
        providerRef.current = null;
      }
    };
  }, [addListing, removeListing, addToHistory, addToast]);
}
