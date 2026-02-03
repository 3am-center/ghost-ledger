import type { Env } from "../env";
import { ingest } from "./ingest";

export async function triggerDemo(request: Request, env: Env) {
  const mockBody = (await request.json().catch(() => ({}))) as any;
  const licenseId = mockBody.licenseId ?? "demo-license";
  const licenserId =
    mockBody.licenserId ?? `licenser-${Math.floor(Math.random() * 10)}`;
  const seconds = mockBody.seconds ?? 1 + Math.floor(Math.random() * 5);
  const synthetic = new Request(request.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ licenseId, licenserId, seconds }),
  });
  return ingest(synthetic, env);
}
