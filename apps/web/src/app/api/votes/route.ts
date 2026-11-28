import { z } from "zod";
import type { VoteResult } from "@/contracts/api";
import { body, json, rateLimit, route, uuid, walletAddress } from "@/server/http";
import { castVote } from "@/server/quests";

const input = z.object({
  questId: uuid,
  wallet: walletAddress,
  choice: z.enum(["a", "b"]),
  reason: z.string().max(2000).optional(),
});

export const POST = route(async (req) => {
  rateLimit(req, "votes", 60, 60_000);
  const vote = await castVote(await body(req, input));
  const result: VoteResult = { voteId: vote.id };
  return json(result, 201);
});
