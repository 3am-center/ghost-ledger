import { z } from "zod";
import type { Env } from "../env";
import { json, badRequest, serverError } from "../utils/responses";
import {
  sealWindows,
  fetchSealed,
  markRollupQueued,
  appendUiEvent,
} from "../db";
import type { XrplJobPayload } from "@ghost-ledger/messaging";
import { runXrplJob } from "../queues/xrpl";

const closeSchema = z.object({
  cutoffHour: z.string().optional(),
  loopback: z.boolean().optional(),
});

export async function closeHour(request: Request, env: Env) {
  try {
    const body = closeSchema.parse(await request.json().catch(() => ({})));
    const cutoff = body.cutoffHour ?? new Date().toISOString();
    await sealWindows(env, cutoff);
    const sealed = await fetchSealed(env);
    const tokenSymbol = env.LICENSE_TOKEN_SYMBOL?.trim();
    const tokenIssuer = env.LICENSE_TOKEN_ISSUER?.trim();
    const tokenConfig =
      tokenSymbol && tokenIssuer
        ? { tokenSymbol, tokenIssuer }
        : ({} as const);
    const payloads: XrplJobPayload[] = (sealed.results ?? []).map(
      (row: any) => ({
        canonicalHour: String(row.canonical_hour),
        licenseId: String(row.license_id),
        licenserId: String(row.licenser_id),
        derivedAddress: String(row.derived_address),
        totalSeconds: Number(row.total_seconds),
        memo: `${row.licenser_id}:${row.derived_address}`,
        ...tokenConfig,
      }),
    );

    for (const payload of payloads) {
      await env.XRPL_JOBS.send(payload);
      await markRollupQueued(env, payload);
    }

    if (body.loopback && payloads.length > 0) {
      for (const payload of payloads) {
        try {
          const result = await runXrplJob(env, payload);
          await appendUiEvent(env, "xrpl", {
            ...payload,
            hash: result.hash,
            destination: result.destination,
            amount: result.amount,
            amountLabel: result.amountLabel,
            status: "payment-sent",
          });
        } catch (error) {
          console.error("[admin] loopback XRPL processing failed", error);
          await appendUiEvent(env, "xrpl", {
            ...payload,
            status: "error",
            error: error instanceof Error ? error.message : "unknown failure",
          });
          throw error;
        }
      }
    }

    return json({
      queued: payloads.length,
      loopbackProcessed: body.loopback ?? false,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return badRequest(error.message);
    }
    return serverError(error);
  }
}
