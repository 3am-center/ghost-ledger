export type RollupRow = {
  id: number;
  license_id: string;
  licenser_id: string;
  canonical_hour: string;
  derived_address: string;
  total_seconds: number;
  status: string;
  last_tx_hash?: string | null;
};

export type TransactionRow = {
  id: number;
  canonical_hour: string;
  tx_type: string;
  payload: string;
  hash: string;
  status: string;
};

export type WalletRecord = {
  licenseId: string;
  xpub: string;
  createdAt: number | null;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }
  return res.json() as Promise<T>;
}

export const api = {
  ingestLog: (body: {
    licenseId: string;
    licenserId: string;
    seconds: number;
  }) => request("/ingest/logs", { method: "POST", body: JSON.stringify(body) }),
  triggerDemo: () => request("/demo/device", { method: "POST", body: "{}" }),
  registerWallet: (body: { licenseId: string; xpub: string }) =>
    request("/wallets", { method: "POST", body: JSON.stringify(body) }),
  closeHour: (options?: { cutoffHour?: string; loopback?: boolean }) =>
    request("/admin/close-hour", {
      method: "POST",
      body: JSON.stringify({
        cutoffHour: options?.cutoffHour,
        loopback: options?.loopback,
      }),
    }),
  fetchRollups: (canonicalHour?: string) => {
    const params = canonicalHour
      ? `?canonicalHour=${encodeURIComponent(canonicalHour)}`
      : "";
    return request<RollupRow[]>("/api/rollups" + params);
  },
  fetchTransactions: () => request<TransactionRow[]>("/api/transactions"),
  fetchWallet: async (licenseId: string) => {
    const res = await fetch(
      `/api/wallet?licenseId=${encodeURIComponent(licenseId)}`,
    );
    if (res.status === 404) {
      return undefined;
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text);
    }
    return (await res.json()) as WalletRecord;
  },
};
