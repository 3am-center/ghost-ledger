import { z } from "zod";
import type { Env } from "../env";
import { json, badRequest, serverError } from "../utils/responses";
import { listRollups, listTransactions } from "../db";
import { streamEvents } from "../utils/sse";

export function streamRaw(request: Request, env: Env) {
  const url = new URL(request.url);
  const cursor = Number(url.searchParams.get("cursor") ?? "0");
  return streamEvents(env, "raw", cursor);
}

export function streamHourlies(request: Request, env: Env) {
  const url = new URL(request.url);
  const cursor = Number(url.searchParams.get("cursor") ?? "0");
  return streamEvents(env, "hourly", cursor);
}

export async function getRollups(request: Request, env: Env) {
  try {
    console.log("getRollups:start");
    const url = new URL(request.url);
    const canonicalHour = url.searchParams.get("canonicalHour") ?? undefined;
    const { results } = await listRollups(env, canonicalHour ?? undefined);
    console.log("getRollups:done", results?.length ?? 0);
    return json(results);
  } catch (error) {
    console.error("getRollups:error", error);
    return serverError(error);
  }
}

export async function getTransactions(_request: Request, env: Env) {
  try {
    console.log("getTransactions:start");
    const { results } = await listTransactions(env);
    console.log("getTransactions:done", results?.length ?? 0);
    return json(results);
  } catch (error) {
    console.error("getTransactions:error", error);
    return serverError(error);
  }
}

const walletSchema = z.object({
  xpub: z.string().min(10),
  licenseId: z.string().min(1),
});

const walletLookupSchema = z.object({
  licenseId: z.string().min(1),
});

export async function getWallet(request: Request, env: Env) {
  try {
    const url = new URL(request.url);
    const params = walletLookupSchema.parse({
      licenseId: url.searchParams.get("licenseId") ?? "",
    });
    const row = await env.DB.prepare(
      "SELECT id, xpub, created_at FROM licenses WHERE id = ? LIMIT 1",
    )
      .bind(params.licenseId)
      .first<{ id: string; xpub: string; created_at?: number }>();
    if (!row) {
      return json({ error: "not_found" }, { status: 404 });
    }
    return json({
      licenseId: row.id,
      xpub: row.xpub,
      createdAt: row.created_at ?? null,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return badRequest(error.message);
    }
    return serverError(error);
  }
}

export async function registerWallet(request: Request, env: Env) {
  try {
    const body = walletSchema.parse(await request.json());
    await env.DB.prepare(
      "INSERT OR REPLACE INTO licenses (id, xpub) VALUES (?, ?)",
    )
      .bind(body.licenseId, body.xpub)
      .run();
    return json({ status: "ok" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return badRequest(error.message);
    }
    return serverError(error);
  }
}
