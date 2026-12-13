import { useState, useCallback, useEffect } from "react";
import { ethers } from "ethers";
import useStore from "../store/useStore";
import api from "../config/api";
import { getAmoyProvider, AMOY_CHAIN_ID } from "./useContract";

export function useWallet() {
  const { setWallet, setAuth, logout, addToast, walletAddress, isConnected } = useStore();
  const [isConnecting, setIsConnecting] = useState(false);

  // ─── Authenticate wallet address with backend ─────────────────
  const authenticateWithBackend = useCallback(async (address, provider) => {
    try {
      const nonceRes = await api.get(`/auth/nonce/${address}`);
      const { message } = nonceRes.data;
      const signer = await provider.getSigner();
      const signature = await signer.signMessage(message);
      const loginRes = await api.post("/auth/login", { walletAddress: address, signature });
      useStore.getState().setAuth(loginRes.data.token, loginRes.data.user);
      return true;
    } catch {
      return false;
    }
  }, []);

  // ─── Connect wallet ───────────────────────────────────────────
  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      addToast({ type: "error", title: "MetaMask Required", message: "Please install MetaMask to use this platform." });
      return;
    }
    setIsConnecting(true);
    try {
      // Request accounts first, then switch network
      await window.ethereum.request({ method: "eth_requestAccounts" });
      const provider = await getAmoyProvider();
      const accounts = await provider.listAccounts();
      const address = accounts[0].address.toLowerCase();

      // Set wallet immediately with placeholder balance to unblock auth
      setWallet(address, "0.0000");

      // Fetch balance separately — failure must not block login
      provider.getBalance(address).then(bal => {
        useStore.getState().setWallet(address, parseFloat(ethers.formatEther(bal)).toFixed(4));
      }).catch(() => {});

      const authed = await authenticateWithBackend(address, provider);
      if (authed) {
        addToast({ type: "success", title: "Wallet Connected", message: `${address.slice(0, 6)}...${address.slice(-4)} on Polygon Amoy` });
      } else {
        addToast({ type: "warning", title: "Wallet Connected", message: "Connected but backend auth failed. Some features may be limited." });
      }
    } catch (err) {
      console.error("Wallet connection error:", err);
      if (err.code === 4001) {
        addToast({ type: "warning", title: "Cancelled", message: "Wallet connection rejected." });
      } else if (err.code === -32002) {
        addToast({ type: "error", title: "Already Processing", message: "MetaMask is already processing a request. Please wait." });
      } else if (err.message?.includes("Unsupported chain")) {
        addToast({ type: "error", title: "Network Error", message: "Failed to switch to Polygon Amoy. Please add it manually." });
      } else if (err.message?.includes("429") || err.status === 429) {
        addToast({ type: "error", title: "RPC Rate Limited", message: "Too many requests. Please wait a moment and try again." });
      } else {
        addToast({ type: "error", title: "Connection Failed", message: err.message || "Failed to connect wallet." });
      }
    } finally {
      setIsConnecting(false);
    }
  }, [setWallet, setAuth, addToast, authenticateWithBackend]);

  // ─── Disconnect ───────────────────────────────────────────────
  const disconnectWallet = useCallback(() => {
    logout();
    addToast({ type: "success", title: "Disconnected", message: "Wallet disconnected." });
  }, [logout, addToast]);

  // ─── Refresh balance ──────────────────────────────────────────
  const refreshBalance = useCallback(async () => {
    const addr = useStore.getState().walletAddress;
    if (!window.ethereum || !addr) return;
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const balance = await provider.getBalance(addr);
      useStore.getState().setWallet(addr, parseFloat(ethers.formatEther(balance)).toFixed(4));
    } catch {}
  }, []);

  // ─── MetaMask event listeners ─────────────────────────────────
  useEffect(() => {
    if (!window.ethereum) return;

    const handleAccountsChanged = async (accounts) => {
      if (accounts.length === 0) {
        // User disconnected all accounts
        useStore.getState().logout();
        addToast({ type: "warning", title: "Wallet Disconnected", message: "No accounts found in MetaMask." });
      } else {
        const newAddress = accounts[0].toLowerCase();
        const currentAddress = useStore.getState().walletAddress;
        if (newAddress !== currentAddress && useStore.getState().isConnected) {
          // Account switched — re-auth
          try {
            const provider = await getAmoyProvider();
            const balance = await provider.getBalance(newAddress);
            useStore.getState().setWallet(newAddress, parseFloat(ethers.formatEther(balance)).toFixed(4));
            await authenticateWithBackend(newAddress, provider);
            addToast({ type: "info", title: "Account Switched", message: `Now using ${newAddress.slice(0, 6)}...${newAddress.slice(-4)}` });
          } catch {}
        }
      }
    };

    const handleChainChanged = (chainIdHex) => {
      const chainId = BigInt(chainIdHex);
      if (chainId !== AMOY_CHAIN_ID && useStore.getState().isConnected) {
        addToast({
          type: "error",
          title: "Wrong Network",
          message: "Please switch back to Polygon Amoy Testnet.",
          duration: 6000,
        });
      } else if (chainId === AMOY_CHAIN_ID && useStore.getState().isConnected) {
        addToast({ type: "success", title: "Network OK", message: "Connected to Polygon Amoy." });
        refreshBalance();
      }
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, [addToast, authenticateWithBackend, refreshBalance]);

  return { connectWallet, disconnectWallet, refreshBalance, isConnecting };
}
