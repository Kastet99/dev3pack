import { db } from "@/server/db";
import { HttpError, json, requireOperator, route, uuid } from "@/server/http";
import { rankSlides } from "@/server/slide-duels";
export const GET = route(async (req) => {
  requireOperator(req);
  const id = uuid.safeParse(new URL(req.url).searchParams.get("id"));
  if (!id.success) throw new HttpError(400, "invalid slide id");
  const [slide] = await db().find("slide_entries", { eq: { id: id.data } });
  if (!slide) throw new HttpError(404, "slide not found");
  const [slides, votes] = await Promise.all([db().find("slide_entries", { eq: { category: slide.category } }), db().find("slide_votes")]);
  const ranking = rankSlides(slides, votes).find((entry) => entry.id === slide.id)!;
  const comments = votes.filter((v) => (v.slide_a === slide.id || v.slide_b === slide.id) && v.reason).map((v) => ({ reason: v.reason, selected: v.winner === slide.id }));
  // Withhold comments until enough comparisons to avoid revealing a single voter.
  return json({ ...ranking, comments: ranking.total >= 5 ? comments : [] });
});
