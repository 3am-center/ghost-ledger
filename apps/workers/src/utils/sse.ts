import { listUiEvents } from "../db";
import type { Env } from "../env";

const STREAM_HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-cache",
  connection: "keep-alive",
} as const;

export function streamEvents(env: Env, stream: string, afterId = 0) {
  let cursor = afterId;
  let intervalId: any;
  const streamBody = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const pump = async () => {
        const { results } = await listUiEvents(env, stream, cursor);
        for (const row of (results || []) as any[]) {
          cursor = row.id;
          controller.enqueue(
            encoder.encode(`id: ${row.id}\ndata: ${row.payload}\n\n`),
          );
        }
      };
      await pump();
      intervalId = setInterval(() => {
        pump().catch((error) => console.error("sse pump failed", error));
      }, 1_000);
      controller.enqueue(new TextEncoder().encode(": connected\n\n"));
    },
    cancel() {
      if (intervalId) {
        clearInterval(intervalId);
      }
    },
  });

  return new Response(streamBody, { headers: STREAM_HEADERS });
}
