/// <reference types="vitest" />

import { describe, it, expect, beforeEach, vi } from "vitest";
import { ingest } from "./ingest";
import type { Env } from "../env";
import type { UsageEventPayload } from "@ghost-ledger/messaging";
import { resolveCanonicalHour } from "../services/canonical";
import { deriveDemoAddress } from "../utils/addresses";
import type {
  DurableObjectNamespace,
  DurableObjectId,
  DurableObjectStub,
} from "cloudflare:workers";

const { insertRawLog, appendUiEvent, findLicense } = vi.hoisted(() => ({
  insertRawLog: vi.fn(),
  appendUiEvent: vi.fn(),
  findLicense: vi.fn(),
}));

vi.mock("../db", () => ({
  insertRawLog,
  appendUiEvent,
  findLicense,
}));

function createEnv(overrides: Partial<Env> = {}): Env {
  const queueStub = () => ({
    send: vi.fn(),
    dispatchBatch: vi.fn(),
  });

  const env: Env = {
    DB: {} as unknown as D1Database,
    USAGE_EVENTS: queueStub() as unknown as Queue<UsageEventPayload>,
    XRPL_JOBS: queueStub() as unknown as Queue<any>,
    HOUR_AGGREGATOR: {
      idFromName: vi.fn(),
      idFromString: vi.fn(),
      newUniqueId: vi.fn(),
      get: vi.fn(() => ({ fetch: vi.fn() }) as DurableObjectStub),
    } as unknown as DurableObjectNamespace<any>,
    CANONICAL_WINDOW_SECONDS: "3600",
    XRPL_RPC_URL: "https://xrpl.test",
    XRPL_NETWORK: "testnet",
    XRPL_HOT_WALLET_SEED: "shsXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    PAYCHAN_SETTLE_DELAY: "120",
    ...overrides,
  };

  return env;
}

describe("ingest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stores raw logs, enqueues processing, and returns canonical metadata", async () => {
    const env = createEnv();
    findLicense.mockResolvedValue({ id: "license-1", xpub: "xpub-1" });
    const timestampMs = Date.parse("2024-01-01T05:15:00Z");
    const request = new Request("https://local/ingest/logs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        licenseId: "license-1",
        licenserId: "user-55",
        seconds: 42,
        timestamp: timestampMs,
      }),
    });

    const nowSeconds = Math.floor(timestampMs / 1000);
    const window = resolveCanonicalHour(env, nowSeconds);
    const expectedAddress = await deriveDemoAddress(
      "xpub-1",
      "license-1",
      window.startedAt,
    );
    const expectedPayload: UsageEventPayload = {
      licenseId: "license-1",
      licenserId: "user-55",
      canonicalHour: window.label,
      derivedAddress: expectedAddress,
      seconds: 42,
      timestamp: timestampMs,
    };

    const response = await ingest(request, env);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      status: "accepted",
      canonicalHour: window.label,
      derivedAddress: expectedAddress,
    });
    expect(insertRawLog).toHaveBeenCalledWith(env, expectedPayload, nowSeconds);
    expect((env.USAGE_EVENTS as any).send).toHaveBeenCalledWith(
      expectedPayload,
    );
    expect(appendUiEvent).toHaveBeenCalledWith(env, "raw", expectedPayload);
  });

  it("rejects invalid payloads without touching downstream systems", async () => {
    const env = createEnv();
    findLicense.mockResolvedValue(null);
    const request = new Request("https://local/ingest/logs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ licenserId: "user-1", seconds: 10 }),
    });

    const response = await ingest(request, env);
    expect(response.status).toBe(400);
    expect(insertRawLog).not.toHaveBeenCalled();
    expect((env.USAGE_EVENTS as any).send).not.toHaveBeenCalled();
    expect(appendUiEvent).not.toHaveBeenCalled();
  });

  it("rejects when license is missing", async () => {
    const env = createEnv();
    findLicense.mockResolvedValue(null);
    const request = new Request("https://local/ingest/logs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        licenseId: "missing",
        licenserId: "user-1",
        seconds: 5,
      }),
    });
    const response = await ingest(request, env);
    expect(response.status).toBe(400);
    expect(insertRawLog).not.toHaveBeenCalled();
  });
});
