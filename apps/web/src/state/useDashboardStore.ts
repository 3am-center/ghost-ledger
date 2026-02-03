import { create } from "zustand";

export type RegisteredWallet = {
  licenseId: string;
  licenserId: string;
  xpub?: string;
  classicAddress?: string;
};

export type DashboardState = {
  canonicalHourFilter?: string;
  registeredWallets: RegisteredWallet[];
  setCanonicalHourFilter: (value?: string) => void;
  trackRegisteredWallet: (wallet: RegisteredWallet) => void;
};

export const useDashboardStore = create<DashboardState>((set) => ({
  canonicalHourFilter: undefined,
  registeredWallets: [],
  setCanonicalHourFilter: (value?: string) =>
    set({ canonicalHourFilter: value }),
  trackRegisteredWallet: (wallet) =>
    set((state) => ({
      registeredWallets: [
        ...state.registeredWallets.filter(
          (entry) =>
            !(
              entry.licenseId === wallet.licenseId &&
              entry.licenserId === wallet.licenserId
            ),
        ),
        wallet,
      ],
    })),
}));
