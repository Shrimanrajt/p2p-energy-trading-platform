import { create } from "zustand";
import { persist } from "zustand/middleware";

const useStore = create(
  persist(
    (set, get) => ({
      // Wallet state
      walletAddress: null,
      walletBalance: "0",
      isConnected: false,
      isConnecting: false,

      // Auth state
      token: null,
      user: null,

      // UI state
      activeTab: "marketplace",
      toasts: [],

      // Market data
      listings: [],
      myListings: [],
      history: [],
      dashboard: null,
      meterData: null,
      priceData: null,

      // Loading states
      loadingListings: false,
      loadingHistory: false,
      loadingDashboard: false,

      // Actions
      setWallet: (address, balance) =>
        set({ walletAddress: address, walletBalance: balance, isConnected: !!address }),

      setConnecting: (val) => set({ isConnecting: val }),

      setAuth: (token, user) => set({ token, user, isConnected: true }),

      logout: () =>
        set({
          walletAddress: null,
          walletBalance: "0",
          isConnected: false,
          token: null,
          user: null,
        }),

      setActiveTab: (tab) => set({ activeTab: tab }),

      setListings: (listings) => set({ listings }),
      setMyListings: (myListings) => set({ myListings }),
      setHistory: (history) => set({ history }),
      setDashboard: (dashboard) => set({ dashboard }),
      setMeterData: (meterData) => set({ meterData }),
      setPriceData: (priceData) => set({ priceData }),

      setLoadingListings: (val) => set({ loadingListings: val }),
      setLoadingHistory: (val) => set({ loadingHistory: val }),
      setLoadingDashboard: (val) => set({ loadingDashboard: val }),

      addListing: (listing) =>
        set((state) => ({ listings: [listing, ...state.listings] })),

      removeListing: (blockchainId) =>
        set((state) => ({
          listings: state.listings.filter((l) => l.blockchain_id !== blockchainId),
          myListings: state.myListings.filter((l) => l.blockchain_id !== blockchainId),
        })),

      addToHistory: (trade) =>
        set((state) => ({ history: [trade, ...state.history] })),

      // Toast notifications
      addToast: (toast) => {
        const id = Date.now();
        set((state) => ({
          toasts: [...state.toasts, { ...toast, id }],
        }));
        setTimeout(() => {
          set((state) => ({
            toasts: state.toasts.filter((t) => t.id !== id),
          }));
        }, toast.duration || 4000);
      },

      removeToast: (id) =>
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: "energy-trading-store",
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        activeTab: state.activeTab,
        isConnected: state.isConnected,
        walletAddress: state.walletAddress,
        walletBalance: state.walletBalance,
      }),
    }
  )
);

export default useStore;
