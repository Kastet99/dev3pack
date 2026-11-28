// Slide tests bought with x402 by the agent tool: real tool and server code, a mock chain, a fake
// facilitator and a throwaway local store. Building the payment reads Solana devnet.
// Needs `npm install` in tools/slide-test-mcp.
//   JITI_ALIAS="{\"@\":\"$PWD/src\"}" pnpm exec jiti scripts/slide-tests-x402.test.ts
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_FILE = ".data/slide-tests-x402-test.json";
process.env.CHAIN_MOCK = "1";
process.env.AGENT_ORDERS = "1";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
rmSync(process.env.DATA_FILE, { force: true });

const NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const FEE_PAYER = "CKPKJWNdJEqa81x7CkZ14BVPiY6y16Sxs7owznqtWYp5";
const read = async (req: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
};

async function listen(handler: Parameters<typeof createServer>[1]) {
  const server = createServer(handler);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function main() {
  const settled: string[] = [];
  let payer = "";
  const facilitator = await listen(async (req, res) => {
    const body = await read(req);
    const reply = (data: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(data));
    if (req.url === "/supported") {
      return reply({
        kinds: [{ x402Version: 2, scheme: "exact", network: NETWORK, extra: { feePayer: FEE_PAYER } }],
        extensions: [],
        signers: {},
      });
    }
    if (req.url === "/verify") return reply({ isValid: true, payer });
    const { paymentPayload } = JSON.parse(body);
    settled.push(paymentPayload.payload.transaction);
    return reply({ success: true, payer, transaction: "fake-signature", network: NETWORK });
  });
  process.env.X402_FACILITATOR_URL = facilitator.url;

  const { buySlideTest, slideTestInput, slideTestResults } = await import("../src/server/slide-tests");
  const { HttpError } = await import("../src/server/http");
  const { db } = await import("../src/server/db");
  const { castVote, nextQuest } = await import("../src/server/quests");
  // Not a literal: the web build must type check without the tool, which is not deployed.
  const toolPath: string = "../../../tools/slide-test-mcp/lib.mjs";
  const tool = await import(toolPath);

  /** Loses one answer after the server has done its work. */
  let loseAnswer = false;
  const app = await listen(async (req, res) => {
    const raw = await read(req);
    try {
      let response: Response;
      if (req.method === "POST") {
        const header = req.headers["payment-signature"] as string | undefined;
        response = await buySlideTest(slideTestInput.parse(JSON.parse(raw)), header ?? null, app.url);
        if (header && loseAnswer) {
          loseAnswer = false;
          return void req.socket.destroy();
        }
      } else {
        response = Response.json(await slideTestResults(req.url!.split("/").pop()!));
      }
      res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      res.writeHead(status).end(JSON.stringify({ error: (error as Error).message }));
    }
  });

  const dir = mkdtempSync(join(tmpdir(), "slide-test-"));
  const settings = tool.config({ SLIDE_TEST_SERVER: app.url, SLIDE_TEST_HOME: dir });
  tool.createWallet(settings.keyFile);
  assert.throws(() => tool.createWallet(settings.keyFile), /already exists/);
  payer = (await tool.wallet(settings)).address;

  const png = join(dir, "slide.png");
  writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64"));
  const args = {
    question: "Which slide explains the product faster?",
    a: { title: "Version A", image_path: png },
    b: { title: "Version B", bullets: ["One claim"] },
    votes: 3,
  };
  const body = tool.orderBody(args);

  assert.throws(() => tool.orderBody({ ...args, a: { title: "x", image_path: settings.keyFile } }), /not a PNG/);
  assert.throws(() => tool.config({ SLIDE_TEST_SERVER: "http://example.com" }), /https/);

  assert.equal((await tool.quote(settings, body)).amount, BigInt(300_000));
  const quests = (await db().find("quests")).length;
  await assert.rejects(tool.buy(settings, body, { maxPriceUsdc: 0.2 }), /over the limit/);
  assert.equal(settled.length, 0, "nothing is paid above the limit");
  assert.equal((await db().find("quests")).length, quests, "a quote publishes nothing");

  // The answer is lost after payment: the same call resumes and pays once.
  loseAnswer = true;
  await assert.rejects(tool.buy(settings, body, { maxPriceUsdc: 0.3 }), /will not pay twice/);
  const placed = await tool.buy(settings, body, { maxPriceUsdc: 0.3 });
  assert.equal(settled.length, 1);
  assert.equal(placed.status, "open");
  assert.equal((await db().find("quests")).length, quests + 1);
  const again = await tool.buy(settings, body, { maxPriceUsdc: 0.3 });
  assert.equal(again.orderId, placed.orderId);
  assert.equal(settled.length, 1);

  const [quest] = await db().find("quests", { eq: { id: placed.questId } });
  const projects = await db().find("projects", { in: { column: "id", values: [quest.project_a, quest.project_b] } });
  assert.ok(projects.some((p) => p.image_url?.startsWith("data:image/png;base64,")));
  assert.ok(
    projects.every((p) => p.source_url.includes("#judgment-") && !p.source_url.includes(placed.orderId)),
    "players never see the id that unlocks results",
  );
  const [campaign] = await db().find("campaigns", { eq: { address: placed.campaignAddress } });
  assert.equal(campaign.creator, payer, "unspent rewards return to the payer");

  const voter = "9jemYabmAkDVXK2ESiiXw42oroPyZD9htRy69eGLmkTx";
  for (let i = 0; i < 30; i++) {
    const next = await nextQuest(voter);
    if (!next) break;
    await castVote({ questId: next.id, wallet: voter, choice: "b", reason: "clearer" });
    if (next.id === placed.questId) break;
  }
  const got = await tool.results(settings);
  assert.equal(got.status, "open");
  assert.equal(got.duels[0].votesB, 1);
  assert.equal(got.duels[0].reasons[0].text, "clearer");

  // A payment cannot be reused for other slides.
  const [order] = JSON.parse((await import("node:fs")).readFileSync(settings.ordersFile, "utf8"));
  assert.equal(order.headers, undefined, "a finished order keeps no signed payment");
  const reused = await buySlideTest(slideTestInput.parse(body), null, app.url);
  assert.equal(reused.status, 402);

  console.log("slide-tests-x402: ok");
  app.server.close();
  facilitator.server.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(process.env.DATA_FILE!, { force: true });
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
