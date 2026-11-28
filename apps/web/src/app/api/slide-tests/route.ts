import { appBase } from "@/server/byte/view";
import { body, json, rateLimit, route } from "@/server/http";
import { buySlideTest, MAX_SLIDE_BODY, slideTestInput } from "@/server/slide-tests";

export const maxDuration = 60;

export const GET = route(async () =>
  json({
    name: "Founder Arena: test a slide on real people",
    payment: "x402 v2, exact scheme, devnet USDC",
    request: {
      question: "what voters are asked",
      a: { title: "string", text: "optional", bullets: "up to 3 strings", image: "optional base64 PNG/JPEG, 1.5 MB" },
      b: "same as a",
      reward: "USDC base units per voter, 100000 to 1000000",
      votes: "3 to 20",
      hours: "1 to 72",
      optIn: true,
    },
    results: "GET /api/slide-tests/{orderId}",
  }),
);

export const POST = route(async (req) => {
  rateLimit(req, "slide-test", 20, 60_000);
  const input = await body(req, slideTestInput, MAX_SLIDE_BODY);
  return buySlideTest(input, req.headers.get("payment-signature"), appBase(req));
});
