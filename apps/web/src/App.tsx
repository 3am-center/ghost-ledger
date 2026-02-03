import { useQuery } from "@tanstack/react-query";
import type {
  UsageEventPayload,
  XrplJobPayload,
} from "@ghost-ledger/messaging";
import { api } from "./lib/api";
import { useEventStream } from "./hooks/useEventStream";
import { TimelineBanner } from "./components/TimelineBanner";
import { StreamPanel } from "./components/StreamPanel";
import { XRPLPanel } from "./components/XRPLPanel";
import { WalletPanel } from "./components/WalletPanel";

export default function App() {
  const [rawEvents, clearRaw] = useEventStream<
    UsageEventPayload & { queue?: string }
  >("/stream/raw");
  const [hourlyEvents] = useEventStream<XrplJobPayload>("/stream/hourly");
  const rollupsQuery = useQuery({
    queryKey: ["rollups"],
    queryFn: () => api.fetchRollups(),
    refetchInterval: 5_000,
  });
  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: () => api.fetchTransactions(),
    refetchInterval: 7_000,
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-4 py-6">
      <TimelineBanner events={hourlyEvents} />
      <StreamPanel rawEvents={rawEvents} hourlyEvents={rollupsQuery.data} />
      <div className="grid gap-6 lg:grid-cols-2">
        <XRPLPanel transactions={transactionsQuery.data} />
        <WalletPanel onRegister={clearRaw} />
      </div>
    </main>
  );
}
