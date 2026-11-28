import { HttpError, json, rateLimit, route, uuid } from "@/server/http";
import { voteProof } from "@/server/signed-votes";

export const GET = route(async (req, ctx: RouteContext<"/api/votes/[id]/proof">) => {
  rateLimit(req, "vote-proof", 120, 60_000);
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "vote not found");
  return json(await voteProof(id));
});
