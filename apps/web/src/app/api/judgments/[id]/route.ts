import { z } from "zod";
import { body, HttpError, json, rateLimit, route, uuid } from "@/server/http";
import { orderResults, payOrder } from "@/server/judgments";

export const maxDuration = 60;

const input = z.object({ signedTransaction: z.string().min(1).max(2000) });

async function orderId(params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) throw new HttpError(404, "order not found");
  return id;
}

export const GET = route(async (req, ctx: RouteContext<"/api/judgments/[id]">) => {
  rateLimit(req, "judgment-results", 120, 60_000);
  return json(await orderResults(await orderId(ctx.params)));
});

export const POST = route(async (req, ctx: RouteContext<"/api/judgments/[id]">) => {
  rateLimit(req, "judgment-pay", 20, 60_000);
  const id = await orderId(ctx.params);
  return json(await payOrder(id, (await body(req, input)).signedTransaction), 201);
});
