import { z } from "zod";
import { startRun } from "@/server/byte/engine";
import { stateView } from "@/server/byte/view";
import { body, json, rateLimit, route } from "@/server/http";

const input = z.object({ callsign: z.string().max(200).optional() });

export const POST = route(async (req) => {
  rateLimit(req, "byte-start", 30, 60 * 60_000);
  const { callsign } = await body(req, input);
  const name = (callsign ?? "").replace(/[^\p{L}\p{N} _.#-]/gu, "").trim().slice(0, 40) || "byte";
  const { run, apiKey } = await startRun(name);
  return json({ runId: run.row.id, apiKey, state: await stateView(req, run) }, 201);
});
