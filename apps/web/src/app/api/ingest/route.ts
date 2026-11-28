import { z } from "zod";
import { body, json, requireOperator, route } from "@/server/http";
import { ingest } from "@/server/ingest";

export const maxDuration = 120;

const input = z.object({
  url: z.string().min(1).max(500),
  optIn: z.literal(true, { error: "the project owner must opt in" }),
});

/** Operator only: every call spends scraping and model credits. */
export const POST = route(async (req) => {
  requireOperator(req);
  const { url } = await body(req, input);
  return json(await ingest(url));
});
