import { z } from "zod";
import { submitClaim } from "@/server/claims";
import { body, json, rateLimit, route, uuid } from "@/server/http";

// Waits for devnet confirmation.
export const maxDuration = 60;

const input = z.object({
  voteId: uuid,
  signedTxBase64: z.string().min(1).max(4000).regex(/^[A-Za-z0-9+/]+=*$/, "must be base64"),
});

export const POST = route(async (req) => {
  rateLimit(req, "claims", 60, 60_000);
  const { voteId, signedTxBase64 } = await body(req, input);
  return json(await submitClaim(voteId, signedTxBase64));
});
