import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { scheduled } from "./scheduler";
import type { Env } from "./env";
import { resolveCanonicalHour } from "./services/canonical";

const sealWindowsMock = vi.fn();
const fetchSealedMock = vi.fn();
const appendUiEventMock = vi.fn();
const markRollupQueuedMock = vi.fn();

vi.mock("./db", () => ({
  sealWindows: (...args: any[]) => sealWindowsMock(...args),
  fetchSealed: (...args: any[]) => fetchSealedMock(...args),
  appendUiEvent: (...args: any[]) => appendUiEventMock(...args),
  markRollupQueued: (...args: any[]) => markRollupQueuedMock(...args),
}));

describe("scheduled", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-01T01:30:00Z"));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("seals the previous canonical window and enqueues XRPL jobs", async () => {
    const env: Env = {
      DB: {} as unknown as D1Database,
      USAGE_EVENTS: {} as Queue<any>,
      XRPL_JOBS: { send: vi.fn() } as any,
      HOUR_AGGREGATOR: {} as DurableObjectNamespace<any>,
      CANONICAL_WINDOW_SECONDS: "3600",
      XRPL_RPC_URL: "https://rpc",
      XRPL_NETWORK: "devnet",
      XRPL_HOT_WALLET_SEED: "shs",
      PAYCHAN_SETTLE_DELAY: "60",
    };

    const sealedRows = [
      {
        license_id: "license-1",
        licenser_id: "user-1",
        canonical_hour: "2024-01-01T00:00:00.000Z",
        derived_address: "rAddr1",
        total_seconds: 120,
      },
    ];

    fetchSealedMock.mockResolvedValue({ results: sealedRows });

    await scheduled({} as ScheduledController, env);

    const nowSeconds = Math.floor(Date.now() / 1000);
    const windowSize = Number(env.CANONICAL_WINDOW_SECONDS);
    const expectedWindow = resolveCanonicalHour(env, nowSeconds - windowSize);

    expect(sealWindowsMock).toHaveBeenCalledWith(env, expectedWindow.label);
    expect(env.XRPL_JOBS.send).toHaveBeenCalledWith({
      canonicalHour: "2024-01-01T00:00:00.000Z",
      licenseId: "license-1",
      licenserId: "user-1",
      derivedAddress: "rAddr1",
      totalSeconds: 120,
      memo: "user-1:rAddr1",
    });
    expect(markRollupQueuedMock).toHaveBeenCalledTimes(1);
    expect(appendUiEventMock).toHaveBeenCalledWith(env, "hourly", {
      canonicalHour: "2024-01-01T00:00:00.000Z",
      licenseId: "license-1",
      licenserId: "user-1",
      derivedAddress: "rAddr1",
      totalSeconds: 120,
      memo: "user-1:rAddr1",
    });
  });
});
