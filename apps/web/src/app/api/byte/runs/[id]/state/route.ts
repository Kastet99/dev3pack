import { authorize } from "@/server/byte/engine";
import { stateView } from "@/server/byte/view";
import { HttpError, json, rateLimit, route, uuid } from "@/server/http";

export const GET = route(async (req, ctx: RouteContext<"/api/byte/runs/[id]/state">) => {
  rateLimit(req, "byte-read", 600, 60_000);
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "run not found");
  return json(await stateView(req, await authorize(req, id)));
});
