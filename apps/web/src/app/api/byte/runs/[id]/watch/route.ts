import { loadRun } from "@/server/byte/engine";
import { watchView } from "@/server/byte/view";
import { HttpError, json, rateLimit, route, uuid } from "@/server/http";

/** Public spectator data. Never contains Byte's lean for an unsettled duel. */
export const GET = route(async (req, ctx: RouteContext<"/api/byte/runs/[id]/watch">) => {
  rateLimit(req, "byte-watch", 1200, 60_000);
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "run not found");
  return json(await watchView(await loadRun(id)));
});
