# Ghost Ledger

This demo turns license usage time into minute-level metrics and visualizes the whole flow with Cloudflare Workers/D1/SSE/UI. The XRPL integration now opens Payment Channels (PayChan) per canonical hour, locks Devnet XRP from the hot wallet, and emits signed `PaymentChannelClaim` receipts instead of posting raw `Payment` transactions. It simulates the production-like steps of Device → Bundler → XRPL → Off-ramp → Licensor on Devnet.

## What You Can Do

- Receive per-second logs by license ID/licenser ID via a Cloudflare Worker and store both raw rows and aggregates in D1.
- Queue XRPL jobs to PayChan at every 60-second boundary called the "canonical hour."
- Stream `/stream/raw` and `/stream/hourly` over SSE to the UI and visualize them inside a Vite + React dashboard.
- Hit `/demo/device` or `/admin/close-hour` to generate demo events or force rollup sealing.
- Review PayChan channel openings and signed claims through `/api/transactions`, SSE, or the CLI helper.

## Repository Structure

| Path                 | Description                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| `apps/workers`       | Cloudflare Workers bundle with ingest/API/Queues/DO/Cron. `wrangler.toml` declares D1, Queues, and Cron. |
| `apps/web`           | Vite + React UI that subscribes via SSE and fetches rollups/transactions over REST.                      |
| `packages/core`      | Shared logic such as canonical hour calculation and XRPL helpers.                                        |
| `packages/messaging` | Payload type definitions shared across Workers ↔︎ Queue ↔︎ UI.                                             |

## Required Tools

- [Bun 1.3.4](https://bun.sh/) (pinned via `packageManager`)
- Node.js 18+ (for Vite/TypeScript, automatically invoked through Bun)
- Cloudflare account + latest `wrangler` CLI (`bun x wrangler` works)
- XRPL Devnet access (defaults to `https://s.altnet.rippletest.net:51234`)

## First-Time Setup

1. Install dependencies
   ```bash
   bun install
   ```
2. Authenticate with Cloudflare and create D1 (skip if it already exists)
   ```bash
   cd apps/workers
   bun x wrangler login
   bun x wrangler d1 create ghost-ledger   # skip when already created
   ```
3. Apply D1 migrations (the same files can be reused locally with `--local`)
   ```bash
   bun x wrangler d1 migrations apply ghost-ledger
   ```
4. Optional: update Devnet env vars by editing `[vars]` in `apps/workers/wrangler.toml`.

- `CANONICAL_WINDOW_SECONDS`: the demo treats 60 seconds as one hour.
- `XRPL_RPC_URL` / `XRPL_NETWORK`: switch here when pointing at a network other than Devnet.
- Run `bun x wrangler secret put XRPL_HOT_WALLET_SEED` and paste the funded Devnet seed for the hot wallet that sends license payments (keep this out of git). For local development you can mirror it in `apps/workers/.env`.

## Demo Preparation (Step-by-Step)

Follow this checklist whenever you need to spin up the full Ghost Ledger demo from scratch.

1. **Install tools & authenticate Cloudflare**

   ```bash
   bun install
   cd apps/workers
   bun x wrangler login
   ```

   Stay in `apps/workers` for the next command or jump back to the repo root afterward.

2. **Provision D1 and apply migrations**

   ```bash
   bun x wrangler d1 create ghost-ledger   # skip if already created
   bun x wrangler d1 migrations apply ghost-ledger
   bun x wrangler d1 migrations apply ghost-ledger --local   # optional for wrangler dev persistence
   ```

3. **Prepare the XRPL hot wallet & secrets**

   ```bash
   bun apps/workers/scripts/fund-hot-wallet.ts --network devnet   # or point at testnet
   bun x wrangler secret put XRPL_HOT_WALLET_SEED
   ```

   Mirror the same seed inside `apps/workers/.env` (only for local dev) so `wrangler dev` injects it. Adjust `[vars]` in `apps/workers/wrangler.toml` if you are targeting a network other than Devnet.

4. **Start the Workers stack** (Terminal A)

   ```bash
   bun run --cwd apps/workers dev
   ```

   This command runs `wrangler dev --local --persist-to ./data`, recreating D1, Queues, and Cron on your machine.

5. **Start the Web UI** (Terminal B)

   ```bash
   bun run --cwd apps/web dev
   ```

   Visit http://localhost:5173 once Vite reports it is ready; the proxy routes API calls to the Worker on port 8787.

6. **Register a license + xpub**
   Use the CLI helper (preferred during demos):

   ```bash
   bun scripts/ledger-helper.ts register-wallet \
     --license-id demo-license \
     --xpub rExampleExtendedPubKey
   ```

   or send the equivalent `POST /wallets` request shown later in this README.

7. **Generate device activity**

   ```bash
   bun scripts/ledger-helper.ts demo-burst
   # or
   curl -X POST http://127.0.0.1:8787/demo/device -d '{}'
   ```

   Each call inserts randomized per-second logs so you can see raw rows, hourly rollups, and SSE traffic immediately.

8. **Watch the UI + SSE feeds**
   - `StreamPanel` should show per-second logs from `/stream/raw`.
   - The `Hourly` tab will list rollups progressing from `open` → `sealed` → `sent`.
   - Keep the browser console open if you want to confirm SSE reconnections.

9. **Close the canonical hour and inspect XRPL artifacts**
   ```bash
   bun scripts/ledger-helper.ts close-hour
   bun scripts/ledger-helper.ts list-claims   # shows signed PaymentChannelClaim payloads
   ```
   Alternatively, call `/admin/close-hour` via curl to force sealing on demand. After sealing you should see `paychan-create` and `paychan-claim` events streamed to the UI and `/api/transactions`.

With those nine steps complete, the demo is ready for a live run: you can register additional licenses, stream more device logs, or use `bun scripts/ledger-helper.ts full-cycle` to rehearse the entire workflow in one command.

## Local Development Workflow

### Workers (Cloudflare)

- `bun run --cwd apps/workers dev` … runs `wrangler dev --local --persist-to ./data`, recreating D1, Queues, DO, and Cron (1 minute) locally.
- `bun run --cwd apps/workers deploy` … generates the bundle for Devnet/D1 production resources as a dry run.

### Web (Vite + React)

- `bun run dev` … starts the Vite server for `apps/web` on port 5173. `vite.config.ts` proxies `/ingest`, `/admin`, `/stream` to 8787 (Workers).
- `bun run build` … monorepo script that builds both `apps/workers` and `apps/web`.
- `bun run typecheck` … root TS build (`tsc -b`) for type validation.

### Other Handy Commands

- `bun run --cwd apps/workers types` … generates `wrangler types`.
- `bun run --cwd apps/web preview` … locally preview the static Vite build.
- `bun run format` … run Biome formatting.

## Demo Walkthrough

1. Start Workers and Web in two terminals.
2. Register a license ID and xpub (any values work for the demo)
   ```bash
   curl -X POST http://127.0.0.1:8787/wallets \
     -H 'content-type: application/json' \
     -d '{"licenseId":"demo-license","xpub":"rExampleExtendedPubKey"}'
   ```
3. Send logs from the demo device (licenser ID and seconds are randomized)
   ```bash
   curl -X POST http://127.0.0.1:8787/demo/device -d '{}'
   ```
   To submit manually, POST directly to `/ingest/logs`:
   ```bash
   curl -X POST http://127.0.0.1:8787/ingest/logs \
     -H 'content-type: application/json' \
     -d '{"licenseId":"demo-license","licenserId":"user-1","seconds":4}'
   ```
4. Open the UI (http://localhost:5173), watch per-second raw logs in `StreamPanel`, and review rollups on the `Hourly` tab.
5. Hit `/admin/close-hour` when you want to force-close a canonical hour. The scheduler also runs it every 60 seconds.
   ```bash
   curl -X POST http://127.0.0.1:8787/admin/close-hour -d '{}'
   ```
6. After sealing, the `XRPL` panel shows queued → sent transactions. The backend pushes XRPL jobs to the `XRPL_JOBS` Queue, and once PayChan sending finishes, the `status` in `hourly_usage_rollups` flips to `sent`.

### CLI Helper

- `bun scripts/ledger-helper.ts register-wallet --license-id demo-license --xpub rExampleExtendedPubKey`
- `bun scripts/ledger-helper.ts send-log --license-id demo-license --licenser-id user-1 --seconds 10`
- `bun scripts/ledger-helper.ts demo-burst`
- `bun scripts/ledger-helper.ts close-hour`
- `bun scripts/ledger-helper.ts full-cycle` (runs register → send log → close hour sequentially)
- `bun scripts/ledger-helper.ts list-claims` … fetches `/api/transactions`, filters `paychan-claim` rows, and prints the current channel/claim summary for licensors.
- `bun apps/workers/scripts/create-licensor-token.ts --symbol LIC --supply 6000 --issuer-seed s... --recipient-seed s...` … spins up (or funds) an issuer wallet, establishes a trustline for the recipient, and mints the custom licensor token on Devnet/Testnet.

All commands accept `--base-url` when your Worker runs somewhere other than `http://127.0.0.1:8787`.

## API / Stream Cheat Sheet

| Endpoint                          | Purpose                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| `POST /ingest/logs`               | Ingest raw logs from devices. Requires `licenseId`, `licenserId`, `seconds` (<=60). |
| `POST /demo/device`               | Inserts one synthetic device log.                                                   |
| `POST /wallets`                   | Associates a license ID with an xpub.                                               |
| `POST /admin/close-hour`          | Sets rollups up to the specified canonical hour to `sealed` and enqueues XRPL jobs. |
| `GET /api/rollups?canonicalHour=` | Returns up to 200 rows from `hourly_usage_rollups`.                                 |
| `GET /api/transactions`           | Returns the latest 200 rows from `xrpl_transactions`.                               |
| `GET /stream/raw`                 | SSE stream. Pass a `cursor` query to receive only deltas after the last ID.         |
| `GET /stream/hourly`              | SSE stream for hourly events.                                                       |

## Data Flow Overview

1. **Ingest**: `/ingest/logs` labels each event with a canonical hour (`YYYY-MM-DDTHH:MMZ`) via `resolveCanonicalHour`. `deriveDemoAddress` picks a BIP32 path (`m/44'/144'/licenseId'/canonicalHour/index`) from the license-specific xpub to determine the receiving address.
2. **DB Writes**: Persist raw rows to `raw_usage_logs`, upsert aggregates into `hourly_usage_rollups`, and publish to the `USAGE_EVENTS` Queue plus the UI SSE log.
3. **Seal & Queue**: Cron (`*/1 * * * *`) or `/admin/close-hour` runs `sealWindows`, pushes rows with `status='sealed'` to the `XRPL_JOBS` Queue, and emits `hourly` events for the UI.
4. **PayChan lifecycle**: The queue worker opens an XRPL Payment Channel per `(licenseId, licenserId, canonicalHour)`, stores the resulting `channel_id` in `paychan_channels`, signs a cumulative `PaymentChannelClaim`, and logs both steps inside `xrpl_transactions` as `paychan-create` and `paychan-claim`.
5. **UI Display**: `apps/web` uses TanStack Query + SSE to render logs, aggregates, channel openings, and claim signatures, while `WalletPanel` surfaces demo operations.

### Custom Licensor Token (roadmap)

- Production will swap the placeholder XRPL payments for a dedicated licensor token, equivalent to introducing an ERC-20-style asset that represents “licensed-seconds.”
- The plan is to deploy an issued currency / smart-contract token, mint/burn it via the bundler, and only redeem it once the licensor submits the matching PayChan claim. This keeps bundler → licensor transfers strictly on-ledger while letting device/bundler comms stay off-chain.
- Implementation work includes: defining token economics (symbol, decimals, supply policy), extending the bundler Worker to mint/burn or transfer this token instead of XRP drops, exposing CLI/README docs so licensors can verify balances before redeeming claims, and running `bun apps/workers/scripts/create-licensor-token.ts` to spin up issuer/holder wallets with trustlines in Devnet/Testnet.
- Until that contract exists, keep treating the emitted XRPL `Payment` rows as log entries—the actual payout logic still happens when the licensor cashes the PayChan claim.

### XRPL Hot Wallet

- Mint or fund a Devnet wallet using the XRPL faucet, then keep the family seed (starts with `s…`) safe.
- `bun apps/workers/scripts/fund-hot-wallet.ts --network devnet` generates a wallet, hits the faucet, and prints the seed/address (pass `--network testnet` if needed).
- Store that seed as the secret `XRPL_HOT_WALLET_SEED` (`bun x wrangler secret put XRPL_HOT_WALLET_SEED`). When running locally you can set the same variable in `apps/workers/.env` so `wrangler dev` injects it.
- The queue consumer uses this wallet to call `PaymentChannelCreate`, sign `PaymentChannelClaim` blobs for sealed totals, and persist the artifacts so licensors can redeem them later.
- Control the on-ledger channel behavior via `[vars]` in `apps/workers/wrangler.toml` (e.g., `PAYCHAN_SETTLE_DELAY = "120"` keeps a channel open at least 120 seconds before it can be closed).
- If you see XRPL errors in the SSE stream, check wallet funding and account sequence; topping up the wallet or waiting for ledgers to advance usually clears transient Devnet issues.

### Custom licensed-seconds token

- Set `LICENSE_TOKEN_SYMBOL` (three uppercase letters) and `LICENSE_TOKEN_ISSUER` (the issuer wallet address) as env vars or Wrangler `[vars]`. When both are populated, the bundler switches `Payment.Amount` from XRP drops to the issued currency.
- Run `bun apps/workers/scripts/create-licensor-token.ts --symbol LIC --issuer-seed <issuer-seed> --recipient-seed <hot-wallet-seed>` to fund the issuer, mint the custom token, and establish a trustline for the hot wallet so payments succeed.
- The README and UI now refer to “licensed seconds” as the usage metric, but the bundled ledger still emits PaymentChannelCreate/Claim records so you can close channels and redeem collateral even if the issued currency runs on top of Devnet XRP.

## PayChan Status & Roadmap

Payment Channels let the licensor aggregate thousands of per-second events off-chain, lock collateral once, and deliver signed `PaymentChannelClaim` receipts that can be redeemed whenever convenient. The current Devnet build already follows that model:

- **Channel openings**: each sealed `(licenseId, licenserId, canonicalHour)` spawns a `PaymentChannelCreate` transaction. Metadata lands in `paychan_channels` so you can track funds per window.
- **Signed claims**: the worker signs `PaymentChannelClaim` blobs, stores them in `licensor_claims`, and emits `paychan-claim` entries via `/api/transactions` and SSE. CLI users can run `bun scripts/ledger-helper.ts list-claims` to review them without touching SQL.
- **Rollup states**: `hourly_usage_rollups.status` now flips to `claimed` once a claim is available, letting the licensor/off-ramp know which hours are ready to redeem.

**Still on the roadmap:**

1. **Channel closure & redemption** – add helper endpoints + cron logic to submit the stored claims on-ledger (`PaymentChannelClaim` + `PaymentChannelClose`) so collateral is freed automatically.
2. **Claim download APIs/UI** – expose dedicated `/api/claims` responses + frontend panels for copying signatures/channel IDs instead of relying on `/api/transactions`.
3. **Custom licensor token** – swap Devnet XRP collateral for the issued currency described below so bundler-backed claims can denominate “licensed seconds.”

Until those tasks land, every artifact required to redeem a PayChan lives in D1 plus `/api/transactions`, which makes it easy to script the licensor/off-ramp side against Devnet.

### Inspecting Channels & Claims

- `paychan_channels`: channel IDs, opener/receiver wallets, and metadata (`licenseId`, `licenserId`, memo, total seconds).
- `licensor_claims`: JSON blob with `{ channelId, balanceDrops, memo, payload }` plus the signature. `verification_result` stays `unsigned` until an off-ramp checks it.
- `xrpl_transactions`: look for `tx_type = 'paychan-create'` (hash available) and `tx_type = 'paychan-claim'` (log entry so auditors/Licensors can fetch the claim payload).
- CLI: `bun scripts/ledger-helper.ts list-claims` lists each canonical hour, channel ID, and drop amount gathered from `/api/transactions`.

## Cloudflare Resources

- **D1**: Seven-table schema defined in `apps/workers/migrations/0001_init.sql` (`licenses`, `raw_usage_logs`, `hourly_usage_rollups`, `xrpl_transactions`, `paychan_channels`, `licensor_claims`, `ui_stream_events`).
- **Queues**: `usage-events` (raw → UI aggregation) and `xrpl-jobs` (sealed rollup → XRPL send).
- **Durable Object**: `HourAggregator`, which keeps counters per canonical hour and references local state when needed.
- **Cron Trigger**: `*/1 * * * *`, sealing the most recent window and sending it to the XRPL Queue.

## Deployment

1. Run `bun run build` to generate the Workers/Web bundles.
2. Workers: `bun run --cwd apps/workers deploy` (dry run via `wrangler deploy`), then run `wrangler deploy` for production.
3. Web: Host `apps/web/dist` on any static platform (Cloudflare Pages, etc.). No `VITE_*` envs required; use the Workers API published under the same paths configured in `vite.config.ts`.
4. Cloudflare D1/Queues/DO/Cron are defined in `wrangler.toml`. Update `database_id` or Queue names when migrating to another account.

## Troubleshooting

- **`D1_ERROR`**: Run `bun x wrangler d1 migrations apply ghost-ledger --local` and confirm persistence under `./data`.
- **SSE drops**: Test with `curl -N http://127.0.0.1:8787/stream/raw`. Supply `cursor` to resume.
- **XRPL send stalls**: Check whether `XRPL_RPC_URL` is reachable; Devnet health varies, so retry after a short pause.
- **License missing**: Re-register via `/wallets`; `INSERT OR REPLACE` overwrites the row.

This README now lets you walk through Ghost Ledger from setup to demo. Add questions or improvement ideas to `plan.md`.
