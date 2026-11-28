import { json, rateLimit, route } from "@/server/http";
import { openBounties } from "@/server/quests";

export const GET = route(async (req) => {
  rateLimit(req, "bounties", 240, 60_000);
  return json(await openBounties());
});
