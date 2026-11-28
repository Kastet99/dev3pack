import { HttpError, json, rateLimit, route, walletAddress } from "@/server/http";
import { passport } from "@/server/passport";

export const GET = route(async (req, ctx: RouteContext<"/api/passport/[wallet]">) => {
  rateLimit(req, "passport", 60, 60_000);
  const { wallet } = await ctx.params;
  if (!walletAddress.safeParse(wallet).success) throw new HttpError(400, "wallet: must be a Solana address");
  const response = json(await passport(wallet));
  response.headers.set("Access-Control-Allow-Origin", "*");
  return response;
});
