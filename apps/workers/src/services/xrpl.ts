import { Wallet } from 'xrpl';
import type { Payment } from 'xrpl';
import type { XrplJobPayload } from '@ghost-ledger/messaging';
import type { Env } from '../env';
import {
  buildIssuedCurrency,
  type IssuedCurrencyValue,
} from '../utils/licensor-token';

type RpcEnvelope<T> = {
  result: (T & { status?: string; error?: string; error_message?: string }) | undefined;
  error?: string;
};

type AccountInfoResult = {
  account_data: {
    Sequence: number;
  };
};

type FeeResult = {
  drops: {
    base_fee?: string;
    minimum_fee: string;
    open_ledger_fee?: string;
  };
};

type LedgerCurrentResult = {
  ledger_current_index: number;
};

type SubmitResult = {
  engine_result: string;
  engine_result_code: number;
  engine_result_message?: string;
};

export type HotWalletContext = {
  wallet: Wallet;
  fee: string;
  lastLedgerSequence: number;
  destination: string;
  getNextSequence(): number;
};

export type LicensePaymentResult = {
  hash: string | null;
  destination: string;
  amount: string | IssuedCurrencyValue;
  amountLabel: string;
};

export async function createHotWalletContext(env: Env): Promise<HotWalletContext> {
  const wallet = Wallet.fromSeed(env.XRPL_HOT_WALLET_SEED);
  const destinationWallet = Wallet.fromSeed(env.OFFRAMP_WALLET_SEED);
  const [accountInfo, feeInfo, ledgerInfo] = await Promise.all([
    rpcRequest<AccountInfoResult>(env, 'account_info', {
      account: wallet.address,
      ledger_index: 'current',
      strict: true,
    }),
    rpcRequest<FeeResult>(env, 'fee'),
    rpcRequest<LedgerCurrentResult>(env, 'ledger_current'),
  ]);

  const baseSequence = Number(accountInfo.account_data.Sequence);
  let nextSequence = baseSequence;
  const feeDrops = feeInfo.drops.open_ledger_fee ?? feeInfo.drops.minimum_fee;
  const lastLedgerSequence = ledgerInfo.ledger_current_index + 20;

  return {
    wallet,
    fee: feeDrops,
    lastLedgerSequence,
    destination: destinationWallet.address,
    getNextSequence() {
      const seq = nextSequence;
      nextSequence += 1;
      return seq;
    },
  };
}

export async function submitLicensePayment(
  env: Env,
  job: XrplJobPayload,
  context?: HotWalletContext,
): Promise<LicensePaymentResult> {
  const ctx = context ?? (await createHotWalletContext(env));
  const sequence = ctx.getNextSequence();
  const requestedAmount = String(job.totalSeconds);
  const issuedCurrency = buildIssuedCurrency(
    requestedAmount,
    env.LICENSE_TOKEN_SYMBOL,
    env.LICENSE_TOKEN_ISSUER,
  );
  const assignedAmount = issuedCurrency ?? requestedAmount;
  const amountLabel =
    typeof assignedAmount === 'string'
      ? `${assignedAmount} drops`
      : `${assignedAmount.value} ${assignedAmount.currency}`;
  const tx: Payment = {
    TransactionType: 'Payment',
    Account: ctx.wallet.address,
    Destination: ctx.destination,
    Amount: assignedAmount,
    Fee: ctx.fee,
    Sequence: sequence,
    LastLedgerSequence: ctx.lastLedgerSequence,
    Memos: job.memo
      ? [
          {
            Memo: {
              MemoData: Buffer.from(job.memo).toString('hex').toUpperCase(),
            },
          },
        ]
      : undefined,
  };

  const { tx_blob, hash } = ctx.wallet.sign(tx);
  const submitResponse = await rpcRequest<SubmitResult>(env, 'submit', { tx_blob });

  if (submitResponse.engine_result !== 'tesSUCCESS') {
    const message = submitResponse.engine_result_message ?? 'XRPL submission failed';
    throw new Error(`${submitResponse.engine_result}: ${message}`);
  }

  return {
    hash,
    destination: tx.Destination,
    amount: assignedAmount,
    amountLabel,
  };
}

async function rpcRequest<T>(env: Env, method: string, params: Record<string, unknown> = {}) {
  const response = await fetch(env.XRPL_RPC_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({ method, params: [params] }),
  });

  if (!response.ok) {
    throw new Error(`XRPL RPC ${method} failed with HTTP ${response.status}`);
  }

  const envelope = (await response.json()) as RpcEnvelope<T>;
  if (!envelope.result || envelope.error || envelope.result.error === 'actNotFound') {
    const err = envelope.error ?? envelope.result?.error ?? 'unknown-error';
    const detail = envelope.result?.error_message ?? '';
    throw new Error(`XRPL RPC ${method} error: ${err} ${detail}`.trim());
  }

  if (envelope.result.status === 'error') {
    const detail = envelope.result.error_message ?? 'unknown';
    throw new Error(`XRPL RPC ${method} status error: ${detail}`);
  }

  return envelope.result;
}
