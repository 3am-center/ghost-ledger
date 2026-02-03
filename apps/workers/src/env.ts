import type { UsageEventPayload, XrplJobPayload } from '@ghost-ledger/messaging';
import type { HourAggregator } from './durable/hour-aggregator';

export interface Env {
  DB: D1Database;
  USAGE_EVENTS: Queue<UsageEventPayload>;
  XRPL_JOBS: Queue<XrplJobPayload>;
  HOUR_AGGREGATOR: DurableObjectNamespace<HourAggregator>;
  CANONICAL_WINDOW_SECONDS: string;
  XRPL_RPC_URL: string;
  XRPL_NETWORK: string;
  XRPL_HOT_WALLET_SEED: string;
  OFFRAMP_WALLET_SEED: string;
  PAYCHAN_SETTLE_DELAY?: string;
  LICENSE_TOKEN_SYMBOL?: string;
  LICENSE_TOKEN_ISSUER?: string;
}
