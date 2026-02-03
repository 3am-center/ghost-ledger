import { resolveCanonicalHour } from "./services/canonical";
import type { Env } from "./env";
import {
  sealWindows,
  fetchSealed,
  appendUiEvent,
  markRollupQueued,
} from "./db";

export async function scheduled(_controller: ScheduledController, env: Env) {
  const now = Math.floor(Date.now() / 1000);
  const lastWindow = resolveCanonicalHour(
    env,
    now - Number(env.CANONICAL_WINDOW_SECONDS ?? "60"),
  );
  const tokenSymbol = env.LICENSE_TOKEN_SYMBOL?.trim();
  const tokenIssuer = env.LICENSE_TOKEN_ISSUER?.trim();
  const tokenConfig =
    tokenSymbol && tokenIssuer ? { tokenSymbol, tokenIssuer } : ({} as const);
  await sealWindows(env, lastWindow.label);
  const sealed = await fetchSealed(env);
  for (const row of (sealed.results ?? []) as any[]) {
    const payload = {
      canonicalHour: String(row.canonical_hour),
      licenseId: String(row.license_id),
      licenserId: String(row.licenser_id),
      derivedAddress: String(row.derived_address),
      totalSeconds: Number(row.total_seconds),
      memo: `${row.licenser_id}:${row.derived_address}`,
      ...tokenConfig,
    };
    await env.XRPL_JOBS.send(payload);
    await markRollupQueued(env, payload);
    await appendUiEvent(env, "hourly", payload);
  }
}
