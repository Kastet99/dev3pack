import { z } from "zod";
import { actionJson, actionRoute, completedAction, confirmBlinkVote, preflight } from "@/server/actions";
import { appBase } from "@/server/byte/view";
import { body, HttpError, rateLimit, uuid } from "@/server/http";

export const OPTIONS = preflight;

const input = z.object({ signature: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/, "not a transaction signature") });

export const POST = actionRoute(async (req, ctx: RouteContext<"/api/actions/duel/[questId]/confirm">) => {
  rateLimit(req, "action-confirm", 60, 60_000);
  const { questId } = await ctx.params;
  const voteId = new URL(req.url).searchParams.get("vote") ?? "";
  if (!uuid.safeParse(questId).success || !uuid.safeParse(voteId).success) {
    throw new HttpError(404, "this pick was not found, start again");
  }
  const { signature } = await body(req, input);
  const vote = await confirmBlinkVote(questId, voteId, signature);
  return actionJson(await completedAction(vote, appBase(req)));
});
