import type { XrplJobPayload } from "@ghost-ledger/messaging";
import type { Env } from "../env";
import { appendUiEvent, createXrplTransaction, markRollupPaid } from "../db";
import {
  createHotWalletContext,
  submitLicensePayment,
  type HotWalletContext,
} from "../services/xrpl";

export async function handleXrplBatch(
  batch: MessageBatch<XrplJobPayload>,
  env: Env,
) {
  if (batch.messages.length === 0) {
    return;
  }

  const context = await createHotWalletContext(env);
  for (const message of batch.messages) {
    const payload = message.body;
    try {
      const result = await runXrplJob(env, payload, context);
      await appendUiEvent(env, "xrpl", {
        ...payload,
        hash: result.hash,
        destination: result.destination,
        amount: result.amount,
        amountLabel: result.amountLabel,
        status: "payment-sent",
      });
      message.ack();
    } catch (error) {
      console.error("[XRPL] license payment failed", error);
      await appendUiEvent(env, "xrpl", {
        ...payload,
        status: "error",
        error: error instanceof Error ? error.message : "unknown failure",
      });
    }
  }
}

export async function runXrplJob(
  env: Env,
  payload: XrplJobPayload,
  context?: HotWalletContext,
) {
  const ctx = context ?? (await createHotWalletContext(env));
  const payment = await submitLicensePayment(env, payload, ctx);
  await createXrplTransaction(env, payload, payment.hash, "payment", "sent");
  await markRollupPaid(env, payload, payment.hash);
  return payment;
}
