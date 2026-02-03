import { DurableObject } from "cloudflare:workers";
import { type UsageEventPayload } from "@ghost-ledger/messaging";
import type { Env } from "../env";

const JSON_HEADERS = { "content-type": "application/json" } as const;

type CounterEntry = UsageEventPayload & { totalSeconds: number };
type CounterKey = Pick<
  UsageEventPayload,
  "licenseId" | "licenserId" | "canonicalHour" | "derivedAddress"
>;

function storageKey(payload: UsageEventPayload): string {
  const keyParts: CounterKey = {
    licenseId: payload.licenseId,
    licenserId: payload.licenserId,
    canonicalHour: payload.canonicalHour,
    derivedAddress: payload.derivedAddress,
  };
  return JSON.stringify(keyParts);
}

function parseStorageKey(key: string): CounterKey {
  return JSON.parse(key) as CounterKey;
}

export class HourAggregator extends DurableObject<Env> {
  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    this.ctx.blockConcurrencyWhile(async () => {
      const alarm = await this.ctx.storage.getAlarm();
      if (!alarm) {
        await this.ctx.storage.setAlarm(Date.now() + 60_000);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/usage") {
      const payload = (await request.json()) as UsageEventPayload;
      const key = storageKey(payload);
      const current = (await this.ctx.storage.get<number>(key)) ?? 0;
      const next = current + payload.seconds;
      await this.ctx.storage.put(key, next);
      return new Response(JSON.stringify({ ...payload, totalSeconds: next }), {
        headers: JSON_HEADERS,
      });
    }

    if (request.method === "POST" && url.pathname === "/flush") {
      const all = await this.ctx.storage.list<number>({});
      const entries: CounterEntry[] = [];
      for (const [key, totalSeconds] of all) {
        const { licenseId, licenserId, canonicalHour, derivedAddress } =
          parseStorageKey(key);
        entries.push({
          licenseId,
          licenserId,
          canonicalHour,
          derivedAddress,
          seconds: totalSeconds,
          totalSeconds,
        });
      }
      await this.ctx.storage.deleteAll();
      return new Response(JSON.stringify(entries), { headers: JSON_HEADERS });
    }

    return new Response("Not found", { status: 404 });
  }

  async alarm(): Promise<void> {
    const all = await this.ctx.storage.list<number>({});
    if (all.size === 0) {
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
      return;
    }
    await this.ctx.storage.put("latestFlush", Array.from(all.entries()));
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.setAlarm(Date.now() + 60_000);
  }
}
