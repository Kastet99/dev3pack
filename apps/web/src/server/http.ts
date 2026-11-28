import { createHash, timingSafeEqual } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { connection } from "next/server";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Wraps a route handler: never prerendered, errors become {error} bodies without internals. */
export function route<C = unknown>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    await connection();
    try {
      return await handler(req, ctx);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error(`[api] ${req.method} ${new URL(req.url).pathname}`, error);
      return json({ error: "internal error" }, 500);
    }
  };
}

const MAX_BODY = 16 * 1024;

export async function body<S extends z.ZodType>(req: Request, schema: S, max = MAX_BODY): Promise<z.infer<S>> {
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, "body too large");
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new HttpError(400, "body must be JSON");
    }
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `${issue.path.join(".") || "body"}: ${issue.message}`);
  }
  return parsed.data;
}

export const uuid = z.uuid();

export const walletAddress = z.string().refine((s) => {
  if (s.length < 32 || s.length > 44) return false;
  try {
    new PublicKey(s);
    return true;
  } catch {
    return false;
  }
}, "must be a Solana address");

const sha = (s: string) => createHash("sha256").update(s).digest();

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha(a), sha(b));
}

/** Everything that spends operator money or credits, or exposes results, needs this. */
export function requireOperator(req: Request): void {
  const expected = process.env.OPERATOR_API_TOKEN;
  if (!expected || expected.length < 16) {
    throw new HttpError(503, "operator access disabled: set OPERATOR_API_TOKEN (16+ characters)");
  }
  rateLimit(req, "operator", 120, 60_000);
  const given = req.headers.get("x-operator-token") ?? "";
  if (!safeEqual(given, expected)) throw new HttpError(401, "operator token required");
}

const hits = new Map<string, { count: number; reset: number }>();

/** Best effort, per server instance. */
export function rateLimit(req: Request, bucket: string, max: number, windowMs: number): void {
  const ip =
    req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.reset < now) {
    if (hits.size > 5000) hits.clear();
    hits.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  if (++entry.count > max) throw new HttpError(429, "too many requests, slow down");
}
