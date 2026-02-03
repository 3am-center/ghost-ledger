import { z } from "zod";
import type { Env } from "../env";
import { badRequest, json, serverError } from "../utils/responses";
import { resolveCanonicalHour } from "../services/canonical";
import { deriveDemoAddress } from "../utils/addresses";
import type { UsageEventPayload } from "@ghost-ledger/messaging";
import { insertRawLog, appendUiEvent, findLicense } from "../db";

const ingestSchema = z.object({
  licenseId: z.string().min(1),
  licenserId: z.string().min(1),
  seconds: z.number().int().positive().max(60),
  timestamp: z.number().int().positive().optional(),
});

export async function ingest(request: Request, env: Env): Promise<Response> {
  try {
    const body = ingestSchema.parse(await request.json());
    const nowSeconds = Math.floor((body.timestamp ?? Date.now()) / 1000);
    const window = resolveCanonicalHour(env, nowSeconds);
    const license = await findLicense(env, body.licenseId);
    if (!license) {
      return badRequest("license not registered");
    }
    const derivedAddress = await deriveDemoAddress(
      license.xpub,
      body.licenseId,
      window.startedAt,
    );
    const eventTimestamp = body.timestamp ?? Date.now();
    const payload: UsageEventPayload = {
      licenseId: body.licenseId,
      licenserId: body.licenserId,
      canonicalHour: window.label,
      derivedAddress,
      seconds: body.seconds,
      timestamp: eventTimestamp,
    };
    await insertRawLog(env, payload, nowSeconds);
    await env.USAGE_EVENTS.send(payload);
    await appendUiEvent(env, "raw", payload);
    return json({
      status: "accepted",
      canonicalHour: window.label,
      derivedAddress,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return badRequest(error.message);
    }
    return serverError(error);
  }
}
