import { after } from "next/server";
import { z } from "zod";
import {
  actionJson,
  actionRoute,
  describeDuel,
  preflight,
  prepareBlinkVote,
  watchBlinkVote,
} from "@/server/actions";
import { appBase } from "@/server/byte/view";
import { body, HttpError, rateLimit, uuid, walletAddress } from "@/server/http";

// Room to watch for the transaction after answering.
export const maxDuration = 60;

type Context = RouteContext<"/api/actions/duel/[questId]">;

async function questId(params: Context["params"]) {
  const { questId: id } = await params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "duel not found");
  return id;
}

export const OPTIONS = preflight;

export const GET = actionRoute(async (req, ctx: Context) => {
  rateLimit(req, "action-get", 240, 60_000);
  return actionJson(await describeDuel(await questId(ctx.params), appBase(req)));
});

export const POST = actionRoute(async (req, ctx: Context) => {
  rateLimit(req, "action-post", 30, 60_000);
  const id = await questId(ctx.params);
  const search = new URL(req.url).searchParams;
  const choice = search.get("choice");
  if (choice !== "a" && choice !== "b") throw new HttpError(400, "Pick A or B.");
  const reason = search.get("reason");
  const { account } = await body(req, z.object({ account: walletAddress }));
  const built = await prepareBlinkVote({
    questId: id,
    wallet: account,
    choice,
    // Some clients send the placeholder itself when the field is left empty.
    reason: reason === "{reason}" ? null : reason,
  });
  after(() => watchBlinkVote(id, built.voteId));
  return actionJson({
    type: "transaction",
    transaction: built.transaction,
    message: "Sign to lock in your pick and receive your reward. You pay no fee.",
    links: { next: { type: "post", href: `/api/actions/duel/${id}/confirm?vote=${built.voteId}` } },
  });
});
