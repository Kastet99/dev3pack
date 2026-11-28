// Buying a slide test: wallet, x402 payment, local order book.
import { createHash, generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { address, createKeyPairSignerFromBytes, createSolanaRpc } from "@solana/kit";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactSvmScheme } from "@x402/svm/exact/client";

export const NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"; // devnet only
export const USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const MAX_IMAGE_BYTES = 1_500_000;

/**
 * Settings come from the environment, never from tool arguments: a prompt cannot redirect payments
 * to another server or raise the spend ceiling.
 *
 * @param {Record<string, string | undefined>} [env]
 */
export function config(env = process.env) {
  const server = (env.SLIDE_TEST_SERVER || "https://founder-arena-eta.vercel.app").replace(/\/+$/, "");
  const { protocol, hostname } = new URL(server);
  if (protocol !== "https:" && !["localhost", "127.0.0.1"].includes(hostname)) {
    throw new Error("SLIDE_TEST_SERVER must use https");
  }
  const maxUsdc = Number(env.SLIDE_TEST_MAX_USDC || 1);
  if (!(maxUsdc > 0)) throw new Error("SLIDE_TEST_MAX_USDC must be a positive number");
  const home = env.SLIDE_TEST_HOME || join(homedir(), ".founder-arena");
  return {
    server,
    maxUsdc,
    keyFile: env.SLIDE_TEST_KEYPAIR || join(home, "wallet.json"),
    ordersFile: join(home, "orders.json"),
    rpcUrl: env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
  };
}

const toBase = (usdc) => BigInt(Math.round(usdc * 1_000_000));
export const toUsdc = (base) => Number(base) / 1_000_000;

// ---------- Wallet ----------

/** Writes a new keypair in the solana-keygen format. Never overwrites one. */
export function createWallet(file) {
  if (existsSync(file)) throw new Error(`${file} already exists`);
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  mkdirSync(resolve(file, ".."), { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify([...seed, ...pub]), { mode: 0o600, flag: "wx" });
}

async function signer({ keyFile }) {
  if (!existsSync(keyFile)) throw new Error(`no wallet at ${keyFile}: run "node index.mjs keygen" first`);
  let bytes;
  try {
    bytes = Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8")));
  } catch {
    // The parse error could quote key material.
    throw new Error(`${keyFile} is not a JSON keypair byte array`);
  }
  return createKeyPairSignerFromBytes(bytes);
}

export async function wallet(settings) {
  const { address: owner } = await signer(settings);
  let balance = null;
  try {
    const { value } = await createSolanaRpc(settings.rpcUrl)
      .getTokenAccountsByOwner(owner, { mint: address(USDC) }, { encoding: "jsonParsed" })
      .send();
    balance = value.reduce((sum, a) => sum + Number(a.account.data.parsed.info.tokenAmount.uiAmountString), 0);
  } catch (error) {
    console.error("balance unavailable:", error.message);
  }
  return {
    address: owner,
    network: "solana-devnet",
    usdc: balance,
    maxUsdcPerTest: settings.maxUsdc,
    topUp: "Send devnet USDC to this address (https://faucet.circle.com, Solana Devnet). No SOL is needed.",
  };
}

// ---------- Order ----------

function slide({ title, text, bullets, image_path }) {
  const out = { title, text: text ?? "", bullets: bullets ?? [] };
  if (!image_path) return out;
  const file = resolve(image_path);
  if (statSync(file).size > MAX_IMAGE_BYTES) {
    throw new Error(`${image_path} is over 1.5 MB: export it smaller (1600x900 is plenty) or as JPEG`);
  }
  const bytes = readFileSync(file);
  // Only real images leave this machine, whatever path was asked for.
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpeg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (!png && !jpeg) throw new Error(`${image_path} is not a PNG or JPEG`);
  return { ...out, image: bytes.toString("base64") };
}

export function orderBody({ question, a, b, votes = 5, reward_usdc = 0.1, hours = 24 }) {
  return {
    question,
    a: slide(a),
    b: slide(b),
    votes,
    reward: toBase(reward_usdc).toString(),
    hours,
    optIn: true,
  };
}

function readOrders({ ordersFile }) {
  if (!existsSync(ordersFile)) return [];
  // A damaged book must stop the tool: forgetting a pending payment could pay it twice.
  return JSON.parse(readFileSync(ordersFile, "utf8"));
}

function writeOrders({ ordersFile }, orders) {
  mkdirSync(resolve(ordersFile, ".."), { recursive: true, mode: 0o700 });
  writeFileSync(`${ordersFile}.tmp`, JSON.stringify(orders, null, 2), { mode: 0o600 });
  renameSync(`${ordersFile}.tmp`, ordersFile);
}

async function post(settings, body, headers = {}) {
  const response = await fetch(`${settings.server}/api/slide-tests`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(90_000),
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

/** The price the server asks, checked against what the order should cost. Signs and pays nothing. */
export async function quote(settings, body) {
  const { response, data } = await post(settings, body);
  if (response.status !== 402) throw new Error(`server answered ${response.status}: ${data.error ?? "no price"}`);
  const http = new x402HTTPClient(new x402Client());
  const required = http.getPaymentRequiredResponse((name) => response.headers.get(name), data);
  const expected = BigInt(body.reward) * BigInt(body.votes);
  const accepts = required.accepts.filter(
    (r) => r.scheme === "exact" && r.network === NETWORK && r.asset === USDC && BigInt(r.amount) === expected,
  );
  if (!accepts.length) throw new Error("the server asked for other terms than devnet USDC at the order price");
  return { required: { ...required, accepts }, amount: expected };
}

/**
 * Pays and publishes. The signed payment is saved before it is sent, so a retry after a crash or
 * timeout resends it instead of paying again.
 */
export async function buy(settings, body, { maxPriceUsdc, newPayment = false }) {
  const price = BigInt(body.reward) * BigInt(body.votes);
  const ceiling = toBase(Math.min(maxPriceUsdc, settings.maxUsdc));
  const key = createHash("sha256").update(JSON.stringify([settings.server, body])).digest("hex");
  let orders = readOrders(settings);
  const last = orders.findLast((o) => o.key === key);
  if (last && !newPayment && last.status === "placed") {
    return { ...last.placed, note: "This exact test was already bought. Nothing was paid now." };
  }

  const save = (entry) => {
    orders = [...readOrders(settings).filter((o) => o.id !== entry.id), entry];
    writeOrders(settings, orders);
  };
  const drop = (entry) => writeOrders(settings, readOrders(settings).filter((o) => o.id !== entry.id));

  let entry = !newPayment && last?.status === "pending" ? last : null;
  const resent = entry !== null;
  if (!entry) {
    if (price > ceiling) {
      throw new Error(
        `this test costs ${toUsdc(price)} USDC, over the limit of ${toUsdc(ceiling)} (max_price_usdc and SLIDE_TEST_MAX_USDC)`,
      );
    }
    const { required } = await quote(settings, body);
    const client = new x402Client().register(NETWORK, new ExactSvmScheme(await signer(settings), { rpcUrl: settings.rpcUrl }));
    client.setSpendControls({ maxAmountPerPayment: `$${toUsdc(ceiling)}` });
    const http = new x402HTTPClient(client);
    const headers = http.encodePaymentSignatureHeader(await http.createPaymentPayload(required));
    entry = {
      id: crypto.randomUUID(),
      key,
      status: "pending",
      question: body.question,
      usdc: toUsdc(price),
      headers,
      createdAt: new Date().toISOString(),
    };
    save(entry);
  }

  let answer;
  try {
    answer = await post(settings, body, entry.headers);
  } catch (error) {
    throw new Error(`no answer from the server (${error.message}). Run the same call again: it will not pay twice.`);
  }
  const { response, data } = answer;
  if (response.status === 201) {
    save({ ...entry, status: "placed", headers: undefined, placed: data });
    return { ...data, paidUsdc: entry.usdc };
  }
  // 402 is the server's word that this payment moved nothing. A first attempt that was refused
  // as malformed or over a limit never reached payment either.
  if (response.status === 402 || (!resent && [400, 413, 429, 503].includes(response.status))) {
    drop(entry);
    if (response.status === 402 && resent) return buy(settings, body, { maxPriceUsdc, newPayment });
    throw new Error(`not bought, nothing was charged: ${data.error ?? response.status}`);
  }
  throw new Error(
    `${response.status}: ${data.error ?? "server error"}. The payment is kept: run the same call again to finish it. ` +
      "Only if the wallet was not charged, pass new_payment: true.",
  );
}

export async function results(settings, orderId) {
  const id = orderId ?? readOrders(settings).findLast((o) => o.status === "placed")?.placed.orderId;
  if (!id) throw new Error("no order yet");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("order_id must be a UUID");
  const response = await fetch(`${settings.server}/api/slide-tests/${id}`, {
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`server answered ${response.status}: ${data.error ?? "no results"}`);
  return data;
}

export function listOrders(settings) {
  return readOrders(settings).map(({ status, question, usdc, createdAt, placed }) => ({
    status,
    question,
    usdc,
    createdAt,
    orderId: placed?.orderId,
    duelUrl: placed?.duelUrl,
  }));
}
