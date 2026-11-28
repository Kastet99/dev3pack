import { campaignResults } from "@/server/campaigns";
import { json, requireOperator, route } from "@/server/http";

export const GET = route(async (req, ctx: RouteContext<"/api/campaigns/[address]/export">) => {
  requireOperator(req);
  const { address } = await ctx.params;
  return json(await campaignResults(address));
});
