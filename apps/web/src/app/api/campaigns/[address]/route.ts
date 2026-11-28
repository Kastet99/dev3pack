import { chain } from "@/lib/chain";
import { HttpError, json, requireOperator, route } from "@/server/http";

export const GET = route(async (req, ctx: RouteContext<"/api/campaigns/[address]">) => {
  requireOperator(req);
  const { address } = await ctx.params;
  try {
    return json({ vaultBalance: (await chain().getVaultBalance(address)).toString() });
  } catch (error) {
    console.error("[campaigns] balance failed", error);
    throw new HttpError(502, "could not read the vault balance");
  }
});
