import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { body, HttpError, json, requireOperator, route, uuid } from "@/server/http";

const input = z.object({
  projectA: uuid,
  projectB: uuid,
  prompt: z.string().trim().min(5).max(200),
  building: z.enum(["design_studio", "byte_studio", "vc_arena"]),
});

/** Operator: pair two opted-in projects into a duel. */
export const POST = route(async (req) => {
  requireOperator(req);
  const q = await body(req, input);
  if (q.projectA === q.projectB) throw new HttpError(400, "pick two different projects");
  const projects = await db().find("projects", { in: { column: "id", values: [q.projectA, q.projectB] } });
  if (projects.length !== 2 || !projects.every((p) => p.opt_in)) {
    throw new HttpError(400, "both projects must exist and have opted in");
  }
  const row = await db().insert("quests", {
    id: randomUUID(),
    building: q.building,
    prompt: q.prompt,
    project_a: q.projectA,
    project_b: q.projectB,
    campaign_address: null,
    reward: null,
    bounty_signature: null,
    bounty_at: null,
    active: true,
    is_fixture: projects.some((p) => p.is_fixture),
    created_at: new Date().toISOString(),
  });
  return json({ questId: row.id }, 201);
});

export const GET = route(async (req) => {
  requireOperator(req);
  const quests = await db().find("quests", { order: { column: "created_at", ascending: false }, limit: 200 });
  const projects = await db().find("projects", {
    in: { column: "id", values: quests.flatMap((q) => [q.project_a, q.project_b]) },
  });
  const votes = await db().find("votes", { in: { column: "quest_id", values: quests.map((q) => q.id) } });
  const name = (id: string) => projects.find((p) => p.id === id)?.name ?? "?";
  return json(
    quests.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      building: q.building,
      a: name(q.project_a),
      b: name(q.project_b),
      campaignAddress: q.campaign_address,
      votes: votes.filter((v) => v.quest_id === q.id).length,
      isFixture: q.is_fixture,
    })),
  );
});
