import { useCallback, useEffect, useRef, useState } from "react";
import type { TransactionRow } from "../lib/api";

const XRPL_EXPLORER_BASE = "https://devnet.xrpl.org/transactions/";
const SPOTLIGHT_DURATION = 4200;

type Props = {
  transactions?: TransactionRow[];
};

export function XRPLPanel({ transactions }: Props) {
  const [spotlightIds, setSpotlightIds] = useState<Set<number>>(() => new Set());
  const timersRef = useRef<number[]>([]);
  const seenIdsRef = useRef<Set<number>>(new Set());

  const scheduleSpotlight = useCallback((ids: number[]) => {
    if (!ids.length) {
      return;
    }

    setSpotlightIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });

    ids.forEach((id, index) => {
      const timeoutId = window.setTimeout(() => {
        setSpotlightIds((prev) => {
          if (!prev.has(id)) {
            return prev;
          }
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, SPOTLIGHT_DURATION + index * 120);
      timersRef.current.push(timeoutId);
    });
  }, []);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!transactions?.length) {
      return;
    }

    const seen = seenIdsRef.current;
    const newcomers = transactions
      .filter((tx) => !seen.has(tx.id))
      .map((tx) => tx.id);

    if (!newcomers.length) {
      return;
    }

    newcomers.forEach((id) => seen.add(id));
    scheduleSpotlight(newcomers);
  }, [transactions, scheduleSpotlight]);

  const baseCardClass =
    "xrpl-card rounded-xl border border-white/10 bg-white/5 p-3 text-sm transition-[border-color,transform,box-shadow] duration-300";
  const spotlightClass =
    "border-emerald-400/80 bg-emerald-500/10 shadow-[0_0_32px_rgba(16,185,129,0.45)]";
  const idleClass = "hover:border-white/30";

  return (
    <section className="rounded-2xl border border-white/10 bg-black/30 p-4">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-slate-500">
            XRPL Devnet
          </p>
          <h2 className="text-lg font-semibold text-white">
            License Token Transfers
          </h2>
        </div>
        <span className="rounded-full border border-emerald-400/30 px-3 py-1 text-xs text-emerald-200">
          {transactions?.length ?? 0} tx
        </span>
      </header>
      <div className="space-y-2 max-h-80 overflow-y-auto pr-1" aria-live="polite">
        {(transactions ?? []).map((tx) => {
          const isSpotlight = spotlightIds.has(tx.id);
          return (
            <article
              key={tx.id}
              data-spotlight={isSpotlight}
              className={`${baseCardClass} ${
                isSpotlight ? spotlightClass : idleClass
              }`}
            >
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-400">
              <span>{tx.canonical_hour}</span>
              <span>{tx.status}</span>
            </div>
            {tx.hash ? (
              <a
                href={`${XRPL_EXPLORER_BASE}${tx.hash}`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-emerald-200 hover:text-emerald-100"
              >
                {tx.hash.slice(0, 12)}…
              </a>
            ) : (
              <p className="font-semibold text-white">pending</p>
            )}
            <p className="text-xs text-slate-400">{tx.tx_type}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
