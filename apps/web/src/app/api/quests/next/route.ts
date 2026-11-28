import { z } from "zod";
import type { NextQuestResult } from "@/contracts/api";
import { HttpError, json, rateLimit, route, walletAddress } from "@/server/http";
import { nextQuest } from "@/server/quests";

const query = z.object({
  wallet: walletAddress,
  building: z.enum(["design_studio", "byte_studio", "vc_arena", "product_lab", "office"]).optional(),
});

export const GET = route(async (req) => {
  rateLimit(req, "next", 240, 60_000);
  const params = new URL(req.url).searchParams;
  const parsed = query.safeParse({
    wallet: params.get("wallet") ?? "",
    building: params.get("building") || undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `${issue.path.join(".")}: ${issue.message}`);
  }
  const result: NextQuestResult = { quest: await nextQuest(parsed.data.wallet, parsed.data.building) };
  return json(result);
});
