import type {
  UsageEventPayload,
  XrplJobPayload,
} from "@ghost-ledger/messaging";
import type { Env } from "../env";

export async function findLicense(env: Env, licenseId: string) {
  return env.DB.prepare(
    `SELECT id, xpub, created_at FROM licenses WHERE id = ? LIMIT 1`,
  )
    .bind(licenseId)
    .first<{ id: string; xpub: string; created_at?: number }>();
}

export async function insertRawLog(
  env: Env,
  log: UsageEventPayload,
  deviceTs: number,
) {
  await env.DB.prepare(
    `INSERT INTO raw_usage_logs (license_id, licenser_id, device_timestamp, canonical_hour, derived_address, seconds)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      log.licenseId,
      log.licenserId,
      deviceTs,
      log.canonicalHour,
      log.derivedAddress,
      log.seconds,
    )
    .run();
}

export async function upsertRollup(env: Env, payload: UsageEventPayload) {
  await env.DB.prepare(
    `INSERT INTO hourly_usage_rollups
      (license_id, licenser_id, canonical_hour, derived_address, total_seconds)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(license_id, licenser_id, canonical_hour, derived_address)
     DO UPDATE SET total_seconds = total_seconds + excluded.total_seconds`,
  )
    .bind(
      payload.licenseId,
      payload.licenserId,
      payload.canonicalHour,
      payload.derivedAddress,
      payload.seconds,
    )
    .run();
}

export async function sealWindows(env: Env, cutoffHour: string) {
  return env.DB.prepare(
    `UPDATE hourly_usage_rollups SET status = 'sealed'
     WHERE status = 'collecting' AND canonical_hour <= ?`,
  )
    .bind(cutoffHour)
    .run();
}

export async function fetchSealed(env: Env) {
  return env.DB.prepare(
    `SELECT license_id, licenser_id, canonical_hour, derived_address, total_seconds
     FROM hourly_usage_rollups WHERE status = 'sealed'`,
  ).all();
}

export async function markRollupQueued(env: Env, payload: XrplJobPayload) {
  await env.DB.prepare(
    `UPDATE hourly_usage_rollups
     SET status = 'queued'
     WHERE license_id = ? AND licenser_id = ? AND canonical_hour = ? AND derived_address = ?`,
  )
    .bind(
      payload.licenseId,
      payload.licenserId,
      payload.canonicalHour,
      payload.derivedAddress,
    )
    .run();
}

export async function markRollupPaid(
  env: Env,
  payload: XrplJobPayload,
  hash: string | null,
) {
  await env.DB.prepare(
    `UPDATE hourly_usage_rollups SET status = 'paid', last_tx_hash = ?
     WHERE license_id = ? AND licenser_id = ? AND canonical_hour = ? AND derived_address = ?`,
  )
    .bind(
      hash,
      payload.licenseId,
      payload.licenserId,
      payload.canonicalHour,
      payload.derivedAddress,
    )
    .run();
}

export async function createXrplTransaction(
  env: Env,
  payload: XrplJobPayload,
  hash: string | null,
  type: string,
  status: string,
) {
  await env.DB.prepare(
    `INSERT INTO xrpl_transactions (canonical_hour, tx_type, payload, hash, status)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(payload.canonicalHour, type, JSON.stringify(payload), hash, status)
    .run();
}

export async function appendUiEvent(
  env: Env,
  stream: string,
  payload: unknown,
) {
  await env.DB.prepare(
    `INSERT INTO ui_stream_events (stream, payload) VALUES (?, ?)`,
  )
    .bind(stream, JSON.stringify(payload))
    .run();
}

export async function findPaychanChannel(
  env: Env,
  canonicalHour: string,
  licenseId: string,
  licenserId: string,
) {
  return env.DB.prepare(
    `SELECT * FROM paychan_channels
     WHERE canonical_hour = ?
       AND json_extract(metadata, '$.licenseId') = ?
       AND json_extract(metadata, '$.licenserId') = ?
     ORDER BY id DESC LIMIT 1`,
  )
    .bind(canonicalHour, licenseId, licenserId)
    .first<any>();
}

export async function createPaychanChannel(
  env: Env,
  data: {
    canonicalHour: string;
    channelId: string;
    openerWallet: string;
    receiverWallet: string;
    status?: string;
    metadata?: Record<string, unknown>;
  },
) {
  await env.DB.prepare(
    `INSERT INTO paychan_channels
      (canonical_hour, channel_id, opener_wallet, receiver_wallet, status, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      data.canonicalHour,
      data.channelId,
      data.openerWallet,
      data.receiverWallet,
      data.status ?? "open",
      JSON.stringify(data.metadata ?? {}),
    )
    .run();
}

export async function insertLicensorClaim(
  env: Env,
  data: {
    canonicalHour: string;
    channelId: string;
    balanceDrops: string;
    signature: string;
    memo?: string;
    payload: XrplJobPayload;
  },
) {
  await env.DB.prepare(
    `INSERT INTO licensor_claims (canonical_hour, claim_blob, signature, verification_result)
     VALUES (?, ?, ?, ?)`,
  )
    .bind(
      data.canonicalHour,
      JSON.stringify({
        channelId: data.channelId,
        balanceDrops: data.balanceDrops,
        memo: data.memo,
        payload: data.payload,
      }),
      data.signature,
      "unsigned",
    )
    .run();
}

export async function listUiEvents(
  env: Env,
  stream: string,
  afterId: number,
  limit = 50,
) {
  return env.DB.prepare(
    `SELECT id, payload, created_at FROM ui_stream_events
     WHERE stream = ? AND id > ? ORDER BY id ASC LIMIT ?`,
  )
    .bind(stream, afterId, limit)
    .all();
}

export async function listRollups(env: Env, canonicalHour?: string) {
  console.log("listRollups:start", canonicalHour);
  const statement = canonicalHour
    ? env.DB.prepare(
        `SELECT * FROM hourly_usage_rollups WHERE canonical_hour = ? ORDER BY license_id LIMIT 200`,
      ).bind(canonicalHour)
    : env.DB.prepare(
        "SELECT * FROM hourly_usage_rollups ORDER BY id DESC LIMIT 200",
      );
  const result = await statement.all();
  console.log("listRollups:done", result.results?.length ?? 0);
  return result;
}

export async function listTransactions(env: Env) {
  console.log("listTransactions:start");
  const result = await env.DB.prepare(
    "SELECT * FROM xrpl_transactions ORDER BY id DESC LIMIT 200",
  ).all();
  console.log("listTransactions:done", result.results?.length ?? 0);
  return result;
}
