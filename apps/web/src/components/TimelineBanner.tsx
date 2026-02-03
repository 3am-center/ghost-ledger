import { useMemo } from "react";
import type { XrplJobPayload } from "@ghost-ledger/messaging";

type Props = {
  events: XrplJobPayload[];
};

export function TimelineBanner({ events }: Props) {
  const latest = events.at(-1);
  const totalSeconds = useMemo(
    () => events.reduce((acc, curr) => acc + (curr.totalSeconds ?? 0), 0),
    [events],
  );
  const canonicalHour = latest?.canonicalHour ?? new Date().toISOString();
  const windowSeconds = 60;
  const progress = Math.min(
    100,
    ((totalSeconds % windowSeconds) / windowSeconds) * 100,
  );

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 px-6 py-4 shadow-lg backdrop-blur">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-slate-400">
            Canonical Window
          </p>
          <p className="text-xl font-semibold text-white">{canonicalHour}</p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-widest text-slate-400">
            Accumulated Seconds
          </p>
          <p className="text-3xl font-semibold text-emerald-300">
            {totalSeconds.toLocaleString()}
          </p>
        </div>
      </div>
      <div className="mt-4 h-2 rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-brand-500"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-slate-400">
        {progress.toFixed(1)}% of current window sealed
      </p>
    </section>
  );
}
