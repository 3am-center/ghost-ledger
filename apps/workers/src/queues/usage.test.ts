import { describe, it, expect, beforeEach, vi } from "vitest";
import { handleUsageBatch } from "./usage";
import type { UsageEventPayload } from "@ghost-ledger/messaging";
import type { Env } from "../env";

const { upsertRollup, appendUiEvent } = vi.hoisted(() => ({
  upsertRollup: vi.fn(),
  appendUiEvent: vi.fn(),
}));
vi.mock("../db", () => ({
  upsertRollup,
  appendUiEvent,
}));

const { pushToAggregator } = vi.hoisted(() => ({
  pushToAggregator: vi.fn(),
}));
vi.mock("../services/aggregator", () => ({
  pushToAggregator,
}));

const basePayload: UsageEventPayload = {
  licenseId: "license-1",
  licenserId: "user-1",
  canonicalHour: "2024-01-01T00:00Z",
  derivedAddress: "rTest",
  seconds: 10,
};

function createEnv(): Env {
  return {
    DB: {} as unknown as D1Database,
    USAGE_EVENTS: {} as Queue<UsageEventPayload>,
    XRPL_JOBS: {} as Queue<any>,
    HOUR_AGGREGATOR: {} as DurableObjectNamespace<any>,
    CANONICAL_WINDOW_SECONDS: "3600",
    XRPL_RPC_URL: "https://rpc",
    XRPL_NETWORK: "devnet",
    XRPL_HOT_WALLET_SEED: "shs",
    PAYCHAN_SETTLE_DELAY: "60",
  } as Env;
}

function createBatch(
  payloads: UsageEventPayload[],
): MessageBatch<UsageEventPayload> {
  return {
    queue: "usage-events",
    messages: payloads.map((payload) => ({
      body: payload,
      ack: vi.fn(),
      retry: vi.fn(),
      timestamp: Date.now(),
      attempts: 0,
    })),
    retryAll: vi.fn(),
    ackAll: vi.fn(),
    queueKey: "usage-events",
  } as unknown as MessageBatch<UsageEventPayload>;
}

describe("handleUsageBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("processes every usage event and acks the messages", async () => {
    const env = createEnv();
    const payloads = [basePayload, { ...basePayload, licenserId: "user-2" }];
    const batch = createBatch(payloads);

    await handleUsageBatch(batch, env);

    expect(upsertRollup).toHaveBeenCalledTimes(2);
    expect(pushToAggregator).toHaveBeenCalledTimes(2);
    expect(appendUiEvent).toHaveBeenCalledTimes(2);
    for (const message of batch.messages) {
      expect(message.ack).toHaveBeenCalled();
    }
  });

  it("annotates ui events with queue metadata", async () => {
    const env = createEnv();
    const batch = createBatch([basePayload]);

    await handleUsageBatch(batch, env);

    expect(appendUiEvent).toHaveBeenCalledWith(env, "raw", {
      ...basePayload,
      queue: "usage-events",
    });
  });
});
