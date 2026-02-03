#!/usr/bin/env bun

import { parseArgs } from "node:util";

type Command =
  | "register-wallet"
  | "send-log"
  | "demo-burst"
  | "close-hour"
  | "full-cycle"
  | "list-claims";

const options = parseArgs({
  allowPositionals: true,
  options: {
    "base-url": { type: "string", default: "http://127.0.0.1:8787" },
    "license-id": { type: "string", default: "demo-license" },
    "licenser-id": { type: "string", default: "demo-licensee" },
    seconds: { type: "string", default: "5" },
    xpub: { type: "string", default: "xpub-demo" },
  },
});

const command = options.positionals[0] as Command | undefined;
const baseUrl = options.values["base-url"];
const licenseId = options.values["license-id"];
const licenserId = options.values["licenser-id"];
const seconds = Number(options.values.seconds);
const xpub = options.values.xpub;

if (!command) {
  usage();
  process.exit(1);
}

async function main() {
  switch (command) {
    case "register-wallet": {
      await registerWallet();
      break;
    }
    case "send-log": {
      await sendLog();
      break;
    }
    case "demo-burst": {
      await triggerDemo();
      break;
    }
    case "close-hour": {
      await closeHour();
      break;
    }
    case "full-cycle": {
      await registerWallet();
      await sendLog();
      await closeHour();
      break;
    }
    case "list-claims": {
      await listClaims();
      break;
    }
    default:
      usage();
      process.exit(1);
  }
}

async function registerWallet() {
  await post("/wallets", { licenseId, xpub });
  console.log(`Registered license ${licenseId} with xpub ${xpub}`);
}

async function sendLog() {
  await post("/ingest/logs", { licenseId, licenserId, seconds });
  console.log(
    `Sent usage log for license ${licenseId}, licenser ${licenserId} (${seconds}s)`,
  );
}

async function triggerDemo() {
  await post("/demo/device", {});
  console.log("Triggered random demo device payload");
}

async function closeHour() {
  await post("/admin/close-hour", {});
  console.log("Forced canonical window to close and enqueue XRPL jobs");
}

async function listClaims() {
  const rows = await getJson("/api/transactions");
  const list: any[] = Array.isArray(rows) ? rows : (rows?.results ?? []);
  const claims = list.filter((row) => row.tx_type === "paychan-claim");
  if (claims.length === 0) {
    console.log("No PayChan claims recorded yet.");
    return;
  }
  for (const claim of claims) {
    const payload = safeParsePayload(claim.payload);
    const channelId = payload?.channelId ?? "n/a";
    const canonicalHour = claim.canonical_hour ?? payload?.canonicalHour;
    console.log(
      `- ${canonicalHour ?? "unknown"} | channel ${channelId} | license ${
        payload?.licenseId ?? "unknown"
      } → ${payload?.licenserId ?? "unknown"} (${payload?.totalSeconds ?? "?"} drops)`,
    );
  }
}

async function post(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Request to ${path} failed (${response.status}): ${text}`);
  }
}

async function getJson(path: string) {
  const response = await fetch(`${baseUrl}${path}`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Request to ${path} failed (${response.status}): ${text}`);
  }
  return response.json();
}

function safeParsePayload(raw: unknown) {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

function usage() {
  console.log(`Usage: bun scripts/ledger-helper.ts <command> [options]
Commands:
  register-wallet   Register or overwrite an xpub for the license ID
  send-log          Send a single usage log with the configured seconds
  demo-burst        Hit /demo/device to enqueue randomized logs
  close-hour        Force seal + enqueue XRPL jobs for the current window
  full-cycle        register-wallet -> send-log -> close-hour
  list-claims       Fetch /api/transactions and show PayChan claim rows
Options:
  --base-url       Defaults to http://127.0.0.1:8787
  --license-id     Defaults to demo-license
  --licenser-id    Defaults to demo-licensee
  --seconds        Defaults to 5 (used by send-log)
  --xpub           Defaults to xpub-demo (used by register-wallet)
`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
