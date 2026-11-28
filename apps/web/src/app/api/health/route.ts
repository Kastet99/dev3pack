import { db } from "@/server/db";
import { json, route } from "@/server/http";

export const GET = route(async () =>
  json({ ok: true, store: db().kind, chain: process.env.CHAIN_MOCK === "1" ? "mock" : "devnet" }),
);
