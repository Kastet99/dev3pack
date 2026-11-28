import { body, json, rateLimit, route } from "@/server/http";
import { orderInput, quoteOrder } from "@/server/judgments";

export const GET = route(async () =>
  json({
    name: "Founder Arena: buy human judgment",
    network: "solana-devnet",
    steps: [
      "POST /api/judgments {prompt, a, b, payer, reward?, maxClaims?, hours?, optIn: true} -> 402 with a transaction",
      "Sign the transaction with the payer key and POST {signedTransaction} to /api/judgments/{orderId}",
      "GET /api/judgments/{orderId} for votes, written reasons and signed-vote counts",
    ],
    card: { name: "string", oneLiner: "string", description: "string", claims: "up to 3 strings", url: "https URL" },
  }),
);

/** Always answers 402: payment is the second request. */
export const POST = route(async (req) => {
  rateLimit(req, "judgment-quote", 20, 60_000);
  return json(await quoteOrder(await body(req, orderInput)), 402);
});
