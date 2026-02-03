import { useEffect, useMemo, useRef, useState } from "react";
import type { UsageEventPayload } from "@ghost-ledger/messaging";
import type { RollupRow } from "../lib/api";

type StreamEvent = UsageEventPayload & {
  queue?: string;
  localTimestamp?: number;
  streamId?: number;
};

type Props = {
  rawEvents: StreamEvent[];
  hourlyEvents?: RollupRow[];
};

const SPOTLIGHT_DURATION = 4200;
const SPOTLIGHT_STAGGER = 120;
const MAX_SEEN_ITEMS = 400;

function getStableStreamKey(event: StreamEvent): string {
  if (typeof event.streamId === "number") {
    return `stream:${event.streamId}`;
  }
  if (typeof event.timestamp === "number") {
    return `ts:${event.timestamp}:${event.licenseId}:${event.derivedAddress}`;
  }
  if (typeof event.localTimestamp === "number") {
    return `local:${event.localTimestamp}:${event.licenseId}:${event.derivedAddress}`;
  }
  if (event.canonicalHour) {
    return `hour:${event.canonicalHour}:${event.licenseId}:${event.derivedAddress}`;
  }
  return JSON.stringify({
    licenseId: event.licenseId,
    licenserId: event.licenserId,
    derivedAddress: event.derivedAddress,
    seconds: event.seconds,
    queue: event.queue ?? "",
  });
}

function getStreamReactKey(event: StreamEvent, fallback: number): string {
  return `${getStableStreamKey(event)}:${fallback}`;
}

function getRollupKey(row: RollupRow): string {
  return [
    row.license_id,
    row.licenser_id,
    row.canonical_hour,
    row.total_seconds,
    row.status,
    row.last_tx_hash ?? "",
  ].join(":");
}

function useSpotlightKeys<T>(
  items: T[],
  getKey: (item: T, index: number) => string,
) {
  const [spotlightKeys, setSpotlightKeys] = useState<Set<string>>(() => new Set());
  const timersRef = useRef<number[]>([]);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const seenOrderRef = useRef<string[]>([]);
  const getKeyRef = useRef(getKey);

  useEffect(() => {
    getKeyRef.current = getKey;
  }, [getKey]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    return () => {
      timersRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!items.length) {
      return;
    }
    if (typeof window === "undefined") {
      return;
    }

    const seen = seenKeysRef.current;
    const order = seenOrderRef.current;
    const newcomers: string[] = [];

    items.forEach((item, idx) => {
      const key = getKeyRef.current(item, idx);
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      order.push(key);
      if (order.length > MAX_SEEN_ITEMS) {
        const oldest = order.shift();
        if (oldest) {
          seen.delete(oldest);
        }
      }
      newcomers.push(key);
    });

    if (!newcomers.length) {
      return;
    }

    setSpotlightKeys((prev) => {
      const next = new Set(prev);
      newcomers.forEach((key) => next.add(key));
      return next;
    });

    newcomers.forEach((key, index) => {
      const timeoutId = window.setTimeout(() => {
        setSpotlightKeys((prev) => {
          if (!prev.has(key)) {
            return prev;
          }
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }, SPOTLIGHT_DURATION + index * SPOTLIGHT_STAGGER);
      timersRef.current.push(timeoutId);
    });
  }, [items]);

  return spotlightKeys;
}

function formatDisplayTimestamp(event: StreamEvent): string {
  const ts = event.timestamp ?? event.localTimestamp;
  if (typeof ts === "number") {
    return new Date(ts).toLocaleTimeString();
  }
  if (event.canonicalHour) {
    const ms = Date.parse(event.canonicalHour);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toLocaleTimeString();
    }
  }
  return "—";
}

export function StreamPanel({ rawEvents, hourlyEvents }: Props) {
  const mergedRaw = useMemo(() => {
    const annotated = rawEvents.map((event, idx) => {
      const candidateTs =
        event.timestamp ??
        event.localTimestamp ??
        (event.canonicalHour ? Date.parse(event.canonicalHour) : undefined);
      const ts =
        typeof candidateTs === "number" && Number.isFinite(candidateTs)
          ? candidateTs
          : null;
      return {
        event,
        ts,
        order: idx,
        streamId:
          typeof event.streamId === "number" ? event.streamId : undefined,
      };
    });
    return annotated
      .sort((a, b) => {
        if (a.ts === b.ts) {
          if (a.streamId && b.streamId && a.streamId !== b.streamId) {
            return b.streamId - a.streamId;
          }
          return b.order - a.order;
        }
        if (a.ts === null) {
          return 1;
        }
        if (b.ts === null) {
          return -1;
        }
        return b.ts - a.ts;
      })
      .slice(0, 150)
      .map(({ event }) => event);
  }, [rawEvents]);

  const rollupRows = hourlyEvents ?? [];
  const rawSpotlightKeys = useSpotlightKeys(mergedRaw, getStableStreamKey);
  const rollupSpotlightKeys = useSpotlightKeys(rollupRows, getRollupKey);

  const rawCardBaseClass =
    "mb-2 rounded-lg border border-brand-500/30 bg-brand-500/10 p-3 text-sm text-white transition-[border-color,transform,box-shadow] duration-300";
  const rawCardSpotlightClass =
    "border-brand-200/70 bg-brand-500/20 shadow-[0_0_32px_rgba(59,130,246,0.45)] animate-pulse";
  const rawCardIdleClass = "hover:border-brand-200/40";

  const rollupCardBaseClass =
    "mb-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-white transition-[border-color,transform,box-shadow] duration-300";
  const rollupCardSpotlightClass =
    "border-emerald-300/80 bg-emerald-500/20 shadow-[0_0_32px_rgba(16,185,129,0.45)] animate-pulse";
  const rollupCardIdleClass = "hover:border-emerald-300/50";

  return (
    <section className="rounded-2xl border border-white/10 bg-slate-950/40 p-4 shadow-inner">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Usage Stream</h2>
        <span className="text-sm text-slate-400">
          latest {mergedRaw.length} logs
        </span>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-widest text-slate-500">
            Raw
          </p>
          <div
            className="h-72 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3"
            aria-live="polite"
          >
            {mergedRaw.map((event, idx) => {
              const stableKey = getStableStreamKey(event);
              const isSpotlight = rawSpotlightKeys.has(stableKey);
              return (
                <article
                  key={getStreamReactKey(event, idx)}
                  data-spotlight={isSpotlight || undefined}
                  className={`${rawCardBaseClass} ${
                    isSpotlight ? rawCardSpotlightClass : rawCardIdleClass
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-brand-200">
                    <span>{formatDisplayTimestamp(event)}</span>
                    <span>+{event.seconds}s</span>
                  </div>
                  <p className="font-semibold">{event.licenserId}</p>
                  <p className="text-xs text-slate-300">
                    {event.derivedAddress}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-widest text-slate-500">
            Canonical Rollups
          </p>
          <div
            className="h-72 overflow-y-auto rounded-xl border border-white/5 bg-black/20 p-3"
            aria-live="polite"
          >
            {rollupRows.map((row, idx) => {
              const rowKey = getRollupKey(row);
              const isSpotlight = rollupSpotlightKeys.has(rowKey);
              return (
                <article
                  key={`${rowKey}:${idx}`}
                  data-spotlight={isSpotlight || undefined}
                  className={`${rollupCardBaseClass} ${
                    isSpotlight ? rollupCardSpotlightClass : rollupCardIdleClass
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-emerald-200">
                    <span>{row.canonical_hour}</span>
                    <span>{row.total_seconds}s</span>
                  </div>
                  <p className="font-semibold">{row.licenser_id}</p>
                  <p className="text-xs text-slate-300">{row.status}</p>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
