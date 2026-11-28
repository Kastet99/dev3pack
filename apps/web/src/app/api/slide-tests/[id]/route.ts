import { HttpError, json, rateLimit, route, uuid } from "@/server/http";
import { slideTestResults } from "@/server/slide-tests";

export const maxDuration = 60;

export const GET = route(async (req, ctx: RouteContext<"/api/slide-tests/[id]">) => {
  rateLimit(req, "slide-test-results", 120, 60_000);
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "order not found");
  return json(await slideTestResults(id));
});
