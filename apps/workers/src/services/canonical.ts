import { getCanonicalWindow } from "@ghost-ledger/core";
import type { Env } from "../env";

export function resolveCanonicalHour(env: Env, epochSeconds: number) {
  const seconds = Number(env.CANONICAL_WINDOW_SECONDS ?? "60") || 60;
  return getCanonicalWindow(epochSeconds, seconds);
}
