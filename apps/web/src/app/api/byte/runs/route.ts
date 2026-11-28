import { z } from "zod";
import { startRun } from "@/server/byte/engine";
import { stateView } from "@/server/byte/view";
import { body, json, rateLimit, route, safeEqual } from "@/server/http";

const input = z.object({ callsign: z.string().max(200).optional(), token: z.string().max(200).optional() });

/**
 * Anyone may start a run. When BYTE_START_KEY is set, only runs whose manifest sends it
 * may spend the agent wallet on new bounties.
 */
const maySpend = (token: string | undefined) => {
  const key = process.env.BYTE_START_KEY;
  return !key || safeEqual(token ?? "", key);
};

export const POST = route(async (req) => {
  rateLimit(req, "byte-start", 30, 60 * 60_000);
  const { callsign, token } = await body(req, input);
  const name = (callsign ?? "").replace(/[^\p{L}\p{N} _.#-]/gu, "").trim().slice(0, 40) || "byte";
  const { run, apiKey } = await startRun(name, maySpend(token));
  return json({ runId: run.row.id, apiKey, state: await stateView(req, run) }, 201);
});
