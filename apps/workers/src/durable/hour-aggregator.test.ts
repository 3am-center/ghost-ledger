import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsageEventPayload } from "@ghost-ledger/messaging";
import type { Env } from "../env";
import type { DurableObjectState } from "cloudflare:workers";

vi.mock("cloudflare:workers", () => {
  class DurableObject<TEnv = unknown> {
    ctx: DurableObjectState;
    env: TEnv;
    constructor(state: DurableObjectState, env: TEnv) {
      this.ctx = state;
      this.env = env;
    }
  }
  return { DurableObject };
});

import { HourAggregator } from "./hour-aggregator";

type StorageMock = {
  get: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
  list: ReturnType<typeof vi.fn>;
  deleteAll: ReturnType<typeof vi.fn>;
  getAlarm: ReturnType<typeof vi.fn>;
  setAlarm: ReturnType<typeof vi.fn>;
};

function createState(overrides: Partial<StorageMock> = {}) {
  const storage: StorageMock = {
    get: vi.fn().mockResolvedValue(0),
    put: vi.fn().mockResolvedValue(undefined),
    list: vi.fn().mockResolvedValue(new Map()),
    deleteAll: vi.fn().mockResolvedValue(undefined),
    getAlarm: vi.fn().mockResolvedValue(null),
    setAlarm: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as StorageMock;

  const state = {
    storage,
    blockConcurrencyWhile: (cb: () => Promise<void>) => cb(),
  } as unknown as DurableObjectState;

  const env = {} as Env;
  const aggregator = new HourAggregator(state, env);
  return { aggregator, storage };
}

describe("HourAggregator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accumulates usage seconds per composite key", async () => {
    const { aggregator, storage } = createState({
      get: vi.fn().mockResolvedValue(10),
    });

    const payload: UsageEventPayload = {
      licenseId: "license-1",
      licenserId: "user-1",
      canonicalHour: "2024-01-01T00:00:00.000Z",
      derivedAddress: "rAddr",
      seconds: 15,
    };

    const request = new Request("https://hour/usage", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const response = await aggregator.fetch(request);
    const body = await response.json();

    const key = JSON.stringify({
      licenseId: "license-1",
      licenserId: "user-1",
      canonicalHour: "2024-01-01T00:00:00.000Z",
      derivedAddress: "rAddr",
    });
    expect(storage.get).toHaveBeenCalledWith(key);
    expect(storage.put).toHaveBeenCalledWith(key, 25);
    expect(body).toEqual({ ...payload, totalSeconds: 25 });
  });

  it("flushes counters and clears storage", async () => {
    const listData = new Map<string, number>([
      [
        JSON.stringify({
          licenseId: "license-1",
          licenserId: "user-1",
          canonicalHour: "2024-01-01T00:00:00.000Z",
          derivedAddress: "rAddr",
        }),
        45,
      ],
    ]);
    const deleteAll = vi.fn().mockResolvedValue(undefined);
    const { aggregator, storage } = createState({
      list: vi.fn().mockResolvedValue(listData),
      deleteAll,
    });

    const request = new Request("https://hour/flush", { method: "POST" });
    const response = await aggregator.fetch(request);
    const body = await response.json();

    expect(body).toEqual([
      {
        licenseId: "license-1",
        licenserId: "user-1",
        canonicalHour: "2024-01-01T00:00:00.000Z",
        derivedAddress: "rAddr",
        seconds: 45,
        totalSeconds: 45,
      },
    ]);
    expect(deleteAll).toHaveBeenCalled();
  });

  it("alarm stores snapshot when counters exist", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-01T00:00:00Z"));
    const entries = new Map<string, number>([["k", 5]]);
    const setAlarm = vi.fn().mockResolvedValue(undefined);
    const { aggregator, storage } = createState({
      list: vi.fn().mockResolvedValue(entries),
      setAlarm,
    });

    await aggregator.alarm();

    expect(storage.put).toHaveBeenCalledWith(
      "latestFlush",
      Array.from(entries.entries()),
    );
    expect(storage.deleteAll).toHaveBeenCalled();
    expect(setAlarm).toHaveBeenCalledWith(Date.now() + 60_000);
    vi.useRealTimers();
  });
});
