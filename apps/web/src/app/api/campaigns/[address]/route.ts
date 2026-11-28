import { vaultBalance } from "@/server/campaigns";
import { db } from "@/server/db";
import { HttpError, json, requireOperator, route } from "@/server/http";

export const GET = route(async (req, ctx: RouteContext<"/api/campaigns/[address]">) => {
  requireOperator(req);
  const { address } = await ctx.params;
  const [campaign] = await db().find("campaigns", { eq: { address } });
  if (!campaign) throw new HttpError(404, "campaign not found");
  const balance = await vaultBalance(address);
  if (balance === null) throw new HttpError(502, "could not read the vault balance, try again in a moment");
  return json({ vaultBalance: balance });
});
