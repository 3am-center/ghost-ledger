#!/usr/bin/env bun

import { parseArgs } from 'node:util';
import { Client, Wallet, type FundingOptions } from 'xrpl';

const NETWORKS = {
  devnet: {
    label: 'XRPL Devnet',
    wsUrl: 'wss://s.devnet.rippletest.net:51233',
    faucet: 'https://faucet.devnet.rippletest.net/',
  },
  testnet: {
    label: 'XRPL Testnet',
    wsUrl: 'wss://s.altnet.rippletest.net:51233',
    faucet: 'https://faucet.altnet.rippletest.net/',
  },
} as const;

type NetworkKey = keyof typeof NETWORKS;

const args = parseArgs({
  options: {
    network: { type: 'string', default: 'devnet' },
    amount: { type: 'string' },
    'usage-context': { type: 'string' },
  },
});

const selected = args.values.network as string;

if (!Object.keys(NETWORKS).includes(selected)) {
  console.error('Unknown network. Choose one of:', Object.keys(NETWORKS).join(', '));
  process.exit(1);
}

const network = NETWORKS[selected as NetworkKey];

async function main() {
  const wallet = Wallet.generate();
  const client = new Client(network.wsUrl);
  const fundingOptions: FundingOptions = {};
  if (args.values.amount) {
    fundingOptions.amount = args.values.amount;
  }
  if (args.values['usage-context']) {
    fundingOptions.usageContext = args.values['usage-context'];
  }

  console.log(`Connecting to ${network.label} (${network.wsUrl})...`);
  await client.connect();

  try {
    console.log('Requesting faucet funding...');
    const { balance } = await client.fundWallet(wallet, fundingOptions);
    console.log('Wallet funded successfully!');
    console.log('---');
    console.log(` Network:       ${network.label}`);
    console.log(` Address:       ${wallet.classicAddress}`);
    console.log(` Public Key:    ${wallet.publicKey}`);
    console.log(` Seed:          ${wallet.seed}`);
    console.log(` Balance (XRP): ${balance}`);
    console.log(` Faucet:        ${network.faucet}`);
    console.log('---');
    console.log('Add this seed to your environment variables (e.g. apps/workers/.env):');
    console.log(`XRPL_HOT_WALLET_SEED=${wallet.seed}`);
  } finally {
    await client.disconnect();
  }
}

main().catch((error) => {
  console.error('Failed to fund wallet:', error);
  process.exit(1);
});
