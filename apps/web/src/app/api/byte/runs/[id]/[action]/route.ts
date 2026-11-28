import { after } from "next/server";
import { z } from "zod";
import { askHumans, authorize, checkHumans, endRun, go, pick, type Run } from "@/server/byte/engine";
import { stateView } from "@/server/byte/view";
import { body, HttpError, json, rateLimit, route, uuid } from "@/server/http";

// Room for a slow chain confirmation to finish after the response.
export const maxDuration = 60;

const side = z.enum(["a", "b"], { error: 'must be "a" or "b"' });
const building = z.enum(["design_studio", "byte_studio", "vc_arena"], {
  error: "must be design_studio, byte_studio or vc_arena",
});

const actions: Record<string, (req: Request, run: Run) => Promise<Run>> = {
  go: async (req, run) => go(run, (await body(req, z.object({ building }))).building),
  pick: async (req, run) => pick(run, (await body(req, z.object({ side }))).side),
  "ask-humans": async (req, run) =>
    askHumans(run, (await body(req, z.object({ lean: side }))).lean, (work) => after(() => work)),
  "check-humans": async (_req, run) => checkHumans(run),
  end: async (_req, run) => endRun(run),
};

export const POST = route(async (req, ctx: RouteContext<"/api/byte/runs/[id]/[action]">) => {
  rateLimit(req, "byte-act", 600, 60_000);
  const { id, action } = await ctx.params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "run not found");
  const act = Object.hasOwn(actions, action) ? actions[action] : undefined;
  if (!act) throw new HttpError(404, "unknown action: use go, pick, ask-humans, check-humans or end");
  const run = await act(req, await authorize(req, id));
  return json(await stateView(req, run));
});
