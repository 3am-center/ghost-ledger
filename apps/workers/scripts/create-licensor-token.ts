#!/usr/bin/env bun

import { parseArgs } from "node:util";
import { Client, Wallet, type Payment, type TrustSet } from "xrpl";

const NETWORKS = {
  devnet: {
    label: "XRPL Devnet",
    wsUrl: "wss://s.devnet.rippletest.net:51233",
  },
  testnet: {
    label: "XRPL Testnet",
    wsUrl: "wss://s.altnet.rippletest.net:51233",
  },
} as const;

type NetworkKey = keyof typeof NETWORKS;

const args = parseArgs({
  options: {
    network: { type: "string", default: "devnet" },
    "issuer-seed": { type: "string" },
    "recipient-seed": { type: "string" },
    symbol: { type: "string", default: "LIC" },
    supply: { type: "string", default: "100000000000" },
    "trustline-limit": { type: "string" },
  },
});

const networkKey = args.values.network as string;
if (!Object.keys(NETWORKS).includes(networkKey)) {
  console.error(
    "Unknown network. Choose one of:",
    Object.keys(NETWORKS).join(", "),
  );
  process.exit(1);
}

const network = NETWORKS[networkKey as NetworkKey];

async function main() {
  const currencyCode = normalizeSymbol((args.values.symbol as string) ?? "LIC");
  const supplyValue = args.values.supply ?? "100000000000";
  const trustlineLimit = args.values["trustline-limit"] ?? supplyValue;

  const client = new Client(network.wsUrl);
  console.log(`Connecting to ${network.label} (${network.wsUrl})...`);
  await client.connect();

  try {
    const issuer = await resolveWallet(
      client,
      args.values["issuer-seed"],
      "issuer",
    );
    const recipientSeed = args.values["recipient-seed"];
    const recipient = recipientSeed
      ? await resolveWallet(client, recipientSeed, "recipient")
      : undefined;

    console.log("---");
    console.log(` Token symbol:   ${currencyCode}`);
    console.log(` Supply (value): ${supplyValue}`);
    console.log(` Network:        ${network.label}`);
    console.log(` Issuer address: ${issuer.wallet.address}`);
    console.log(` Issuer seed:    ${issuer.wallet.seed}`);
    if (recipient) {
      console.log(` Recipient address: ${recipient.wallet.address}`);
    }
    console.log("---");

    if (!recipient) {
      console.log(
        "Recipient seed not provided. Token definition is ready, but no trustline or mint was performed.",
      );
      console.log(
        "Share the issuer details above with the intended holder, let them configure a trustline, and then send issued currency via a standard Payment when ready.",
      );
      return;
    }

    await ensureTrustline(client, recipient.wallet, {
      currency: currencyCode,
      issuer: issuer.wallet.address,
      value: trustlineLimit,
    });
    await issueTokens(client, issuer.wallet, recipient.wallet.address, {
      currency: currencyCode,
      issuer: issuer.wallet.address,
      value: supplyValue,
    });
  } finally {
    await client.disconnect();
  }
}

main().catch((error) => {
  console.error("Failed to create licensor token:", error);
  process.exit(1);
});

function normalizeSymbol(symbol: string) {
  const upper = symbol.toUpperCase();
  if (!/^[A-Z]{3}$/.test(upper)) {
    throw new Error(
      "Symbol must be exactly three alphabetic characters (e.g., LIC).",
    );
  }
  return upper;
}

async function resolveWallet(
  client: Client,
  seed: unknown,
  label: "issuer" | "recipient",
): Promise<{ wallet: Wallet }> {
  if (typeof seed === "string" && seed.trim().length > 0) {
    const wallet = Wallet.fromSeed(seed.trim());
    console.log(`Using provided ${label} wallet (${wallet.address}).`);
    return { wallet };
  }

  console.log(
    `No ${label} seed provided. Generating and funding via faucet...`,
  );
  const { wallet, balance } = await client.fundWallet();
  console.log(
    `Funded ${label} wallet ${wallet.address} with ${balance} XRP. Seed: ${wallet.seed}`,
  );
  return { wallet };
}

type IssuedCurrencyValue = {
  currency: string;
  issuer: string;
  value: string;
};

async function ensureTrustline(
  client: Client,
  wallet: Wallet,
  limit: IssuedCurrencyValue,
) {
  console.log(
    `Establishing trustline for ${wallet.address} (limit ${limit.value})...`,
  );
  const tx: TrustSet = {
    TransactionType: "TrustSet",
    Account: wallet.address,
    LimitAmount: limit,
  };
  const prepared = await client.autofill(tx);
  const signed = wallet.sign(prepared);
  const result = await client.submitAndWait(signed.tx_blob);
  console.log(
    "Trustline result:",
    result.result?.meta?.TransactionResult ?? result.result?.engine_result,
  );
}

async function issueTokens(
  client: Client,
  issuer: Wallet,
  destination: string,
  amount: IssuedCurrencyValue,
) {
  console.log(
    `Issuing ${amount.value} ${amount.currency} to ${destination}...`,
  );
  const tx: Payment = {
    TransactionType: "Payment",
    Account: issuer.address,
    Destination: destination,
    Amount: amount,
  };
  const prepared = await client.autofill(tx);
  const signed = issuer.sign(prepared);
  const result = await client.submitAndWait(signed.tx_blob);
  console.log("Issue transaction hash:", result.result?.hash ?? signed.id);
  console.log("XRPL engine result:", result.result?.engine_result);
}
