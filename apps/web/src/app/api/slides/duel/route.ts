import { z } from "zod";
import { HttpError, json, rateLimit, route, uuid } from "@/server/http";
import { nextSlideDuel } from "@/server/slide-duels";
const category = z.enum(["team", "gtm", "product", "traction"]);
export const GET = route(async (req) => {
  rateLimit(req, "slide-duels", 90, 60000);
  const params = new URL(req.url).searchParams;
  const voter = uuid.safeParse(params.get("voter"));
  const kind = category.safeParse(params.get("category"));
  if (!voter.success || !kind.success) throw new HttpError(400, "invalid voter or category");
  return json({ duel: await nextSlideDuel(voter.data, kind.data) });
});
