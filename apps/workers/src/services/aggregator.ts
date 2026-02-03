import type { UsageEventPayload } from '@ghost-ledger/messaging';
import type { Env } from '../env';

export async function pushToAggregator(env: Env, payload: UsageEventPayload) {
  const id = env.HOUR_AGGREGATOR.idFromName(payload.canonicalHour);
  const stub = env.HOUR_AGGREGATOR.get(id);
  await stub.fetch('https://hour/usage', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
