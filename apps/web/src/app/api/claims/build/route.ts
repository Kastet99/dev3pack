import { z } from "zod";
import { buildClaim } from "@/server/claims";
import { body, json, rateLimit, route, uuid } from "@/server/http";

const input = z.object({ voteId: uuid });

export const POST = route(async (req) => {
  rateLimit(req, "claims", 60, 60_000);
  const { voteId } = await body(req, input);
  return json(await buildClaim(voteId));
});
