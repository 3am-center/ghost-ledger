import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { generateMnemonic, mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { HDKey } from "@scure/bip32";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { api } from "../lib/api";
import { useDashboardStore } from "../state/useDashboardStore";
import { sha256 } from "../utils/sha256";

const XRPL_ACCOUNT_PATH = "m/44'/144'/0'/0/0";
const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BROWSER_WALLET_STORAGE_KEY = "ghost-ledger:browser-wallet";

type BrowserWallet = {
  classicAddress: string;
  mnemonic: string;
  xpub: string;
};

function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const digits = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      const value = digits[i] * 256 + carry;
      digits[i] = value % 58;
      carry = Math.floor(value / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let result = digits
    .reverse()
    .map((digit) => BASE58_ALPHABET[digit])
    .join("");
  for (const byte of bytes) {
    if (byte === 0) {
      result = BASE58_ALPHABET[0] + result;
    } else {
      break;
    }
  }
  return result;
}

async function deriveClassicAddress(publicKey: Uint8Array): Promise<string> {
  const accountId = ripemd160(await sha256(publicKey));
  const payload = new Uint8Array(1 + accountId.length);
  payload[0] = 0x00;
  payload.set(accountId, 1);
  const checksumFull = await sha256(await sha256(payload));
  const checksum = checksumFull.slice(0, 4);
  const full = new Uint8Array(payload.length + checksum.length);
  full.set(payload);
  full.set(checksum, payload.length);
  return encodeBase58(full);
}

async function generateXrplSessionWallet() {
  const mnemonic = generateMnemonic(wordlist);
  const seed = mnemonicToSeedSync(mnemonic);
  const master = HDKey.fromMasterSeed(seed);
  const xpub = master.publicExtendedKey;
  if (!xpub) {
    throw new Error("Failed to derive XRPL xpub");
  }
  const accountNode = master.derive(XRPL_ACCOUNT_PATH);
  if (!accountNode.publicKey) {
    throw new Error("Failed to derive XRPL public key");
  }
  const classicAddress = await deriveClassicAddress(accountNode.publicKey);
  return {
    classicAddress,
    mnemonic,
    xpub,
  };
}

function loadBrowserWallet(): BrowserWallet | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(BROWSER_WALLET_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as BrowserWallet;
    if (parsed?.classicAddress && parsed?.mnemonic && parsed?.xpub) {
      return parsed;
    }
  } catch (error) {
    console.error("load browser wallet failed", error);
  }
  return null;
}

function persistBrowserWallet(wallet: BrowserWallet) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      BROWSER_WALLET_STORAGE_KEY,
      JSON.stringify(wallet),
    );
  } catch (error) {
    console.error("persist browser wallet failed", error);
  }
}

export function WalletPanel({ onRegister }: { onRegister?: () => void }) {
  const [licenseId, setLicenseId] = useState("demo-license");
  const [licenseeId, setLicenseeId] = useState("demo-licensee");
  const [generatedWallet, setGeneratedWallet] = useState<BrowserWallet | null>(
    () => (typeof window !== "undefined" ? loadBrowserWallet() : null),
  );
  const [xpub, setXpub] = useState(() => generatedWallet?.xpub ?? "xpub-demo");
  const queryClient = useQueryClient();
  const trackRegisteredWallet = useDashboardStore(
    (state) => state.trackRegisteredWallet,
  );
  const autoIngestTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );

  const stopAutoIngest = useCallback(() => {
    if (autoIngestTimerRef.current) {
      clearInterval(autoIngestTimerRef.current);
      autoIngestTimerRef.current = null;
    }
  }, []);

  const startAutoIngest = useCallback(
    (targetLicenseId: string, targetLicenseeId: string) => {
      stopAutoIngest();
      const stopAt = Date.now() + 10 * 60 * 1000;
      let sending = false;
      const tick = async () => {
        if (Date.now() >= stopAt) {
          stopAutoIngest();
          return;
        }
        if (sending) {
          return;
        }
        sending = true;
        try {
          await api.ingestLog({
            licenseId: targetLicenseId,
            LicenseeId: targetLicenseeId,
            seconds: 1,
          });
        } catch (error) {
          console.error("auto ingest failed", error);
        } finally {
          sending = false;
        }
      };
      void tick();
      autoIngestTimerRef.current = setInterval(() => {
        void tick();
      }, 1_000);
    },
    [stopAutoIngest],
  );

  useEffect(() => stopAutoIngest, [stopAutoIngest]);

  useEffect(() => {
    if (generatedWallet) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const wallet = await generateXrplSessionWallet();
        if (cancelled) {
          return;
        }
        setGeneratedWallet(wallet);
        setXpub(wallet.xpub);
        persistBrowserWallet(wallet);
      } catch (error) {
        console.error("session wallet generation failed", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [generatedWallet]);

  const walletQuery = useQuery({
    queryKey: ["wallet", licenseId],
    queryFn: async () => {
      if (!licenseId) {
        return undefined;
      }
      return api.fetchWallet(licenseId);
    },
    enabled: Boolean(licenseId),
  });

  useEffect(() => {
    if (walletQuery.data?.xpub && walletQuery.data.xpub !== xpub) {
      setXpub(walletQuery.data.xpub);
    }
  }, [walletQuery.data?.xpub]);

  const registerMutation = useMutation({
    mutationFn: () => api.registerWallet({ licenseId, xpub }),
    onSuccess: () => {
      onRegister?.();
      queryClient.invalidateQueries({ queryKey: ["wallet", licenseId] });
      trackRegisteredWallet({
        licenseId,
        LicenseeId: licenseeId,
        xpub,
        classicAddress: generatedWallet?.classicAddress,
      });
      startAutoIngest(licenseId, licenseeId);
    },
  });

  useEffect(() => {
    trackRegisteredWallet({
      licenseId,
      LicenseeId: licenseeId,
      xpub,
      classicAddress: generatedWallet?.classicAddress,
    });
  }, [
    generatedWallet?.classicAddress,
    licenseId,
    licenseeId,
    xpub,
    trackRegisteredWallet,
  ]);

  const demoMutation = useMutation({
    mutationFn: () => api.triggerDemo(),
  });

  const closeHourMutation = useMutation({
    mutationFn: () => api.closeHour({ loopback: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rollups"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
  });

  const busy = useMemo(
    () =>
      registerMutation.isPending ||
      closeHourMutation.isPending ||
      demoMutation.isPending,
    [
      registerMutation.isPending,
      closeHourMutation.isPending,
      demoMutation.isPending,
    ],
  );

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <header className="mb-4">
        <p className="text-xs uppercase tracking-widest text-slate-400">
          Controls
        </p>
        <h2 className="text-lg font-semibold text-white">Wallet & Device</h2>
      </header>
      <div className="mb-4 rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-slate-300">
        <p className="font-semibold text-sm text-white">Browser Wallet</p>
        <p className="mt-1 break-all text-[11px] uppercase tracking-wide text-slate-400">
          Classic Address
        </p>
        <p className="break-all text-white">
          {generatedWallet?.classicAddress ?? "Generating…"}
        </p>
        <p className="mt-2 break-all text-[11px] uppercase tracking-wide text-slate-400">
          Mnemonic
        </p>
        <p className="break-all text-white">
          {generatedWallet?.mnemonic ?? "Generating…"}
        </p>
        <p className="mt-2 break-all text-[11px] uppercase tracking-wide text-slate-400">
          xpub
        </p>
        <p className="break-all text-white">
          {generatedWallet?.xpub ?? "Generating…"}
        </p>
      </div>
      <div className="space-y-3 text-sm text-white">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-400">License ID</span>
          <input
            value={licenseId}
            onChange={(e) => setLicenseId(e.target.value)}
            className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-white"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-400">Licensee ID</span>
          <input
            value={licenseeId}
            onChange={(e) => setLicenseeId(e.target.value)}
            className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-white"
          />
        </label>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => registerMutation.mutate()}
          className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
        >
          {registerMutation.isPending ? "Saving…" : "Register Wallet"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => demoMutation.mutate()}
          className="rounded-xl border border-brand-500/40 bg-brand-500/10 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500/30 disabled:opacity-50"
        >
          Random Demo Burst
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => closeHourMutation.mutate()}
          className="rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:opacity-50"
        >
          Force Close Window
        </button>
      </div>
    </section>
  );
}
