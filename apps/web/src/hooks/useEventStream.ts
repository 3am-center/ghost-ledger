import { useCallback, useEffect, useRef, useState } from "react";

type EventShape<T> = { id: number; payload: T } | T;

type StreamedEvent<T> = T & {
  localTimestamp: number;
  streamId?: number;
};

export function useEventStream<T>(url: string) {
  const [events, setEvents] = useState<StreamedEvent<T>[]>([]);
  const sourceRef = useRef<EventSource | null>(null);

  const clear = useCallback(() => {
    setEvents([]);
  }, []);

  useEffect(() => {
    const eventSource = new EventSource(url);
    sourceRef.current = eventSource;
    eventSource.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as EventShape<T>;
        const value =
          data && typeof data === "object" && "payload" in data
            ? (data as any).payload
            : data;
        const streamId =
          typeof evt.lastEventId === "string" && evt.lastEventId.length > 0
            ? Number(evt.lastEventId)
            : undefined;
        const annotated: StreamedEvent<T> = {
          ...value,
          localTimestamp: value.timestamp ?? Date.now(),
          streamId:
            typeof streamId === "number" && Number.isFinite(streamId)
              ? streamId
              : undefined,
        };
        setEvents((prev) => [...prev.slice(-499), annotated]);
      } catch (error) {
        console.error("stream parse failed", error);
      }
    };
    return () => {
      eventSource.close();
      sourceRef.current = null;
    };
  }, [url]);

  return [events, clear] as const;
}
