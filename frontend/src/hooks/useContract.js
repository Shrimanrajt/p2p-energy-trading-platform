/**
 * useContract.js
 * ─────────────────────────────────────────────────────────────
 * Shared helper that returns an ethers.js Contract instance
 * connected to the signer, after verifying:
 *   1. MetaMask is installed
 *   2. Wallet is connected
 *   3. Network is Polygon Amoy (chainId 80002)
 *   4. CONTRACT_ADDRESS is set in contract.json
 *
 * Throws a descriptive Error on any failure so callers can
 * surface it directly in a toast.
 * ─────────────────────────────────────────────────────────────
 */
import { ethers } from "ethers";

// ─── CONTRACT CONFIG ──────────────────────────────────────────
// After deploying EnergyMarketplace.sol, paste the address here
// OR run: cd contracts && npm run deploy:amoy
// The deploy script auto-populates this file.
import contractData from "../config/contract.json";

export const AMOY_CHAIN_ID = 80002n;
export const AMOY_CHAIN_ID_HEX = "0x13882";
export const EXPLORER_BASE = "https://amoy.polygonscan.com";

/**
 * Ensures MetaMask is on Polygon Amoy, switching/adding if needed.
 * @returns {ethers.BrowserProvider}
 */
export async function getAmoyProvider() {
  if (!window.ethereum) {
    throw new Error("MetaMask not installed. Please install MetaMask to continue.");
  }

  const provider = new ethers.BrowserProvider(window.ethereum);
  const network = await provider.getNetwork();

  if (network.chainId !== AMOY_CHAIN_ID) {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: AMOY_CHAIN_ID_HEX }],
      });
    } catch (switchErr) {
      if (switchErr.code === 4902) {
        // Chain not added yet — add it
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: AMOY_CHAIN_ID_HEX,
            chainName: "Polygon Amoy Testnet",
            nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
            rpcUrls: ["https://rpc-amoy.polygon.technology/", "https://polygon-amoy.blockpi.network/v1/rpc/public"],
            blockExplorerUrls: [`${EXPLORER_BASE}/`],
          }],
        });
      } else if (switchErr.code === 4001) {
        throw new Error("Network switch rejected. Please switch to Polygon Amoy in MetaMask.");
      } else {
        throw switchErr;
      }
    }
    // Re-create provider after switch
    return new ethers.BrowserProvider(window.ethereum);
  }

  return provider;
}

/**
 * Returns a signer-connected EnergyMarketplace contract instance.
 * Throws if contract address is not configured.
 */
export async function getContract() {
  if (!contractData.address) {
    throw new Error(
      "Contract not deployed yet. Run: cd contracts && npm run deploy:amoy\n" +
      "Then paste the address into frontend/src/config/contract.json"
    );
  }

  const provider = await getAmoyProvider();
  const signer = await provider.getSigner();

  return new ethers.Contract(contractData.address, contractData.abi, signer);
}

/**
 * Returns a read-only (provider) contract instance for event listening.
 * Does NOT require a signer.
 */
export async function getReadOnlyContract() {
  if (!contractData.address) return null;

  const provider = await getAmoyProvider();
  return new ethers.Contract(contractData.address, contractData.abi, provider);
}

/**
 * Formats a tx hash as a Polygonscan explorer link.
 */
export function explorerTxLink(txHash) {
  return `${EXPLORER_BASE}/tx/${txHash}`;
}

/**
 * Formats an address as a Polygonscan explorer link.
 */
export function explorerAddressLink(address) {
  return `${EXPLORER_BASE}/address/${address}`;
}

export { contractData };
