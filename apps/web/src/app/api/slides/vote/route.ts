import { z } from "zod";
import { body, json, rateLimit, route, uuid } from "@/server/http";
import { voteOnSlides } from "@/server/slide-duels";
const input = z.object({ voter: uuid, a: uuid, b: uuid, winner: uuid, reason: z.string().max(500).optional() });
export const POST = route(async (req) => {
  rateLimit(req, "slide-votes", 45, 60000);
  await voteOnSlides(await body(req, input));
  return json({ ok: true });
});
