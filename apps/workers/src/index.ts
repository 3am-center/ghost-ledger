import { Hono } from "hono";
import type { Env } from "./env";
import { ingest } from "./routes/ingest";
import { triggerDemo } from "./routes/demo";
import { closeHour } from "./routes/admin";
import {
  getRollups,
  getTransactions,
  getWallet,
  registerWallet,
  streamHourlies,
  streamRaw,
} from "./routes/ui";
import { handleUsageBatch } from "./queues/usage";
import { handleXrplBatch } from "./queues/xrpl";
import { scheduled as scheduledHandler } from "./scheduler";
import { serverError } from "./utils/responses";
import type {
  UsageEventPayload,
  XrplJobPayload,
} from "@ghost-ledger/messaging";

const app = new Hono<{ Bindings: Env }>();

app.post("/ingest/logs", (c) => ingest(c.req.raw, c.env));
app.post("/demo/device", (c) => triggerDemo(c.req.raw, c.env));
app.post("/admin/close-hour", (c) => closeHour(c.req.raw, c.env));
app.get("/stream/raw", (c) => streamRaw(c.req.raw, c.env));
app.get("/stream/hourly", (c) => streamHourlies(c.req.raw, c.env));
app.get("/api/rollups", (c) => getRollups(c.req.raw, c.env));
app.get("/api/transactions", (c) => getTransactions(c.req.raw, c.env));
app.get("/api/wallet", (c) => getWallet(c.req.raw, c.env));
app.post("/wallets", (c) => registerWallet(c.req.raw, c.env));

app.notFound(() => new Response("Not found", { status: 404 }));

export { HourAggregator } from "./durable/hour-aggregator";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    console.log(`[fetch] ${request.method} ${request.url}`);
    try {
      const response = await app.fetch(request, env, ctx);
      console.log(`[fetch] Response status: ${response?.status}`);
      return response || new Response("Not found", { status: 404 });
    } catch (e) {
      console.error(`[fetch] Error:`, e);
      return serverError(e);
    }
  },
  async queue(
    batch: MessageBatch<UsageEventPayload | XrplJobPayload>,
    env: Env,
  ) {
    if (batch.queue === "usage-events") {
      await handleUsageBatch(batch as MessageBatch<UsageEventPayload>, env);
      return;
    }
    if (batch.queue === "xrpl-jobs") {
      await handleXrplBatch(batch as MessageBatch<XrplJobPayload>, env);
      return;
    }
    console.warn("Unhandled queue", batch.queue);
  },
  scheduled: scheduledHandler,
};
