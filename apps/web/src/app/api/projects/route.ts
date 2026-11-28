import { db } from "@/server/db";
import { json, requireOperator, route } from "@/server/http";
import { toCard } from "@/server/quests";

export const GET = route(async (req) => {
  requireOperator(req);
  const rows = await db().find("projects", { order: { column: "created_at", ascending: false }, limit: 200 });
  return json(rows.map(toCard));
});
