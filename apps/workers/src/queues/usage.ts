import type { UsageEventPayload } from "@ghost-ledger/messaging";
import type { Env } from "../env";
import { upsertRollup, appendUiEvent } from "../db";
import { pushToAggregator } from "../services/aggregator";

export async function handleUsageBatch(
  batch: MessageBatch<UsageEventPayload>,
  env: Env,
) {
  for (const message of batch.messages) {
    const payload = message.body;
    await upsertRollup(env, payload);
    await pushToAggregator(env, payload);
    await appendUiEvent(env, "raw", { ...payload, queue: "usage-events" });
    message.ack();
  }
}
