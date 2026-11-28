import { HttpError, json, rateLimit, route, uuid, walletAddress } from "@/server/http";
import { questResult } from "@/server/quests";

export const GET = route(async (req, ctx: RouteContext<"/api/quests/[id]/result">) => {
  rateLimit(req, "result", 240, 60_000);
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "quest not found");
  const wallet = new URL(req.url).searchParams.get("wallet");
  if (wallet && !walletAddress.safeParse(wallet).success) throw new HttpError(400, "wallet: must be a Solana address");
  return json(await questResult(id, wallet));
});
