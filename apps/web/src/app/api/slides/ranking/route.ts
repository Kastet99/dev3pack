import { z } from "zod";
import { db } from "@/server/db";
import { HttpError, json, rateLimit, route } from "@/server/http";
import { rankSlides } from "@/server/slide-duels";
export const GET = route(async (req) => {
  rateLimit(req, "slide-ranking", 60, 60000);
  const category = z.enum(["team", "gtm", "product", "traction"]).safeParse(new URL(req.url).searchParams.get("category"));
  if (!category.success) throw new HttpError(400, "invalid category");
  const slides = await db().find("slide_entries", { eq: { category: category.data } });
  const votes = await db().find("slide_votes");
  return json({ ranking: rankSlides(slides, votes) });
});
