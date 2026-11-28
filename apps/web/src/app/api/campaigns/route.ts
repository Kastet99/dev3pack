import { z } from "zod";
import { createCampaign } from "@/server/campaigns";
import { db } from "@/server/db";
import { body, json, requireOperator, route, uuid, walletAddress } from "@/server/http";

export const maxDuration = 60;

const input = z.object({
  creator: walletAddress,
  reward: z
    .string()
    .regex(/^[1-9]\d{0,7}$/, "whole base units, at least 1")
    .refine((v) => Number(v) <= 10_000_000, "at most 10 USDC per vote"),
  maxClaims: z.number().int().min(1).max(1000),
  endsAt: z
    .number()
    .int()
    .refine((t) => t * 1000 > Date.now() + 5 * 60_000, "must be at least 5 minutes from now")
    .refine((t) => t * 1000 < Date.now() + 90 * 24 * 3600_000, "must be within 90 days"),
  questIds: z.array(uuid).min(1).max(50),
});

export const POST = route(async (req) => {
  requireOperator(req);
  return json(await createCampaign(await body(req, input)), 201);
});

export const GET = route(async (req) => {
  requireOperator(req);
  return json(await db().find("campaigns", { order: { column: "created_at", ascending: false }, limit: 100 }));
});
